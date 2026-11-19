"use server";

import { createHash, randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasProjectAccess, requireProjectPermission } from "@/src/lib/allotment/policy";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "@/src/lib/prisma";

function normalizeMobile(value: string) {
  return value.replace(/[\\s()-]/g, "");
}

export async function openEoiAllotmentDesk(formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff) redirect("/dashboard");

  const eoiId = String(formData.get("eoiId") ?? "").trim();
  if (!eoiId || eoiId.length > 191) redirect("/allotment/schedule?error=invalid-eoi");

  const eoi = await prisma.eOI.findUnique({
    where: { id: eoiId },
    select: {
      id: true, eoiNumber: true, customerId: true, projectId: true, enquiryId: true,
      createdById: true, status: true,
      project: { select: { status: true } },
    },
  });
  if (!eoi || eoi.status !== "ALLOTMENT_PENDING" || eoi.project.status !== "ACTIVE") {
    redirect("/allotment/schedule?error=eoi-not-ready");
  }
  await requireProjectPermission(staff, eoi.projectId, "allotment:manage", { requireManage: true });

  const participant = await prisma.allotmentParticipant.findFirst({
    where: {
      eoiId,
      schedule: { projectId: eoi.projectId, status: "SCHEDULED" },
    },
    select: { id: true },
  });
  if (!participant) redirect("/allotment/schedule?error=eoi-not-scheduled");

  const published = await prisma.auditLog.findFirst({
    where: {
      projectId: eoi.projectId,
      entityType: "ALLOTMENT_ORDER",
      entityId: eoi.projectId,
      action: "SITE_HEAD_ALLOTMENT_ORDER_PUBLISHED",
    },
    orderBy: { createdAt: "desc" },
    select: { after: true },
  });
  const snapshot = published?.after;
  const orderedEoiIds = snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
    ? (snapshot as { orderedEoiIds?: unknown }).orderedEoiIds
    : null;
  if (!Array.isArray(orderedEoiIds) || !orderedEoiIds.includes(eoiId)) {
    redirect("/allotment/schedule?error=eoi-not-in-published-order");
  }

  const offer = await prisma.$transaction(async (tx) => {
    const existingOffers = await tx.offer.findMany({
      where: { eoiId },
      orderBy: { revision: "desc" },
      select: { id: true, revision: true, workflowStage: true, status: true },
    });
    const active = existingOffers.find((item) =>
      !["EXPIRED", "REJECTED", "WITHDRAWN"].includes(item.status) &&
      item.workflowStage !== "CLOSED_WON"
    );
    if (active) return active;

    const closedWon = existingOffers.find((item) => item.workflowStage === "CLOSED_WON");
    if (closedWon) return closedWon;

    const revision = (existingOffers[0]?.revision ?? 0) + 1;
    const created = await tx.offer.create({
      data: {
        offerNumber: `OFR-${Date.now()}-${randomBytes(3).toString("hex").toUpperCase()}`,
        eoiId: eoi.id,
        enquiryId: eoi.enquiryId,
        customerId: eoi.customerId,
        projectId: eoi.projectId,
        revision,
        status: "DRAFT",
        baseAmount: "0.00",
        discountAmount: "0.00",
        finalAmount: "0.00",
        createdById: staff.id,
        workflowStage: "ENTRY",
      },
      select: { id: true, revision: true, workflowStage: true, status: true },
    });
    await tx.auditLog.create({
      data: {
        projectId: eoi.projectId,
        actorId: staff.id,
        action: "EOI_ALLOTMENT_DESK_OPENED",
        entityType: "Offer",
        entityId: created.id,
        after: { eoiId: eoi.id, eoiNumber: eoi.eoiNumber, revision, participantId: participant.id },
      },
    });
    return created;
  }, { isolationLevel: "Serializable" });

  revalidatePath("/allotment/schedule");
  revalidatePath(`/sales/eois/${eoiId}`);
  redirect(`/allotment/${offer.id}`);
}

export async function lookupAllotmentOffer(formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff) {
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
  if (/^\\d{10}$/.test(normalizedMobile)) mobileCandidates.push(`+91${normalizedMobile}`);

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

  if (!offer) {
    redirect("/allotment?error=not-found");
  }

  const [canManage, hasAccess] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "allotment:manage",
      projectId: offer.projectId,
    }),
    hasProjectAccess(staff, offer.projectId),
  ]);
  if (!canManage || !hasAccess) redirect("/allotment?error=not-found");

  redirect(`/allotment/${offer.id}`);
}

export async function createDirectOfferFromEnquiry(enquiryId: string) {
  const staff = await getCurrentStaff();
  if (!staff) redirect("/dashboard");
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

  const [canManage, hasAccess, canReadTeam, canReadOwn] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "allotment:manage",
      projectId: enquiry.projectId,
    }),
    hasProjectAccess(staff, enquiry.projectId),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "enquiry:read:team",
      projectId: enquiry.projectId,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "enquiry:read:own",
      projectId: enquiry.projectId,
    }),
  ]);
  if (!canManage || !hasAccess ||
      (!canReadTeam && !(canReadOwn && enquiry.assignedStaffId === staff.id))) {
    redirect("/sales/enquiries");
  }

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
