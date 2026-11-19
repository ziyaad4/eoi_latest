"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { can } from "@/src/lib/permissions";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { hasProjectAccess } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";

const ORDER_DRAFT = "SITE_HEAD_ALLOTMENT_ORDER_DRAFT_SAVED";
const ORDER_PUBLISHED = "SITE_HEAD_ALLOTMENT_ORDER_PUBLISHED";

async function requireSiteHeadProject(projectId: string) {
  const staff = await getCurrentStaff();
  if (!staff || !staff.roles.includes("SITE_HEAD")) {
    throw new Error("FORBIDDEN");
  }
  const [hasReadPermission, hasAccess] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "allotment:read",
      projectId,
    }),
    hasProjectAccess(staff, projectId),
  ]);
  if (!hasReadPermission) throw new Error("FORBIDDEN");
  if (!hasAccess) throw new Error("PROJECT_ACCESS_REQUIRED");
  return staff;
}

async function getEligibleEois(projectId: string, includeDeferred: boolean) {
  const now = new Date();
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true, status: true,
      allotmentSettings: { select: { phase: true, allotmentStartAt: true, allotmentEndAt: true } },
    },
  });
  if (!project || project.status !== "ACTIVE") throw new Error("PROJECT_NOT_ACTIVE");
  const settings = project.allotmentSettings;
  if (!settings || settings.phase !== "EOI" ||
      (settings.allotmentStartAt && settings.allotmentStartAt > now) ||
      (settings.allotmentEndAt && settings.allotmentEndAt < now)) {
    throw new Error("PROJECT_OUTSIDE_ALLOTMENT_WINDOW");
  }

  const eois = await prisma.eOI.findMany({
    where: { projectId, status: "ALLOTMENT_PENDING", payment: { is: { status: includeDeferred ? { in: ["PAID", "FAILED"] } : "PAID" } } },
    select: {
      id: true, createdAt: true,
      payment: { select: { status: true, paidAt: true } },
      kycCase: { select: { status: true, verifications: { select: { type: true, status: true, provider: true } } } },
    },
  });
  const deferredLogs = includeDeferred ? await prisma.auditLog.findMany({
    where: { projectId, entityType: "EOI", action: "FINANCE_EOI_PAYMENT_DEFERRED" },
    select: { entityId: true },
  }) : [];
  const deferredIds = new Set(deferredLogs.map((x) => x.entityId));
  const manualReviews = await prisma.auditLog.findMany({
    where: { projectId, entityType: "EOI", action: "SITE_HEAD_MANUAL_KYC_CONFIRMED" },
    select: { entityId: true },
  });
  const reviewed = new Set(manualReviews.map((x) => x.entityId));
  return eois.filter((eoi) => {
    const pan = eoi.kycCase?.verifications.some((v) => v.type === "PAN" && v.status === "VERIFIED") ?? false;
    const aadhaar = eoi.kycCase?.verifications.some((v) => v.type === "AADHAAR" && v.status === "VERIFIED") ?? false;
    const manual = eoi.kycCase?.verifications.some((v) => v.provider.toLowerCase().includes("manual")) ?? false;
    const paymentEligible = eoi.payment?.status === "PAID" || (includeDeferred && eoi.payment?.status === "FAILED" && deferredIds.has(eoi.id));
    return paymentEligible && eoi.kycCase?.status === "COMPLETED" && pan && aadhaar &&
      (!manual || reviewed.has(eoi.id));
  }).sort((a, b) => {
    const ap = a.payment?.paidAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const bp = b.payment?.paidAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
    return ap - bp || a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);
  });
}

async function assertNotPublished(projectId: string) {
  const latest = await prisma.auditLog.findFirst({
    where: { projectId, entityType: "ALLOTMENT_ORDER", entityId: projectId, action: ORDER_PUBLISHED },
    orderBy: { createdAt: "desc" }, select: { id: true },
  });
  if (latest) throw new Error("ORDER_ALREADY_PUBLISHED");
}

