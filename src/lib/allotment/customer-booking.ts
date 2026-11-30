import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { prisma } from "@/src/lib/prisma";
import { enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { encryptBookingPii } from "@/src/lib/allotment/pii-encryption";
import { isApplicantKycComplete } from "@/src/lib/allotment/kyc-requirements";
import { rupeesToPaise } from "@/src/lib/allotment/money";

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function decimalToPaise(value: { toString(): string }) {
  return rupeesToPaise(value);
}

function otpDigest(offerId: string, phoneHash: string, code: string) {
  const secret = process.env.CUSTOMER_OTP_SECRET ?? process.env.BETTER_AUTH_SECRET ?? process.env.AUTH_SECRET;
  if (!secret && process.env.NODE_ENV === "production") throw new Error("CUSTOMER_OTP_SECRET_NOT_CONFIGURED");
  return hash(`${secret ?? "local-development-only"}:${offerId}:${phoneHash}:${code}`);
}

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left, "hex");
  const b = Buffer.from(right, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

async function sendCustomerOtp(phone: string, code: string) {
  if (process.env.NODE_ENV !== "production") {
    console.info("[CUSTOMER OTP â€” DEVELOPMENT ONLY]", phone, code);
    return;
  }
  const endpoint = process.env.CUSTOMER_OTP_API_URL;
  const apiKey = process.env.CUSTOMER_OTP_API_KEY;
  if (!endpoint || !apiKey) throw new Error("CUSTOMER_OTP_PROVIDER_NOT_CONFIGURED");
  const url = new URL(endpoint);
  if (url.protocol !== "https:") throw new Error("CUSTOMER_OTP_PROVIDER_MUST_USE_HTTPS");
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ to: phone, message: `Your Arvind SmartSpaces booking OTP is ${code}. It expires shortly. Do not share it.` }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("CUSTOMER_OTP_DELIVERY_FAILED");
}

export async function getBookingLinkContext(token: string) {
  const tokenHash = hash(token);
  const link = await prisma.customerLink.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      purpose: true,
      expiresAt: true,
      revokedAt: true,
      useCount: true,
      maxUses: true,
      offer: {
        select: {
          id: true,
          offerNumber: true,
          workflowStage: true,
          customer: { select: { fullName: true, mobileNumber: true, email: true, residenceType: true } },
          enquiry: {
            select: {
              walkInForm: {
                select: {
                  dateOfBirth: true,
                  address: true,
                  pinCode: true,
                  city: true,
                  state: true,
                  professionWithCompany: true,
                  nriAlternativeMobile: true,
                },
              },
            },
          },
          eoi: {
            select: {
              alternateMobile: true,
              alternateEmail: true,
              enquiry: {
                select: {
                  walkInForm: {
                    select: {
                      dateOfBirth: true,
                      address: true,
                      pinCode: true,
                      city: true,
                      state: true,
                      professionWithCompany: true,
                      nriAlternativeMobile: true,
                    },
                  },
                },
              },
            },
          },
          project: {
            select: {
              name: true,
              allotmentSettings: { select: { termsVersion: true, termsContent: true, otpValiditySeconds: true, otpMaxAttempts: true } },
            },
          },
          inventoryUnit: {
            select: {
              code: true,
              type: true,
              areaSqFt: true,
              facing: true,
              floor: true,
              tower: { select: { name: true } },
            },
          },
        },
      },
      costSheet: {
        select: {
          id: true,
          revision: true,
          status: true,
          totalAmountPaise: true,
          bookingAmountPaise: true,
          eoiPrepaymentPaise: true,
          dueNowPaise: true,
          lines: { orderBy: { sortOrder: "asc" }, select: { id: true, label: true, unitAmountPaise: true } },
        },
      },
    },
  });
  const now = new Date();
  if (!link || link.purpose !== "BOOKING" || link.revokedAt || link.expiresAt <= now ||
      link.useCount >= link.maxUses || link.costSheet?.status !== "APPROVED") {
    return null;
  }

  const termsVersion = link.offer.project.allotmentSettings?.termsVersion?.trim() || "v1.0-default";
  const termsContent =
    link.offer.project.allotmentSettings?.termsContent?.trim() ||
    "Standard booking terms and conditions apply as per the approved cost sheet and project allotment policy.";

  const [activeChallenge, applicantCount, consentCount] = await Promise.all([
    prisma.customerOtpChallenge.findFirst({
    where: { customerLinkId: link.id, verifiedAt: { not: null }, consumedAt: null, expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
      select: { id: true, verifiedAt: true },
    }),
    prisma.bookingApplicant.count({ where: { offerId: link.offer.id } }),
    prisma.consentRecord.count({ where: { offerId: link.offer.id, customerLinkId: link.id } }),
  ]);

  const walkInForm = link.offer.enquiry?.walkInForm ?? link.offer.eoi?.enquiry?.walkInForm ?? null;
  const unit = link.offer.inventoryUnit;
  const prefill = {
    residenceType: link.offer.customer.residenceType ?? (walkInForm?.nriAlternativeMobile ? "NRI" : "LOCAL"),
    dateOfBirth: walkInForm?.dateOfBirth ? walkInForm.dateOfBirth.toISOString().slice(0, 10) : "",
    address: walkInForm?.address ?? "",
    pinCode: walkInForm?.pinCode ?? "",
    city: walkInForm?.city ?? "",
    state: walkInForm?.state ?? "",
    profession: walkInForm?.professionWithCompany ?? "",
    alternativeNumber: link.offer.eoi?.alternateMobile ?? walkInForm?.nriAlternativeMobile ?? "",
    alternativeEmail: link.offer.eoi?.alternateEmail ?? "",
  };

  return {
    linkId: link.id,
    offerId: link.offer.id,
    offerNumber: link.offer.offerNumber,
    projectName: link.offer.project.name,
    unitDetails: unit
      ? {
          code: unit.code,
          towerName: unit.tower?.name ?? null,
          floor: unit.floor,
          type: unit.type,
          areaSqFt: unit.areaSqFt?.toString() ?? null,
          facing: unit.facing,
        }
      : null,
    customerName: link.offer.customer.fullName,
    maskedMobile: link.offer.customer.mobileNumber.replace(/.(?=.{4})/g, "•"),
    customerEmail: link.offer.customer.email,
    prefill,
    termsVersion,
    termsContent,
    otpVerified: Boolean(activeChallenge),
    applicantsSaved: applicantCount > 0 && consentCount >= 2,
    challengeId: activeChallenge?.id ?? null,
    costSheet: link.costSheet ? {
      id: link.costSheet.id,
      revision: link.costSheet.revision,
      totalAmountPaise: link.costSheet.totalAmountPaise.toString(),
      bookingAmountPaise: link.costSheet.bookingAmountPaise.toString(),
      eoiPrepaymentPaise: link.costSheet.eoiPrepaymentPaise.toString(),
      dueNowPaise: link.costSheet.dueNowPaise.toString(),
      lines: link.costSheet.lines.map((line) => ({ label: line.label, amountPaise: line.unitAmountPaise.toString() })),
    } : null,
  };
}

