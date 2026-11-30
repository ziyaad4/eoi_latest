"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { requireProjectPermission } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";

export async function createAllotmentScheduleAction(formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  const projectId = String(formData.get("projectId") ?? "").trim();
  const venue = String(formData.get("venue") ?? "").trim();
  const format = String(formData.get("format") ?? "");
  const dateValue = String(formData.get("allotmentDate") ?? "");
  const offerIds = formData.getAll("offerId").map((value) => String(value));
  if (!projectId || !venue || venue.length > 191 || !["PHYSICAL", "VIDEO_CALL"].includes(format) || !Array.isArray(offerIds) || offerIds.length === 0 || offerIds.length > 500 || offerIds.some((id) => typeof id !== "string" || id.length > 191)) throw new Error("INVALID_SCHEDULE_DETAILS");
  const date = new Date(dateValue);
  if (!dateValue || Number.isNaN(date.getTime()) || date <= new Date()) throw new Error("SCHEDULE_MUST_BE_FUTURE");
  const timeSlot = String(formData.get("timeSlot") ?? "").trim() || date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
  await requireProjectPermission(staff, projectId, "allotment:manage", { requireManage: true });

  await prisma.$transaction(async (tx) => {
    const uniqueOfferIds = [...new Set(offerIds)];
    const offers = await tx.offer.findMany({
      where: { id: { in: uniqueOfferIds }, projectId, workflowStage: "CLOSED_WON" },
      select: { id: true, customerId: true },
    });
    if (offers.length !== uniqueOfferIds.length) throw new Error("PARTICIPANTS_MUST_BE_CLOSED_WON_IN_PROJECT");
    const settings = await tx.projectSettings.findUnique({ where: { projectId }, select: { allotmentInvitationCadenceHours: true } });
    const cadence = settings?.allotmentInvitationCadenceHours;
    const configuredHours = (key: "days7" | "days3" | "hours24", fallback: number) => {
      if (!cadence || typeof cadence !== "object" || Array.isArray(cadence)) return fallback;
      const value = (cadence as Record<string, unknown>)[key];
      return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 2160 ? value : fallback;
    };
    const stages = [
      { stage: "DAYS_7_BEFORE" as const, offset: configuredHours("days7", 168) * 60 * 60_000 },
      { stage: "DAYS_3_BEFORE" as const, offset: configuredHours("days3", 72) * 60 * 60_000 },
      { stage: "HOURS_24_BEFORE" as const, offset: configuredHours("hours24", 24) * 60 * 60_000 },
    ];
    if (new Set(stages.map((item) => item.offset)).size !== stages.length) throw new Error("REMINDER_CADENCE_MUST_BE_UNIQUE");
    const schedule = await tx.allotmentSchedule.create({
      data: { projectId, allotmentDate: date, venue, timeSlot, format: format as "PHYSICAL" | "VIDEO_CALL", status: "SCHEDULED", createdById: staff.id },
      select: { id: true },
    });
    for (const offer of offers) {
      const participant = await tx.allotmentParticipant.create({
        data: { scheduleId: schedule.id, offerId: offer.id, customerId: offer.customerId },
        select: { id: true },
      });
      for (const item of stages) {
        const scheduledAt = new Date(date.getTime() - item.offset);
        await tx.allotmentInvitation.create({
          data: { participantId: participant.id, stage: item.stage, scheduledAt, status: scheduledAt <= new Date() ? "READY" : "PENDING" },
        });
      }
    }
    await tx.auditLog.create({
      data: { projectId, actorId: staff.id, action: "ALLOTMENT_SCHEDULE_CREATED", entityType: "AllotmentSchedule", entityId: schedule.id, after: { allotmentDate: date.toISOString(), venue, timeSlot, format, participantCount: offers.length } },
    });
  }, { isolationLevel: "Serializable" });
  revalidatePath("/allotment/schedule");
  revalidatePath("/allotment");
}