export async function saveAllotmentOrderDraft(form: FormData) {
  const projectId = String(form.get("projectId") ?? "").trim();
  const mode = String(form.get("mode") ?? "FIFO");
  const includeDeferred = form.get("includeDeferred") === "on";
  if (!projectId || !["FIFO", "MANUAL", "RANDOM"].includes(mode)) throw new Error("INVALID_ORDER_REQUEST");
  const staff = await requireSiteHeadProject(projectId);
  await assertNotPublished(projectId);
  const eligible = await getEligibleEois(projectId, includeDeferred);
  if (!eligible.length) throw new Error("NO_ELIGIBLE_EOIS");

  let orderedIds: string[];
  let seed: string | null = null;
  let reason: string | null = null;
  if (mode === "FIFO") {
    orderedIds = eligible.map((e) => e.id);
  } else if (mode === "RANDOM") {
    seed = randomUUID();
    orderedIds = [...eligible].sort((a, b) => {
      const ah = createHash("sha256").update(seed + ":" + a.id).digest("hex");
      const bh = createHash("sha256").update(seed + ":" + b.id).digest("hex");
      return ah.localeCompare(bh) || a.id.localeCompare(b.id);
    }).map((e) => e.id);
  } else {
    reason = String(form.get("reason") ?? "").trim();
    if (reason.length < 5) throw new Error("MANUAL_ORDER_REASON_REQUIRED");
    const submittedIds = form.getAll("eoiId").map(String);
    if (submittedIds.length !== eligible.length ||
        new Set(submittedIds).size !== eligible.length ||
        submittedIds.some((id) => !eligible.some((e) => e.id === id))) {
      throw new Error("ELIGIBLE_EOI_SET_CHANGED");
    }
    const positions = submittedIds.map((id) => ({
      id,
      position: Number(form.get("position_" + id)),
    }));
    if (positions.some((p) => !Number.isInteger(p.position) || p.position < 1) ||
        new Set(positions.map((p) => p.position)).size !== positions.length) {
      throw new Error("INVALID_MANUAL_ORDER_POSITIONS");
    }
    orderedIds = positions.sort((a, b) => a.position - b.position).map((p) => p.id);
  }

  await prisma.auditLog.create({
    data: {
      projectId, actorId: staff.id, action: ORDER_DRAFT,
      entityType: "ALLOTMENT_ORDER", entityId: projectId,
      after: {
        version: 1, mode, orderedEoiIds: orderedIds, seed, reason, includeDeferred,
        eligibleCount: orderedIds.length, savedAt: new Date().toISOString(),
      },
    },
  });
  revalidatePath("/allotment/eoi-selection");
}

export async function publishAllotmentOrder(form: FormData) {
  const projectId = String(form.get("projectId") ?? "").trim();
  if (!projectId) throw new Error("PROJECT_REQUIRED");
  const staff = await requireSiteHeadProject(projectId);
  await assertNotPublished(projectId);
  const draft = await prisma.auditLog.findFirst({
    where: { projectId, entityType: "ALLOTMENT_ORDER", entityId: projectId, action: ORDER_DRAFT },
    orderBy: { createdAt: "desc" },
    select: { id: true, after: true },
  });
  if (!draft?.after || typeof draft.after !== "object" || Array.isArray(draft.after)) {
    throw new Error("NO_ORDER_DRAFT");
  }
  const snapshot = draft.after as { version?: number; mode?: string; orderedEoiIds?: string[]; seed?: string | null; reason?: string | null; includeDeferred?: boolean };
  const currentEligible = await getEligibleEois(projectId, snapshot.includeDeferred === true);
  const currentIds = currentEligible.map((e) => e.id);
  const orderIds = Array.isArray(snapshot.orderedEoiIds) ? snapshot.orderedEoiIds : [];
  if (orderIds.length !== currentIds.length ||
      new Set(orderIds).size !== orderIds.length ||
      currentIds.some((id) => !orderIds.includes(id))) {
    throw new Error("ELIGIBLE_EOI_SET_CHANGED_SAVE_DRAFT_AGAIN");
  }
  await prisma.auditLog.create({
    data: {
      projectId, actorId: staff.id, action: ORDER_PUBLISHED,
      entityType: "ALLOTMENT_ORDER", entityId: projectId,
      before: { draftAuditLogId: draft.id },
      after: {
        version: 1, mode: snapshot.mode, orderedEoiIds: orderIds,
        seed: snapshot.seed ?? null, reason: snapshot.reason ?? null, includeDeferred: snapshot.includeDeferred === true,
        publishedBy: staff.id, publishedAt: new Date().toISOString(),
        eligibleCount: orderIds.length,
      },
    },
  });
  revalidatePath("/allotment/eoi-selection");
}

