"use server";

import { createHash, randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasProjectAccess } from "@/src/lib/allotment/policy";
import { can } from "@/src/lib/permissions";
import { prisma } from "@/src/lib/prisma";

function normalizeMobile(value: string) {
  return value.replace(/[\s()-]/g, "");
}

export async function lookupAllotmentOffer(formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff || !can(staff.role, "allotment:manage")) {
    redirect("/allotment?error=not-found");
  }

  const raw = formData.get("lookup");
  const lookup = typeof raw === "string" ? raw.trim() : "";
  if (!lookup || lookup.length > 80) redirect("/allotment?error=not-found");

  const requestHeaders = await headers();
  const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || requestHeaders.get("x-real-ip") || "unknown";
  const ipHash = createHash("sha256").update(ip).digest("hex");
  const windowStart = new Date(Date.now() - 15 * 60_000);
  const rateLimitPassed = await prisma.$transaction(async (tx) => {
    const [staffAttempts, ipAttempts] = await Promise.all([
      tx.allotmentLookupAttempt.count({ where: { staffId: staff.id, createdAt: { gte: windowStart } } }),
      tx.allotmentLookupAttempt.count({ where: { ipHash, createdAt: { gte: windowStart } } }),
    ]);
    if (staffAttempts >= 10 || ipAttempts >= 30) return false;
    await tx.allotmentLookupAttempt.create({ data: { staffId: staff.id, ipHash } });
    return true;
  }, { isolationLevel: "Serializable" });

  if (!rateLimitPassed) redirect("/allotment?error=not-found");

  const normalizedMobile = normalizeMobile(lookup);
  const mobileCandidates = [normalizedMobile];
  if (/^\d{10}$/.test(normalizedMobile)) mobileCandidates.push(`+91${normalizedMobile}`);

  const offer = await prisma.offer.findFirst({
    where: {
      OR: [
        { id: lookup },
        { offerNumber: lookup },
        { eoi: { is: { eoiNumber: lookup } } },
        { customer: { is: { mobileNumber: { in: mobileCandidates } } } },
      ],
    },
    select: { id: true, projectId: true },
    orderBy: { updatedAt: "desc" },
  });

  if (!offer || !(await hasProjectAccess(staff, offer.projectId))) {
    redirect("/allotment?error=not-found");
  }

  redirect(`/allotment/${offer.id}`);
}

export async function createDirectOfferFromEnquiry(enquiryId: string) {
  const staff = await getCurrentStaff();
  if (!staff || !can(staff.role, "allotment:manage")) redirect("/dashboard");
  if (typeof enquiryId !== "string" || enquiryId.length > 191) redirect("/sales/enquiries");

  const enquiry = await prisma.enquiry.findUnique({
    where: { id: enquiryId },
    select: {
      id: true,
      enquiryNumber: true,
      customerId: true,
      projectId: true,
      assignedStaffId: true,
      taggedById: true,
      lastOtpTaggedAt: true,
      status: true,
      customer: { select: { fullName: true, mobileVerified: true } },
      project: {
        select: {
          status: true,
          allotmentSettings: {
            select: { phase: true, allotmentEndAt: true, directSwitchAt: true },
          },
        },
      },
    },
  });
  if (!enquiry || enquiry.project.status !== "ACTIVE" || enquiry.status === "CLOSED" ||
      !enquiry.customer.mobileVerified || !enquiry.lastOtpTaggedAt) {
    redirect(`/sales/enquiries/${enquiryId}?offerError=not-eligible`);
  }

  if (staff.role !== "ADMIN" && enquiry.assignedStaffId !== staff.id && !can(staff.role, "enquiry:read:team")) {
    redirect("/sales/enquiries");
  }
  if (!(await hasProjectAccess(staff, enquiry.projectId))) redirect("/sales/enquiries");

  const now = new Date();
  const settings = enquiry.project.allotmentSettings;
  const directMode = !settings ||
    settings.phase === "DIRECT" ||
    Boolean(settings.directSwitchAt && settings.directSwitchAt <= now) ||
    Boolean(settings.allotmentEndAt && settings.allotmentEndAt < now);
  if (!directMode) redirect(`/sales/enquiries/${enquiryId}?offerError=eoi-phase-active`);

  const offer = await prisma.$transaction(async (tx) => {
    const existing = await tx.offer.findFirst({
      where: {
        enquiryId,
        eoiId: null,
        status: { in: ["DRAFT", "APPROVED", "PENDING_APPROVAL"] },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    if (existing) return existing;

    const created = await tx.offer.create({
      data: {
        offerNumber: `OFR-${Date.now()}-${randomBytes(3).toString("hex").toUpperCase()}`,
        enquiryId,
        customerId: enquiry.customerId,
        projectId: enquiry.projectId,
        revision: 1,
        status: "DRAFT",
        baseAmount: "0.00",
        discountAmount: "0.00",
        finalAmount: "0.00",
        createdById: staff.id,
        workflowStage: "ENTRY",
      },
      select: { id: true },
    });

    await tx.auditLog.create({
      data: {
        projectId: enquiry.projectId,
        actorId: staff.id,
        action: "DIRECT_ALLOTMENT_OFFER_CREATED",
        entityType: "Offer",
        entityId: created.id,
        after: { enquiryId, enquiryNumber: enquiry.enquiryNumber, customerId: enquiry.customerId },
      },
    });
    return created;
  }, { isolationLevel: "Serializable" });

  revalidatePath(`/sales/enquiries/${enquiryId}`);
  redirect(`/allotment/${offer.id}`);
}
