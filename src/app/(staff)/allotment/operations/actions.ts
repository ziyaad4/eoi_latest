"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { hasProjectAccess } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";

const transitions: Record<string, string[]> = {
  SCHEDULED: ["ARRIVED", "NO_SHOW"], ARRIVED: ["WAITING", "IN_PROGRESS", "NO_SHOW"],
  WAITING: ["IN_PROGRESS", "NO_SHOW"], IN_PROGRESS: ["WAITING", "COMPLETED"],
  NO_SHOW: ["ARRIVED"], COMPLETED: [],
};

export async function updateAllotmentParticipantStatus(formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!["ADMIN", "SITE_HEAD", "SALES_MANAGER"].includes(staff.role)) throw new Error("FORBIDDEN");
  const participantId = String(formData.get("participantId") ?? "").trim();
  const nextStatus = String(formData.get("status") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  if (!participantId || participantId.length > 191 ||
      !["ARRIVED", "WAITING", "IN_PROGRESS", "COMPLETED", "NO_SHOW"].includes(nextStatus) || note.length > 500) {
    throw new Error("INVALID_STATUS_UPDATE");
  }
  const participant = await prisma.allotmentParticipant.findUnique({
    where: { id: participantId },
    select: { id: true, schedule: { select: { projectId: true, status: true, allotmentDate: true } } },
  });
  if (!participant || participant.schedule.status !== "SCHEDULED") throw new Error("SCHEDULE_NOT_ACTIVE");
  const projectId = participant.schedule.projectId;
  if (!(await hasEffectivePermission({
    staffId: staff.id,
    permission: "allotment:read",
    projectId,
  }))) throw new Error("FORBIDDEN");
  if (staff.role === "SALES_MANAGER" && !(await hasEffectivePermission({
    staffId: staff.id,
    permission: "allotment:manage",
    projectId,
  }))) throw new Error("FORBIDDEN");
  if (!(await hasProjectAccess(staff, projectId, staff.role === "SALES_MANAGER"))) throw new Error("PROJECT_ACCESS_DENIED");
  if (participant.schedule.allotmentDate.getTime() > Date.now() + 24 * 60 * 60 * 1000) throw new Error("OPERATIONS_NOT_OPEN_YET");
  if (nextStatus === "NO_SHOW" && note.length < 5) throw new Error("NO_SHOW_REASON_REQUIRED");

  await prisma.$transaction(async (tx) => {
    const latest = await tx.auditLog.findFirst({
      where: { entityType: "AllotmentParticipant", entityId: participantId, action: "ALLOTMENT_PARTICIPANT_STATUS_CHANGED" },
      orderBy: { createdAt: "desc" }, select: { after: true },
    });
    const current = latest?.after && typeof latest.after === "object" && !Array.isArray(latest.after) &&
      typeof (latest.after as { status?: unknown }).status === "string" ? (latest.after as { status: string }).status : "SCHEDULED";
    if (!transitions[current]?.includes(nextStatus)) throw new Error("INVALID_STATUS_TRANSITION");
    await tx.auditLog.create({
      data: {
        projectId: participant.schedule.projectId, actorId: staff.id,
        action: "ALLOTMENT_PARTICIPANT_STATUS_CHANGED", entityType: "AllotmentParticipant", entityId: participantId,
        before: { status: current }, after: { status: nextStatus, note: note || null },
      },
    });
  }, { isolationLevel: "Serializable" });
  revalidatePath("/allotment/operations");
  revalidatePath("/allotment/schedule");
}