export async function sendBookingOtp(input: { token: string; ipAddress: string }) {
  const tokenHash = hash(input.token);
  const link = await prisma.customerLink.findUnique({
    where: { tokenHash },
    select: {
      id: true, offerId: true, purpose: true, expiresAt: true, revokedAt: true, useCount: true, maxUses: true,
      offer: { select: { customer: { select: { mobileNumber: true } }, project: { select: { allotmentSettings: { select: { otpValiditySeconds: true, otpMaxAttempts: true } } } } } },
    },
  });
  const now = new Date();
  if (!link || link.purpose !== "BOOKING" || link.revokedAt || link.expiresAt <= now || link.useCount >= link.maxUses) {
    throw new Error("BOOKING_LINK_INVALID");
  }
  const phone = link.offer.customer.mobileNumber;
  const phoneHash = hash(phone);
  const ipHash = hash(input.ipAddress || "unknown");
  const windowStart = new Date(now.getTime() - 15 * 60_000);
  const [phoneAttempts, ipAttempts] = await Promise.all([
    prisma.customerOtpChallenge.count({ where: { offerId: link.offerId, phoneHash, createdAt: { gte: windowStart } } }),
    prisma.customerOtpChallenge.count({ where: { ipHash, createdAt: { gte: windowStart } } }),
  ]);
  if (phoneAttempts >= 3 || ipAttempts >= 10) throw new Error("OTP_RATE_LIMITED");

  const code = String(randomInt(100_000, 1_000_000));
  const settings = link.offer.project.allotmentSettings;
  const challenge = await prisma.customerOtpChallenge.create({
    data: {
      offerId: link.offerId,
      customerLinkId: link.id,
      phoneHash,
      codeHash: otpDigest(link.offerId, phoneHash, code),
      ipHash,
      expiresAt: new Date(now.getTime() + (settings?.otpValiditySeconds ?? 600) * 1000),
      maxAttempts: settings?.otpMaxAttempts ?? 3,
    },
    select: { id: true },
  });

  try {
    await sendCustomerOtp(phone, code);
  } catch (error) {
    await prisma.customerOtpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
    throw error;
  }
  return { challengeId: challenge.id };
}