export async function confirmManualKycReview(form: FormData) {
  const staff = await getCurrentStaff();
  if (!staff || !staff.roles.some((role) => ["SITE_HEAD", "RSH", "ADMIN"].includes(role)) || !can(staff.roles, "kyc:manual:review")) {
    throw new Error("FORBIDDEN");
  }

  const eoiId = String(form.get("eoiId") ?? "").trim();
  const note = String(form.get("note") ?? "").trim().slice(0, 1000);
  if (!eoiId || note.length < 5) throw new Error("REVIEW_NOTE_REQUIRED");

  const eoi = await prisma.eOI.findUnique({
    where: { id: eoiId },
    select: {
      id: true, projectId: true, status: true,
      payment: { select: { status: true } },
      kycCase: { select: { id: true, status: true, verifications: { select: { type: true, status: true, provider: true } } } },
    },
  });
  if (!eoi) throw new Error("EOI_NOT_FOUND");

  if (staff.role !== "ADMIN" && !(await hasProjectAccess(staff, eoi.projectId))) {
    throw new Error("PROJECT_ACCESS_REQUIRED");
  }

  const manualVerifications = eoi.kycCase?.verifications.filter((item) => item.provider.toLowerCase().includes("manual")) ?? [];
  if (!manualVerifications.length) throw new Error("NO_MANUAL_KYC_TO_REVIEW");
  if (manualVerifications.some((item) => item.status !== "VERIFIED")) throw new Error("MANUAL_KYC_NOT_VERIFIED");
  let paymentEligible = eoi.payment?.status === "PAID";
  if (!paymentEligible && eoi.payment?.status === "FAILED") {
    const deferred = await prisma.auditLog.findFirst({
      where: { projectId: eoi.projectId, entityType: "EOI", entityId: eoi.id, action: "FINANCE_EOI_PAYMENT_DEFERRED" },
      select: { id: true },
    });
    paymentEligible = Boolean(deferred);
  }
  if (eoi.status !== "ALLOTMENT_PENDING" || !paymentEligible || eoi.kycCase?.status !== "COMPLETED") {
    throw new Error("EOI_NOT_READY_FOR_ALLOTMENT");
  }

  const existing = await prisma.auditLog.findFirst({
    where: { projectId: eoi.projectId, entityType: "EOI", entityId: eoi.id, action: "SITE_HEAD_MANUAL_KYC_CONFIRMED" },
    orderBy: { createdAt: "desc" }, select: { id: true },
  });
  if (existing) throw new Error("MANUAL_KYC_ALREADY_CONFIRMED");

  await prisma.auditLog.create({
    data: {
      projectId: eoi.projectId, actorId: staff.id,
      action: "SITE_HEAD_MANUAL_KYC_CONFIRMED", entityType: "EOI", entityId: eoi.id,
      after: { note, confirmedBy: staff.id, confirmedAt: new Date().toISOString() },
    },
  });
  revalidatePath("/allotment/eoi-selection");
}
