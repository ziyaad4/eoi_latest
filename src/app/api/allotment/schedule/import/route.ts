import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { requireProjectPermission } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";
import { enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { processSalesforceSyncBatch } from "@/src/lib/integrations/salesforce/sync-processor";
import { ALLOTMENT_SHEET_HEADERS, verifyAllotmentSheetSignature } from "@/src/lib/allotment-schedule-sheet";
function cellText(value: ExcelJS.CellValue): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object" && value !== null && "text" in value) return String(value.text);
  return value == null ? "" : String(value);
}
function dateValue(value: ExcelJS.CellValue): Date {
  if (value instanceof Date) return value;
  if (typeof value === "number") return new Date(Math.round((value - 25569) * 86400 * 1000));
  const parsed = new Date(String(value ?? ""));
  if (Number.isNaN(parsed.getTime())) throw new Error("INVALID_ALLOTMENT_DATE");
  return parsed;
}
export async function POST(request: Request) {
  const staff = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const form = await request.formData();
  const file = form.get("file");
  const projectId = String(form.get("projectId") ?? "").trim();
  if (!(file instanceof File) || !projectId || file.size < 1 || file.size > 5 * 1024 * 1024 || !file.name.toLowerCase().endsWith(".xlsx")) return NextResponse.json({ error: "Upload a valid XLSX file up to 5 MB." }, { status: 400 });
  try { await requireProjectPermission(staff, projectId, "allotment:manage", { requireManage: true }); }
  catch { return NextResponse.json({ error: "Forbidden" }, { status: 403 }); }
  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await file.arrayBuffer());
    const sheet = workbook.getWorksheet("Allotment Schedule");
    if (!sheet || sheet.rowCount < 2 || sheet.rowCount > 2001) throw new Error("INVALID_SCHEDULE_WORKBOOK");
    const header = sheet.getRow(1).values as unknown[];
    if (ALLOTMENT_SHEET_HEADERS.some((name, index) => String(header[index + 1] ?? "") !== name) || header.length !== ALLOTMENT_SHEET_HEADERS.length + 1) throw new Error("SCHEDULE_TEMPLATE_MISMATCH");
    const rows: Array<{ scheduleId: string; participantId: string; allotmentDate: Date; venue: string; timeSlot: string; format: "PHYSICAL" | "VIDEO_CALL" }> = [];
    const scheduleGroups = new Map<string, Set<string>>();
    for (let rowNo = 2; rowNo <= sheet.rowCount; rowNo++) {
      const row = sheet.getRow(rowNo);
      if (row.cellCount < 13) throw new Error("INCOMPLETE_SCHEDULE_ROW");
      for (let col = 1; col <= 13; col++) if (row.getCell(col).type === ExcelJS.ValueType.Formula || row.getCell(col).type === ExcelJS.ValueType.Hyperlink) throw new Error("FORMULAS_AND_LINKS_NOT_ALLOWED");
      const values = Array.from({ length: 13 }, (_, index) => cellText(row.getCell(index + 1).value as ExcelJS.CellValue));
      const [rowProjectId, scheduleId, participantId, offerId, customerId, eoiNumber, customerName, , , , , unitCode, signature] = values;
      if (rowProjectId !== projectId || !scheduleId || !participantId || !customerId || !verifyAllotmentSheetSignature([rowProjectId, scheduleId, participantId, offerId, customerId, eoiNumber, customerName, unitCode], signature)) throw new Error("IMMUTABLE_SCHEDULE_DATA_CHANGED");
      const allotmentDate = dateValue(row.getCell(8).value as ExcelJS.CellValue);
      const venue = values[8].trim(); const timeSlot = values[9].trim(); const format = values[10];
      if (allotmentDate <= new Date() || !venue || venue.length > 191 || !timeSlot || timeSlot.length > 100 || !["PHYSICAL", "VIDEO_CALL"].includes(format)) throw new Error("INVALID_SCHEDULE_EDITABLE_FIELDS");
      const participants = scheduleGroups.get(scheduleId) ?? new Set<string>();
      if (participants.has(participantId)) throw new Error("DUPLICATE_SCHEDULE_PARTICIPANT");
      participants.add(participantId);
      scheduleGroups.set(scheduleId, participants);
      rows.push({ scheduleId, participantId, allotmentDate, venue, timeSlot, format: format as "PHYSICAL" | "VIDEO_CALL" });
    }
    await prisma.$transaction(async (tx) => {
      for (const [scheduleId, participantIds] of scheduleGroups) {
        const existing = await tx.allotmentSchedule.findFirst({
          where: { id: scheduleId, projectId, status: "SCHEDULED" },
          select: { id: true, participants: { select: { id: true } } },
        });
        if (!existing || existing.participants.length !== participantIds.size || existing.participants.some((participant) => !participantIds.has(participant.id))) throw new Error("SCHEDULE_PARTICIPANTS_MISMATCH");
        const groupRows = rows.filter((row) => row.scheduleId === scheduleId);
        const first = groupRows[0];
        if (groupRows.some((row) => row.allotmentDate.getTime() !== first.allotmentDate.getTime() || row.venue !== first.venue || row.timeSlot !== first.timeSlot || row.format !== first.format)) throw new Error("SCHEDULE_FIELDS_MUST_MATCH_FOR_ALL_ROWS");
        await tx.allotmentSchedule.update({ where: { id: scheduleId }, data: { allotmentDate: first.allotmentDate, venue: first.venue, timeSlot: first.timeSlot, format: first.format } });
        const cadenceSettings = await tx.projectSettings.findUnique({ where: { projectId }, select: { allotmentInvitationCadenceHours: true } });
        const cadence = cadenceSettings?.allotmentInvitationCadenceHours;
        const hours = (key: "days7" | "days3" | "hours24", fallback: number) => cadence && typeof cadence === "object" && !Array.isArray(cadence) && typeof (cadence as Record<string, unknown>)[key] === "number" ? (cadence as Record<string, number>)[key] : fallback;
        for (const participantId of participantIds) for (const item of [
          { stage: "DAYS_7_BEFORE" as const, offset: hours("days7", 168) },
          { stage: "DAYS_3_BEFORE" as const, offset: hours("days3", 72) },
          { stage: "HOURS_24_BEFORE" as const, offset: hours("hours24", 24) },
        ]) {
          const scheduledAt = new Date(first.allotmentDate.getTime() - item.offset * 60 * 60_000);
          const prior = await tx.allotmentInvitation.findUnique({ where: { participantId_stage: { participantId, stage: item.stage } }, select: { status: true } });
          if (prior?.status === "SENT" || prior?.status === "SENDING") continue;
          await tx.allotmentInvitation.upsert({ where: { participantId_stage: { participantId, stage: item.stage } }, create: { participantId, stage: item.stage, scheduledAt, status: scheduledAt <= new Date() ? "READY" : "PENDING" }, update: { scheduledAt, status: scheduledAt <= new Date() ? "READY" : "PENDING", sentAt: null, lastError: null } });
        }
        const participantsWithOffers = await tx.allotmentParticipant.findMany({ where: { id: { in: Array.from(participantIds) } }, select: { offerId: true, eoiId: true } });
        for (const p of participantsWithOffers) {
          if (p.offerId) await enqueueSalesforceSync(tx, "OFFER", p.offerId);
          if (p.eoiId) await enqueueSalesforceSync(tx, "EOI", p.eoiId);
        }
        await tx.auditLog.create({ data: { projectId, actorId: staff.id, action: "ALLOTMENT_SCHEDULE_IMPORTED", entityType: "AllotmentSchedule", entityId: scheduleId, after: { allotmentDate: first.allotmentDate.toISOString(), venue: first.venue, timeSlot: first.timeSlot, format: first.format, participantCount: participantIds.size } } });
      }
    }, { isolationLevel: "Serializable" });
    void processSalesforceSyncBatch(15).catch(() => {});
    return NextResponse.json({ success: true, updatedSchedules: scheduleGroups.size, updatedParticipants: rows.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "SCHEDULE_IMPORT_FAILED";
    const safeErrors = ["INVALID_SCHEDULE_WORKBOOK", "SCHEDULE_TEMPLATE_MISMATCH", "INCOMPLETE_SCHEDULE_ROW", "FORMULAS_AND_LINKS_NOT_ALLOWED", "IMMUTABLE_SCHEDULE_DATA_CHANGED", "INVALID_ALLOTMENT_DATE", "INVALID_SCHEDULE_EDITABLE_FIELDS", "SCHEDULE_PARTICIPANTS_MISMATCH", "SCHEDULE_FIELDS_MUST_MATCH_FOR_ALL_ROWS", "DUPLICATE_SCHEDULE_PARTICIPANT"];
    return NextResponse.json({ error: safeErrors.includes(message) ? message : "SCHEDULE_IMPORT_FAILED" }, { status: 400 });
  }
}