export async function verifyBookingOtp(input: { token: string; code: string }) {
  const tokenHash = hash(input.token);
  const link = await prisma.customerLink.findUnique({
    where: { tokenHash },
    select: { id: true, offerId: true, purpose: true, expiresAt: true, revokedAt: true, offer: { select: { customer: { select: { mobileNumber: true } } } } },
  });
  const now = new Date();
  if (!link || link.purpose !== "BOOKING" || link.revokedAt || link.expiresAt <= now) throw new Error("BOOKING_LINK_INVALID");
  if (!/^\d{6}$/.test(input.code)) throw new Error("OTP_INVALID");

  const phoneHash = hash(link.offer.customer.mobileNumber);
  const challenge = await prisma.customerOtpChallenge.findFirst({
    where: { customerLinkId: link.id, offerId: link.offerId, phoneHash, consumedAt: null, verifiedAt: null, expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
  });
  if (!challenge || challenge.attempts >= challenge.maxAttempts) throw new Error("OTP_EXPIRED");

  const candidate = otpDigest(link.offerId, phoneHash, input.code);
  if (!safeEqual(candidate, challenge.codeHash)) {
    const attempts = await prisma.customerOtpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null, verifiedAt: null, attempts: { lt: challenge.maxAttempts } },
      data: { attempts: { increment: 1 } },
    });
    if (!attempts.count) throw new Error("OTP_EXPIRED");
    throw new Error("OTP_INVALID");
  }

  const updated = await prisma.customerOtpChallenge.updateMany({
    where: { id: challenge.id, consumedAt: null, verifiedAt: null, expiresAt: { gt: now }, attempts: { lt: challenge.maxAttempts } },
    data: { verifiedAt: now },
  });
  if (updated.count !== 1) throw new Error("OTP_EXPIRED");
  return { challengeId: challenge.id };
}

type ApplicantInput = {
  id?: string;
  fullName: string;
  mobileNumber: string;
  email?: string;
  relationship?: string;
  dateOfBirth: string;
  address?: string;
  pinCode?: string;
  city?: string;
  state?: string;
  residenceType?: string;
  fatherOrSpouseName?: string;
  profession?: string;
  designation?: string;
  companyName?: string;
  industry?: string;
  alternativeNumber?: string;
  alternativeEmail?: string;
  permanentAddress?: string;
  correspondenceAddress?: string;
  internationalCorrespondenceAddress?: string;
  maritalStatus?: string;
  anniversaryDate?: string;
  childrenCount?: string;
  ethnicity?: string;
  nationality?: string;
  poaHolderName?: string;
  passportNumber?: string;
  ociNumber?: string;
  isPrimary: boolean;
  isVerifiedContact: boolean;
};

