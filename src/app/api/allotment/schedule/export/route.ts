import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { requireProjectPermission } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";
import { ALLOTMENT_SHEET_HEADERS, allotmentSheetSignature } from "@/src/lib/allotment-schedule-sheet";
export async function GET(request: Request) {
  const staff = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const projectId = new URL(request.url).searchParams.get("projectId")?.trim() ?? "";
  if (!projectId) return NextResponse.json({ error: "Project is required." }, { status: 400 });
  try { await requireProjectPermission(staff, projectId, "allotment:read"); }
  catch { return NextResponse.json({ error: "Forbidden" }, { status: 403 }); }
  const schedules = await prisma.allotmentSchedule.findMany({
    where: { projectId, status: "SCHEDULED", allotmentDate: { gt: new Date() } },
    select: { id: true, allotmentDate: true, venue: true, timeSlot: true, format: true, participants: { select: {
      id: true, customerId: true, customer: { select: { fullName: true } },
      offer: { select: { id: true, offerNumber: true, eoi: { select: { eoiNumber: true } }, inventoryUnit: { select: { code: true } } } },
      eoi: { select: { id: true, eoiNumber: true } },
    } } }, orderBy: { allotmentDate: "asc" },
  });
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Allotment Desk";
  workbook.subject = "BRD controlled allotment schedule update";
  const sheet = workbook.addWorksheet("Allotment Schedule");
  sheet.addRow([...ALLOTMENT_SHEET_HEADERS]);
  for (const schedule of schedules) for (const participant of schedule.participants) {
    const offer = participant.offer;
    const immutable = [projectId, schedule.id, participant.id, offer?.id ?? participant.eoi?.id ?? "", participant.customerId, offer?.eoi?.eoiNumber ?? participant.eoi?.eoiNumber ?? offer?.offerNumber ?? "", participant.customer.fullName, offer?.inventoryUnit?.code ?? ""];
    const signature = allotmentSheetSignature(immutable);
    sheet.addRow([projectId, schedule.id, participant.id, offer?.id ?? participant.eoi?.id ?? "", participant.customerId, immutable[5], participant.customer.fullName, schedule.allotmentDate, schedule.venue, schedule.timeSlot, schedule.format, immutable[7], signature]);
  }
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.columns = [
    { width: 24, hidden: true }, { width: 28, hidden: true }, { width: 28, hidden: true }, { width: 28, hidden: true },
    { width: 28, hidden: true }, { width: 22, hidden: true }, { width: 28 }, { width: 24 }, { width: 36 }, { width: 24 }, { width: 18 }, { width: 16 }, { width: 70, hidden: true },
  ];
  sheet.getRow(1).font = { bold: true };
  sheet.autoFilter = { from: "G1", to: "L1" };
  const password = process.env.ALLOTMENT_SHEET_PROTECTION_PASSWORD;
  if (!password || password.length < 12) return NextResponse.json({ error: "Schedule sheet protection is not configured." }, { status: 503 });
  for (let row = 2; row <= sheet.rowCount; row++) {
    for (let col = 8; col <= 11; col++) sheet.getRow(row).getCell(col).protection = { locked: false };
    sheet.getRow(row).getCell(8).numFmt = "dd-mmm-yyyy hh:mm";
  }
  await sheet.protect(password, { selectLockedCells: true, selectUnlockedCells: true, autoFilter: true, sort: false, formatCells: false, insertRows: false, deleteRows: false });
  const buffer = await workbook.xlsx.writeBuffer();
  return new Response(buffer, { status: 200, headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="allotment-schedule-${projectId}.xlsx"`,
    "Cache-Control": "no-store",
  } });
}
