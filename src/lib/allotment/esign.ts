import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { prisma } from "@/src/lib/prisma";

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function createBookingEsignSession(input: {
  token: string;
  signatureNames: Record<string, string>;
  ipAddress: string;
  userAgent: string;
}) {
  const endpoint = process.env.ESIGN_API_URL;
  const apiKey = process.env.ESIGN_API_KEY;
  const webhookSecret = process.env.ESIGN_WEBHOOK_SECRET;
  if (!endpoint || !apiKey || !webhookSecret) throw new Error("ESIGN_PROVIDER_NOT_CONFIGURED");
  const endpointUrl = new URL(endpoint);
  if (endpointUrl.protocol !== "https:") throw new Error("ESIGN_PROVIDER_MUST_USE_HTTPS");

  const tokenHash = hash(input.token);
  const now = new Date();
  const link = await prisma.customerLink.findUnique({
    where: { tokenHash },
    select: {
      id: true, offerId: true, costSheetId: true, purpose: true, expiresAt: true, revokedAt: true, useCount: true, maxUses: true,
      offer: {
        select: {
          id: true, offerNumber: true, projectId: true,
          project: { select: { name: true, allotmentSettings: { select: { termsVersion: true, termsContent: true } } } },
          customer: { select: { fullName: true } },
          bookingApplicants: {
            orderBy: { sortOrder: "asc" },
            select: {
              id: true, fullName: true, mobileNumber: true, email: true,
              kycVerifications: { select: { type: true, status: true } },
            },
          },
          costSheets: {
            where: { status: "APPROVED" },
            orderBy: { revision: "desc" },
            take: 1,
            select: { id: true, revision: true, totalAmountPaise: true, lines: { orderBy: { sortOrder: "asc" }, select: { label: true, totalAmountPaise: true } } },
          },
        },
      },
    },
  });
  if (!link || link.purpose !== "BOOKING" || link.revokedAt || link.expiresAt <= now || link.useCount >= link.maxUses) {
    throw new Error("BOOKING_LINK_INVALID");
  }
  const terms = link.offer.project.allotmentSettings;
  const costSheet = link.offer.costSheets[0];
  if (!terms?.termsVersion || !terms.termsContent || !costSheet || costSheet.id !== link.costSheetId) {
    throw new Error("BOOKING_DOCUMENTS_NOT_READY");
  }
  if (!link.offer.bookingApplicants.length || link.offer.bookingApplicants.some((applicant) =>
    !applicant.kycVerifications.some((item) => item.type === "PAN" && item.status === "VERIFIED") ||
    !applicant.kycVerifications.some((item) => item.type === "AADHAAR" && item.status === "VERIFIED")
  )) throw new Error("ALL_APPLICANTS_KYC_REQUIRED");

  const applicants = link.offer.bookingApplicants.map((applicant) => {
    const signatureName = input.signatureNames[applicant.id]?.trim();
    if (!signatureName || signatureName.toLocaleLowerCase() !== applicant.fullName.toLocaleLowerCase()) {
      throw new Error("SIGNATURE_NAME_MISMATCH");
    }
    return {
      id: applicant.id,
      name: applicant.fullName,
      email: applicant.email,
      mobile: applicant.mobileNumber,
      signatureName,
    };
  });

  const existing = await prisma.consentRecord.findFirst({
    where: { offerId: link.offerId, policyType: "E_SIGN", signatureStatus: "PENDING", signatureUrl: { not: null } },
    select: { signatureUrl: true, signatureProvider: true },
  });
  if (existing?.signatureUrl) return { signingUrl: existing.signatureUrl, provider: existing.signatureProvider ?? "EXTERNAL" };

  const baseUrl = process.env.APP_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  if (!baseUrl) throw new Error("APP_BASE_URL_NOT_CONFIGURED");
  const reference = randomUUID();
  const response = await fetch(endpointUrl, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      reference,
      offerNumber: link.offer.offerNumber,
      project: link.offer.project.name,
      signers: applicants,
      document: {
        costSheetRevision: costSheet.revision,
        totalAmountPaise: costSheet.totalAmountPaise.toString(),
        lines: costSheet.lines.map((line) => ({ label: line.label, amountPaise: line.totalAmountPaise.toString() })),
        termsVersion: terms.termsVersion,
        termsContent: terms.termsContent,
      },
      returnUrl: new URL(`/c/${input.token}/sign?return=1`, baseUrl).toString(),
      webhookUrl: new URL("/api/allotment/esign/webhook", baseUrl).toString(),
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error("ESIGN_PROVIDER_REQUEST_FAILED");
  const result = await response.json() as { reference?: string; signingUrl?: string; provider?: string };
  if (result.reference !== reference || typeof result.signingUrl !== "string") throw new Error("ESIGN_PROVIDER_RESPONSE_INVALID");
  const signingUrl = new URL(result.signingUrl);
  if (signingUrl.protocol !== "https:") throw new Error("ESIGN_PROVIDER_URL_INVALID");

  const policyHash = hash(JSON.stringify({
    termsVersion: terms.termsVersion,
    termsContent: terms.termsContent,
    costSheetId: costSheet.id,
    totalAmountPaise: costSheet.totalAmountPaise.toString(),
  }));
  const provider = (result.provider || process.env.ESIGN_PROVIDER_NAME || "EXTERNAL").slice(0, 64);

  await prisma.$transaction(async (tx) => {
    for (const applicant of applicants) {
      await tx.consentRecord.create({
        data: {
          offerId: link.offerId,
          applicantId: applicant.id,
          customerLinkId: link.id,
          costSheetId: costSheet.id,
          policyType: "E_SIGN",
          policyVersion: `ESIGN-${terms.termsVersion}`,
          policyHash,
          policyContent: terms.termsContent,
          signatureName: applicant.signatureName,
          signatureProvider: provider,
          signatureReference: `${reference}:${applicant.id}`,
          signatureUrl: signingUrl.toString(),
          signatureStatus: "PENDING",
          acceptedAt: now,
          ipAddress: input.ipAddress || null,
          userAgent: input.userAgent || null,
        },
      });
    }
    await tx.auditLog.create({
      data: {
        projectId: link.offer.projectId,
        action: "BOOKING_ESIGN_SESSION_CREATED",
        entityType: "Offer",
        entityId: link.offerId,
        after: { provider, applicantCount: applicants.length, providerReference: reference },
      },
    });
  });

  return { signingUrl: signingUrl.toString(), provider };
}

export function verifyEsignWebhook(rawBody: string, signature: string) {
  const secret = process.env.ESIGN_WEBHOOK_SECRET;
  if (!secret || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(rawBody).digest("hex"), "hex");
  const received = Buffer.from(signature, "hex");
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export async function processEsignWebhook(input: {
  reference: string;
  status: string;
  signedAt?: string;
  documentHash?: string;
}) {
  if (!/^[0-9a-f-]{36}$/i.test(input.reference)) throw new Error("INVALID_ESIGN_REFERENCE");
  const status = input.status.toUpperCase();
  if (!["SIGNED", "COMPLETED", "FAILED", "REJECTED", "EXPIRED"].includes(status)) throw new Error("INVALID_ESIGN_STATUS");
  const isSigned = status === "SIGNED" || status === "COMPLETED";
  const signedAt = input.signedAt ? new Date(input.signedAt) : new Date();
  if (Number.isNaN(signedAt.getTime())) throw new Error("INVALID_ESIGN_TIMESTAMP");

  const records = await prisma.consentRecord.findMany({
    where: { policyType: "E_SIGN", signatureReference: { startsWith: `${input.reference}:` } },
    select: { id: true, offerId: true, applicantId: true, offer: { select: { projectId: true } } },
  });
  if (!records.length) throw new Error("ESIGN_REFERENCE_NOT_FOUND");

  await prisma.$transaction(async (tx) => {
    await tx.consentRecord.updateMany({
      where: { policyType: "E_SIGN", signatureReference: { startsWith: `${input.reference}:` } },
      data: {
        signatureStatus: isSigned ? "SIGNED" : "FAILED",
        signedAt: isSigned ? signedAt : null,
        signatureUrl: null,
      },
    });
    await tx.auditLog.create({
      data: {
        projectId: records[0].offer.projectId,
        action: isSigned ? "BOOKING_ESIGN_COMPLETED" : "BOOKING_ESIGN_FAILED",
        entityType: "Offer",
        entityId: records[0].offerId,
        after: { providerReference: input.reference, status, documentHash: input.documentHash ?? null },
      },
    });
    if (isSigned) {
      const pending = await tx.consentRecord.count({
        where: { offerId: records[0].offerId, policyType: "E_SIGN", signatureStatus: { not: "SIGNED" } },
      });
      if (pending === 0) {
        await tx.customerLink.updateMany({
          where: { offerId: records[0].offerId, purpose: "BOOKING", revokedAt: null },
          data: { useCount: 1, lastUsedAt: signedAt },
        });
      }
    }
  });
  return { success: isSigned, offerId: records[0].offerId };
}