export async function saveBookingApplicants(input: {
  token: string;
  challengeId: string;
  applicants: ApplicantInput[];
  acceptCostSheet: boolean;
  acceptTerms: boolean;
  ipAddress: string;
  userAgent: string;
}) {
  if (!input.acceptCostSheet || !input.acceptTerms) throw new Error("CONSENT_REQUIRED");
  if (!Array.isArray(input.applicants) || input.applicants.length < 1 || input.applicants.length > 4) throw new Error("INVALID_APPLICANTS");
  if (input.applicants.filter((applicant) => applicant.isPrimary).length !== 1) throw new Error("PRIMARY_APPLICANT_REQUIRED");
  if (input.applicants.filter((applicant) => applicant.isVerifiedContact).length !== 1) throw new Error("VERIFIED_EOI_CONTACT_REQUIRED");

  const tokenHash = hash(input.token);
  const link = await prisma.customerLink.findUnique({
    where: { tokenHash },
    select: {
      id: true, offerId: true, costSheetId: true, purpose: true, expiresAt: true, revokedAt: true, useCount: true, maxUses: true,
      offer: { select: { id: true, customerId: true, customer: { select: { fullName: true, mobileNumber: true, email: true } }, project: { select: { allotmentSettings: { select: { termsVersion: true, termsContent: true } } } } } },
      costSheet: { select: { id: true, status: true, totalAmountPaise: true, bookingAmountPaise: true } },
    },
  });
  const now = new Date();
  if (!link || link.purpose !== "BOOKING" || link.revokedAt || link.expiresAt <= now ||
      link.useCount >= link.maxUses || !link.costSheet || link.costSheet.status !== "APPROVED") {
    throw new Error("BOOKING_LINK_INVALID");
  }
  const costSheet = link.costSheet;
  const challenge = await prisma.customerOtpChallenge.findFirst({
    where: {
      id: input.challengeId,
      customerLinkId: link.id,
      offerId: link.offerId,
      verifiedAt: { not: null },
      consumedAt: null,
      expiresAt: { gt: now },
    },
    select: { id: true },
  });
  if (!challenge) throw new Error("OTP_VERIFICATION_REQUIRED");

  const normalized = input.applicants.map((applicant, index) => {
    const name = applicant.isVerifiedContact ? link.offer.customer.fullName : applicant.fullName.trim();
    const mobile = applicant.isVerifiedContact ? link.offer.customer.mobileNumber : applicant.mobileNumber.trim();
    const email = applicant.isVerifiedContact ? link.offer.customer.email : applicant.email?.trim() || null;
    if (!name || name.length > 191 || !/^\+?[0-9]{10,15}$/.test(mobile)) throw new Error("INVALID_APPLICANT_DETAILS");
    const dob = new Date(applicant.dateOfBirth);
    if (!applicant.dateOfBirth || Number.isNaN(dob.getTime()) || dob > now) throw new Error("INVALID_APPLICANT_DOB");
    if (email && (email.length > 191 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw new Error("INVALID_APPLICANT_EMAIL");
    const residenceType: "NRI" | "OUTSTATION" | "LOCAL" = applicant.residenceType === "NRI" ? "NRI" : applicant.residenceType === "OUTSTATION" ? "OUTSTATION" : "LOCAL";
    if (residenceType === "NRI" && !applicant.passportNumber?.trim() && !applicant.ociNumber?.trim()) throw new Error("NRI_PASSPORT_OR_OCI_REQUIRED");
    const alternativeEmail = applicant.alternativeEmail?.trim() || null;
    if (alternativeEmail && (alternativeEmail.length > 191 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(alternativeEmail))) throw new Error("INVALID_APPLICANT_EMAIL");
    const alternativeNumber = applicant.alternativeNumber?.trim() || null;
    if (alternativeNumber && !/^\+?[0-9]{10,15}$/.test(alternativeNumber)) throw new Error("INVALID_APPLICANT_DETAILS");
    if (!applicant.isPrimary && !applicant.relationship?.trim()) throw new Error("APPLICANT_RELATIONSHIP_REQUIRED");
    const childrenCount = applicant.childrenCount?.trim() ? Number(applicant.childrenCount) : null;
    if (childrenCount !== null && (!Number.isInteger(childrenCount) || childrenCount < 0 || childrenCount > 20)) throw new Error("INVALID_CHILDREN_COUNT");
    const anniversaryDate = applicant.anniversaryDate?.trim() ? new Date(applicant.anniversaryDate) : null;
    if (anniversaryDate && (Number.isNaN(anniversaryDate.getTime()) || anniversaryDate > now)) throw new Error("INVALID_ANNIVERSARY_DATE");
    return {
      id: applicant.id,
      fullName: name,
      mobileNumber: mobile,
      email,
      relationship: applicant.isPrimary ? "SELF" : applicant.relationship?.trim().slice(0, 100) || null,
      isPrimary: applicant.isPrimary,
      isVerifiedContact: applicant.isVerifiedContact,
      sortOrder: index,
      dateOfBirth: dob,
      residenceType,
      fatherOrSpouseName: applicant.fatherOrSpouseName?.trim().slice(0, 191) || null,
      profession: applicant.profession?.trim().slice(0, 191) || null,
      designation: applicant.designation?.trim().slice(0, 191) || null,
      companyName: applicant.companyName?.trim().slice(0, 191) || null,
      industry: applicant.industry?.trim().slice(0, 100) || null,
      alternativeNumber,
      alternativeEmail,
      permanentAddress: applicant.permanentAddress?.trim().slice(0, 4000) || applicant.address?.trim().slice(0, 2000) || null,
      correspondenceAddress: applicant.correspondenceAddress?.trim().slice(0, 4000) || null,
      internationalCorrespondenceAddress: residenceType === "NRI" ? applicant.internationalCorrespondenceAddress?.trim().slice(0, 4000) || null : null,
      maritalStatus: applicant.maritalStatus?.trim().slice(0, 50) || null,
      anniversaryDate,
      childrenCount,
      ethnicity: applicant.ethnicity?.trim().slice(0, 100) || null,
      nationality: applicant.nationality?.trim().slice(0, 100) || null,
      poaHolderName: applicant.poaHolderName?.trim().slice(0, 191) || null,
      passportNumberEncrypted: residenceType === "NRI" ? encryptBookingPii(applicant.passportNumber) : null,
      ociNumberEncrypted: residenceType === "NRI" ? encryptBookingPii(applicant.ociNumber) : null,
      address: applicant.address?.trim().slice(0, 2000) || null,
      pinCode: applicant.pinCode?.trim().slice(0, 10) || null,
      city: applicant.city?.trim().slice(0, 100) || null,
      state: applicant.state?.trim().slice(0, 100) || null,
    };
  });

  const termsVersion = link.offer.project.allotmentSettings?.termsVersion?.trim() || "v1.0-default";
  const termsContent =
    link.offer.project.allotmentSettings?.termsContent?.trim() ||
    "Standard booking terms and conditions apply as per the approved cost sheet and project allotment policy.";
  const termsHash = hash(termsContent);
  const costSheetHash = hash(`${costSheet.id}:${costSheet.totalAmountPaise}:${costSheet.bookingAmountPaise}`);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.bookingApplicant.findMany({
      where: { offerId: link.offerId },
      select: { id: true, isPrimary: true, customerId: true, mobileVerifiedAt: true, passportNumberEncrypted: true, ociNumberEncrypted: true },
    });
    const existingIds = new Set(existing.map((item) => item.id));
    const existingById = new Map(existing.map((item) => [item.id, item]));
    const keepIds: string[] = [];

    for (const applicant of normalized) {
      const existingId = applicant.id && existingIds.has(applicant.id) ? applicant.id : null;
      const data = {
        fullName: applicant.fullName,
        mobileNumber: applicant.mobileNumber,
        email: applicant.email,
        relationship: applicant.relationship,
        isPrimary: applicant.isPrimary,
        sortOrder: applicant.sortOrder,
        dateOfBirth: applicant.dateOfBirth,
        residenceType: applicant.residenceType,
        fatherOrSpouseName: applicant.fatherOrSpouseName,
        profession: applicant.profession,
        designation: applicant.designation,
        companyName: applicant.companyName,
        industry: applicant.industry,
        alternativeNumber: applicant.alternativeNumber,
        alternativeEmail: applicant.alternativeEmail,
        permanentAddress: applicant.permanentAddress,
        correspondenceAddress: applicant.correspondenceAddress,
        internationalCorrespondenceAddress: applicant.internationalCorrespondenceAddress,
        maritalStatus: applicant.maritalStatus,
        anniversaryDate: applicant.anniversaryDate,
        childrenCount: applicant.childrenCount,
        ethnicity: applicant.ethnicity,
        nationality: applicant.nationality,
        poaHolderName: applicant.poaHolderName,
        passportNumberEncrypted: applicant.residenceType === "NRI" ? applicant.passportNumberEncrypted ?? (existingId ? existingById.get(existingId)?.passportNumberEncrypted ?? null : null) : null,
        ociNumberEncrypted: applicant.residenceType === "NRI" ? applicant.ociNumberEncrypted ?? (existingId ? existingById.get(existingId)?.ociNumberEncrypted ?? null : null) : null,
        address: applicant.address,
        pinCode: applicant.pinCode,
        city: applicant.city,
        state: applicant.state,
        ...(applicant.isVerifiedContact ? { customer: { connect: { id: link.offer.customerId } }, mobileVerifiedAt: now } : {}),
      };
      const saved = existingId
        ? await tx.bookingApplicant.update({ where: { id: existingId }, data, select: { id: true } })
        : await tx.bookingApplicant.create({ data: { offer: { connect: { id: link.offerId } }, ...data }, select: { id: true } });
      keepIds.push(saved.id);
    }

    const removedApplicants = existing.filter((item) => !keepIds.includes(item.id));
    if (removedApplicants.length > 0) {
      if (removedApplicants.some((item) => item.customerId === link.offer.customerId || item.mobileVerifiedAt !== null)) {
        const verifiedReplacementExists = normalized.some(
          (item) =>
            item.isVerifiedContact &&
            item.mobileNumber === link.offer.customer.mobileNumber &&
            (item.email ?? null) === (link.offer.customer.email ?? null),
        );
        if (!verifiedReplacementExists) {
          throw new Error("OTP_TAGGED_APPLICANT_CANNOT_BE_REMOVED");
        }
      }
      const removedIds = removedApplicants.map((item) => item.id);
      const documents = await tx.kycDocument.count({ where: { applicantId: { in: removedIds } } });
      if (documents > 0) throw new Error("APPLICANTS_WITH_DOCUMENTS_CANNOT_BE_REMOVED");
      await tx.bookingApplicant.deleteMany({ where: { id: { in: removedIds }, offerId: link.offerId } });
    }

    const primaryApplicant = await tx.bookingApplicant.findFirst({
      where: { offerId: link.offerId, isPrimary: true },
      select: { id: true },
    });
    if (!primaryApplicant) throw new Error("PRIMARY_APPLICANT_REQUIRED");

    const consentRows = [
      {
        offerId: link.offerId,
        applicantId: primaryApplicant.id,
        customerLinkId: link.id,
        costSheetId: costSheet.id,
        policyType: "COST_SHEET" as const,
        policyVersion: `COST-SHEET-${costSheet.id}`,
        policyHash: costSheetHash,
        policyContent: JSON.stringify({
          costSheetId: costSheet.id,
          totalAmountPaise: costSheet.totalAmountPaise.toString(),
          bookingAmountPaise: costSheet.bookingAmountPaise.toString(),
        }),
        ipAddress: input.ipAddress || null,
        userAgent: input.userAgent || null,
      },
      {
        offerId: link.offerId,
        applicantId: primaryApplicant.id,
        customerLinkId: link.id,
        costSheetId: costSheet.id,
        policyType: "TERMS_AND_CONDITIONS" as const,
        policyVersion: termsVersion,
        policyHash: termsHash,
        policyContent: termsContent,
        ipAddress: input.ipAddress || null,
        userAgent: input.userAgent || null,
      },
    ];
    for (const consent of consentRows) {
      const exists = await tx.consentRecord.findFirst({
        where: {
          offerId: consent.offerId,
          applicantId: consent.applicantId,
          customerLinkId: consent.customerLinkId,
          policyType: consent.policyType,
          policyVersion: consent.policyVersion,
          policyHash: consent.policyHash,
        },
        select: { id: true },
      });
      if (!exists) await tx.consentRecord.create({ data: consent });
    }

    await tx.customerOtpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: now } });
    await tx.auditLog.create({
      data: {
        projectId: (await tx.offer.findUnique({ where: { id: link.offerId }, select: { projectId: true } }))!.projectId,
        action: "BOOKING_APPLICANTS_SAVED",
        entityType: "Offer",
        entityId: link.offerId,
        after: { applicantCount: normalized.length, primaryApplicantId: primaryApplicant.id, costSheetId: costSheet.id },
      },
    });

    for (const applicantId of keepIds) {
      await enqueueSalesforceSync(tx, "APPLICANT", applicantId);
    }

    return { applicantCount: normalized.length, primaryApplicantId: primaryApplicant.id };
  }, { isolationLevel: "Serializable" });
}