export async function createEoiAllotmentScheduleAction(formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!staff.roles.includes("SALES_MANAGER") && !staff.roles.includes("ADMIN")) throw new Error("FORBIDDEN");
  const projectId = String(formData.get("projectId") ?? "").trim();
  const venue = String(formData.get("venue") ?? "").trim();
  const format = String(formData.get("format") ?? "");
  const dateValue = String(formData.get("allotmentDate") ?? "");
  if (!projectId || !venue || venue.length > 191 ||
      !["PHYSICAL", "VIDEO_CALL"].includes(format)) throw new Error("INVALID_SCHEDULE_DETAILS");
  const date = new Date(dateValue);
  if (!dateValue || Number.isNaN(date.getTime()) || date <= new Date()) throw new Error("SCHEDULE_MUST_BE_FUTURE");
  const timeSlot = String(formData.get("timeSlot") ?? "").trim() || date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
  await requireProjectPermission(staff, projectId, "allotment:manage", { requireManage: true });

  await prisma.$transaction(async (tx) => {
    const published = await tx.auditLog.findFirst({
      where: { projectId, entityType: "ALLOTMENT_ORDER", entityId: projectId, action: "SITE_HEAD_ALLOTMENT_ORDER_PUBLISHED" },
      orderBy: { createdAt: "desc" }, select: { after: true },
    });
    if (!published?.after || typeof published.after !== "object" || Array.isArray(published.after)) throw new Error("EOI_ORDER_NOT_PUBLISHED");
    const snapshot = published.after as { orderedEoiIds?: string[] };
    const publishedEoiIds = Array.isArray(snapshot.orderedEoiIds) ? snapshot.orderedEoiIds : [];
    const eoiIds = formData.getAll("eoiId").map(String);
    if (!publishedEoiIds.length || publishedEoiIds.length > 500 || !eoiIds.length ||
        new Set(eoiIds).size !== eoiIds.length || eoiIds.some((id) => !publishedEoiIds.includes(id))) {
      throw new Error("SELECT_VALID_PUBLISHED_EOIS");
    }
    const eois = await tx.eOI.findMany({
      where: { id: { in: eoiIds }, projectId, status: "ALLOTMENT_PENDING" },
      select: { id: true, customerId: true },
    });
    if (eois.length !== eoiIds.length) throw new Error("PUBLISHED_EOI_SET_CHANGED");
    const alreadyScheduled = await tx.allotmentParticipant.findMany({
      where: { eoiId: { in: eoiIds }, schedule: { status: { in: ["SCHEDULED", "DRAFT"] } } },
      select: { eoiId: true },
    });
    if (alreadyScheduled.length) throw new Error("EOI_ALREADY_SCHEDULED");
    const settings = await tx.projectSettings.findUnique({ where: { projectId }, select: { allotmentInvitationCadenceHours: true } });
    const cadence = settings?.allotmentInvitationCadenceHours;
    const configuredHours = (key: "days7" | "days3" | "hours24", fallback: number) => {
      if (!cadence || typeof cadence !== "object" || Array.isArray(cadence)) return fallback;
      const value = (cadence as Record<string, unknown>)[key];
      return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 2160 ? value : fallback;
    };
    const stages = [
      { stage: "DAYS_7_BEFORE" as const, offset: configuredHours("days7", 168) },
      { stage: "DAYS_3_BEFORE" as const, offset: configuredHours("days3", 72) },
      { stage: "HOURS_24_BEFORE" as const, offset: configuredHours("hours24", 24) },
    ];
    if (new Set(stages.map((item) => item.offset)).size !== stages.length) throw new Error("REMINDER_CADENCE_MUST_BE_UNIQUE");
    const schedule = await tx.allotmentSchedule.create({
      data: { projectId, allotmentDate: date, venue, timeSlot, format: format as "PHYSICAL" | "VIDEO_CALL", status: "SCHEDULED", createdById: staff.id },
      select: { id: true },
    });
    for (const eoi of eois) {
      const participant = await tx.allotmentParticipant.create({
        data: { scheduleId: schedule.id, eoiId: eoi.id, customerId: eoi.customerId }, select: { id: true },
      });
      for (const item of stages) {
        const scheduledAt = new Date(date.getTime() - item.offset * 60 * 60_000);
        await tx.allotmentInvitation.create({
          data: { participantId: participant.id, stage: item.stage, scheduledAt, status: scheduledAt <= new Date() ? "READY" : "PENDING" },
        });
      }
    }
    await tx.auditLog.create({
      data: { projectId, actorId: staff.id, action: "EOI_ALLOTMENT_SCHEDULE_CREATED", entityType: "AllotmentSchedule", entityId: schedule.id,
        after: { allotmentDate: date.toISOString(), venue, timeSlot, format, participantCount: eois.length, source: "PUBLISHED_EOI_ORDER" } },
    });
  }, { isolationLevel: "Serializable" });
  revalidatePath("/allotment/schedule");
  revalidatePath("/allotment/eoi-selection");
}