export async function getBookingResultContext(token: string) {
  const tokenHash = hash(token);
  const link = await prisma.customerLink.findUnique({
    where: { tokenHash },
    select: {
      purpose: true,
      offer: {
        select: {
          id: true,
          offerNumber: true,
          workflowStage: true,
          projectId: true,
          eoi: { select: { eoiNumber: true, payment: { select: { status: true, amountPaid: true } } } },
          consentRecords: { where: { policyType: "E_SIGN" }, select: { signatureStatus: true } },
          bookingApplicants: { select: { id: true } },
          customer: { select: { fullName: true } },
          project: { select: { name: true } },
          createdBy: { select: { fullName: true, role: true, phoneNumber: true } },
          allotmentParticipants: {
            orderBy: { schedule: { allotmentDate: "asc" } },
            take: 1,
            select: { schedule: { select: { allotmentDate: true, format: true } } },
          },
          costSheets: {
            where: { status: "APPROVED" },
            orderBy: { revision: "desc" },
            take: 1,
            select: { totalAmountPaise: true },
          },
          bookingPayments: {
            where: { status: "REALISED" },
            orderBy: { realisedAt: "desc" },
            select: { amountPaise: true, gatewayPaymentId: true, realisedAt: true },
          },
        },
      },
    },
  });
  if (!link || !["BOOKING", "BALANCE_PAYMENT"].includes(link.purpose)) return null;
  const eoiPaid = link.offer.eoi?.payment?.status === "PAID" && Number(link.offer.eoi.payment.amountPaid) > 0;
  const allApplicantsSigned = link.offer.bookingApplicants.length > 0 &&
    link.offer.consentRecords.length >= link.offer.bookingApplicants.length &&
    link.offer.consentRecords.every((record) => record.signatureStatus === "SIGNED");
  if ((!eoiPaid && link.offer.bookingPayments.length === 0) || !allApplicantsSigned) return null;

  const salesManager = link.offer.createdBy.role === "SALES_MANAGER"
    ? link.offer.createdBy
    : await prisma.projectStaffAccess.findFirst({
        where: { projectId: link.offer.projectId, canManage: true, staff: { role: "SALES_MANAGER", isActive: true } },
        orderBy: { createdAt: "asc" },
        select: { staff: { select: { fullName: true, phoneNumber: true } } },
      }).then((mapping) => mapping?.staff ?? null);

  return {
    offerId: link.offer.id,
    offerNumber: link.offer.offerNumber,
    eoiNumber: link.offer.eoi?.eoiNumber ?? null,
    workflowStage: link.offer.workflowStage,
    customerName: link.offer.customer.fullName,
    projectName: link.offer.project.name,
    salesManagerName: salesManager?.fullName ?? null,
    salesManagerPhone: salesManager?.phoneNumber ?? null,
    allotmentDate: link.offer.allotmentParticipants[0]?.schedule.allotmentDate?.toISOString() ?? null,
    allotmentFormat: link.offer.allotmentParticipants[0]?.schedule.format ?? null,
    totalAmountPaise: link.offer.costSheets[0]?.totalAmountPaise.toString() ?? "0",
    payments: link.offer.bookingPayments.map((payment) => ({
      amountPaise: payment.amountPaise.toString(),
      reference: payment.gatewayPaymentId,
      realisedAt: payment.realisedAt?.toISOString() ?? null,
    })),
  };
}

export async function getBookingKycContext(token: string) {
  const tokenHash = hash(token);
  const link = await prisma.customerLink.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      offerId: true,
      purpose: true,
      expiresAt: true,
      revokedAt: true,
      costSheetId: true,
      costSheet: { select: { status: true } },
      offer: {
        select: {
          offerNumber: true,
          workflowStage: true,
          customer: { select: { fullName: true } },
          project: { select: { name: true, allotmentSettings: { select: { termsVersion: true } } } },
          consentRecords: {
            where: { policyType: "E_SIGN" },
            orderBy: { acceptedAt: "desc" },
            take: 1,
            select: { signatureStatus: true, signatureProvider: true },
          },
          eoi: { select: { payment: { select: { status: true, amountPaid: true } } } },
          bookingPayments: { where: { status: "REALISED" }, select: { id: true } },
          bookingApplicants: {
            orderBy: { sortOrder: "asc" },
            select: {
              id: true, fullName: true, isPrimary: true, residenceType: true, panLast4: true, aadhaarLast4: true,
              kycVerifications: { select: { type: true, status: true, failureReason: true, verifiedAt: true } },
              documents: { where: { documentType: "APPLICANT_PHOTO", scanStatus: "CLEAN" }, select: { id: true } },
              consents: {
                where: { policyType: "E_SIGN" },
                orderBy: { acceptedAt: "desc" },
                take: 1,
                select: { signatureStatus: true },
              },
            },
          },
        },
      },
    },
  });
  const now = new Date();
  if (!link || link.purpose !== "BOOKING" || link.revokedAt || link.expiresAt <= now ||
      link.costSheet?.status !== "APPROVED" || !link.offer.bookingApplicants.length) return null;
  const eoiPaid = link.offer.eoi?.payment?.status === "PAID" && Number(link.offer.eoi.payment.amountPaid) > 0;
  if (!eoiPaid && link.offer.bookingPayments.length === 0) return null;

  return {
    linkId: link.id,
    offerId: link.offerId,
    offerNumber: link.offer.offerNumber,
    workflowStage: link.offer.workflowStage,
    customerName: link.offer.customer.fullName,
    projectName: link.offer.project.name,
    termsVersion: link.offer.project.allotmentSettings?.termsVersion ?? null,
    signatureStatus: link.offer.consentRecords[0]?.signatureStatus ?? "NOT_STARTED",
    signatureProvider: link.offer.consentRecords[0]?.signatureProvider ?? null,
    applicants: link.offer.bookingApplicants.map((applicant) => ({
      id: applicant.id,
      fullName: applicant.fullName,
      isPrimary: applicant.isPrimary,
      residenceType: applicant.residenceType ?? "LOCAL",
      photoUploaded: applicant.documents.length > 0,
      panLast4: applicant.panLast4,
      aadhaarLast4: applicant.aadhaarLast4,
      panVerified: applicant.kycVerifications.some((item) => item.type === "PAN" && item.status === "VERIFIED"),
      aadhaarVerified: applicant.kycVerifications.some((item) => item.type === "AADHAAR" && item.status === "VERIFIED"),
      passportVerified: applicant.kycVerifications.some((item) => ["PASSPORT", "OCI"].includes(item.type) && item.status === "VERIFIED"),
      panAcknowledgementVerified: applicant.kycVerifications.some((item) => item.type === "PAN_ACKNOWLEDGEMENT" && item.status === "VERIFIED"),
      nriStatusVerified: applicant.kycVerifications.some((item) => item.type === "NRI_STATUS_PROOF" && item.status === "VERIFIED"),
      internationalAddressVerified: applicant.kycVerifications.some((item) => item.type === "INTERNATIONAL_ADDRESS_PROOF" && item.status === "VERIFIED"),
      panFailureReason: applicant.kycVerifications.find((item) => item.type === "PAN")?.failureReason ?? null,
      aadhaarFailureReason: applicant.kycVerifications.find((item) => item.type === "AADHAAR")?.failureReason ?? null,
      esignSigned: applicant.consents[0]?.signatureStatus === "SIGNED",
    })),
  };
}

export async function markOfferKycCompleteIfReady(offerId: string) {
  const [applicants, offer] = await Promise.all([
    prisma.bookingApplicant.findMany({ where: { offerId }, select: { residenceType: true, kycVerifications: { select: { type: true, status: true } }, documents: { where: { documentType: "APPLICANT_PHOTO", scanStatus: "CLEAN" }, select: { id: true } } } }),
    prisma.offer.findUnique({ where: { id: offerId }, select: { projectId: true, workflowStage: true } }),
  ]);
  const verifiedApplicants = applicants.filter((applicant) => isApplicantKycComplete({
  residenceType: applicant.residenceType,
  verifiedTypes: applicant.kycVerifications
    .filter((item) => item.status === "VERIFIED")
    .map((item) => item.type),
  photoUploaded: applicant.documents.length > 0,
})).length;
  const totalApplicants = applicants.length;
  if (!offer || totalApplicants === 0 || totalApplicants !== verifiedApplicants) return false;
  const changed = offer.workflowStage === "CLOSED_WON" ? 0 : (await prisma.offer.updateMany({
    where: { id: offerId, workflowStage: { not: "CLOSED_WON" } },
    data: { workflowStage: "KYC_AND_SIGN" },
  })).count;
  if (changed > 0) {
    await prisma.$transaction(async (tx) => {
      await enqueueSalesforceSync(tx, "OFFER", offerId);
    });
    await prisma.auditLog.create({
      data: {
        projectId: offer.projectId,
        action: "BOOKING_APPLICANT_KYC_COMPLETED",
        entityType: "Offer",
        entityId: offerId,
        after: { applicantCount: totalApplicants, verifiedApplicantCount: verifiedApplicants },
      },
    });
  }
  return true;
}

export async function getBalancePaymentContext(token: string) {
  const tokenHash = hash(token);
  const link = await prisma.customerLink.findUnique({
    where: { tokenHash },
    select: {
      id: true, offerId: true, costSheetId: true, purpose: true, expiresAt: true, revokedAt: true, useCount: true, maxUses: true,
      offer: {
        select: {
          offerNumber: true,
          workflowStage: true,
          customer: { select: { fullName: true, email: true } },
          project: { select: { name: true } },
          eoi: { select: { payment: { select: { status: true, amountPaid: true } } } },
          bookingApplicants: { select: { id: true } },
          consentRecords: { where: { policyType: "E_SIGN" }, select: { signatureStatus: true } },
          bookingPayments: { where: { status: "REALISED" }, select: { amountPaise: true } },
        },
      },
      costSheet: { select: { id: true, status: true, totalAmountPaise: true, eoiPrepaymentPaise: true } },
    },
  });
  const now = new Date();
  if (!link || link.purpose !== "BALANCE_PAYMENT" || link.revokedAt || link.expiresAt <= now ||
      link.useCount >= link.maxUses || link.costSheet?.status !== "APPROVED" ||
      link.offer.workflowStage !== "CLOSED_WON" ||
      link.offer.bookingApplicants.length === 0 ||
      link.offer.consentRecords.length < link.offer.bookingApplicants.length ||
      link.offer.consentRecords.some((record) => record.signatureStatus !== "SIGNED")) return null;
  const eoiPrepayment = link.offer.eoi?.payment?.status === "PAID"
    ? decimalToPaise(link.offer.eoi.payment.amountPaid)
    : 0n;
  const realised = link.offer.bookingPayments.reduce((sum, payment) => sum + payment.amountPaise, 0n);
  const paid = eoiPrepayment + realised;
  const dueNow = link.costSheet!.totalAmountPaise > paid ? link.costSheet!.totalAmountPaise - paid : 0n;
  return {
    offerNumber: link.offer.offerNumber,
    projectName: link.offer.project.name,
    customerName: link.offer.customer.fullName,
    customerEmail: link.offer.customer.email,
    totalAmountPaise: link.costSheet!.totalAmountPaise.toString(),
    eoiPrepaymentPaise: eoiPrepayment.toString(),
    dueNowPaise: dueNow.toString(),
  };
}
