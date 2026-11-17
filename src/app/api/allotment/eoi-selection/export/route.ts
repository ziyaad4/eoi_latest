import ExcelJS from "exceljs";
import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { requireProjectPermission } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";

export async function GET(request: Request) {
  const staff = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const projectId = new URL(request.url).searchParams.get("projectId")?.trim() ?? "";
  if (!projectId) return NextResponse.json({ error: "Project is required." }, { status: 400 });
  try { await requireProjectPermission(staff, projectId, "allotment:read"); }
  catch { return NextResponse.json({ error: "Forbidden" }, { status: 403 }); }

  const published = await prisma.auditLog.findFirst({
    where: { projectId, entityType: "ALLOTMENT_ORDER", entityId: projectId, action: "SITE_HEAD_ALLOTMENT_ORDER_PUBLISHED" },
    orderBy: { createdAt: "desc" }, select: { after: true },
  });
  if (!published?.after || typeof published.after !== "object" || Array.isArray(published.after)) {
    return NextResponse.json({ error: "Publish the EOI order before exporting it." }, { status: 409 });
  }
  const snapshot = published.after as { orderedEoiIds?: string[] };
  const orderedIds = Array.isArray(snapshot.orderedEoiIds) ? snapshot.orderedEoiIds : [];
  if (!orderedIds.length || orderedIds.length > 500) return NextResponse.json({ error: "Published order is empty or exceeds the export limit." }, { status: 409 });

  const eois = await prisma.eOI.findMany({
    where: { id: { in: orderedIds }, projectId },
    select: {
      id: true, eoiNumber: true, createdAt: true, amount: true,
      customer: { select: { fullName: true, mobileNumber: true, email: true } },
      payment: { select: { status: true, paidAt: true } },
      kycCase: { select: { status: true, verifications: { select: { type: true, status: true } } } },
    },
  });
  if (eois.length !== orderedIds.length) return NextResponse.json({ error: "Published EOI set no longer matches project records." }, { status: 409 });
  const byId = new Map(eois.map((eoi) => [eoi.id, eoi]));
  const deferredLogs = await prisma.auditLog.findMany({
    where: { projectId, entityType: "EOI", action: "FINANCE_EOI_PAYMENT_DEFERRED", entityId: { in: orderedIds } },
    select: { entityId: true, after: true }, orderBy: { createdAt: "desc" },
  });
  const deferred = new Map(deferredLogs.map((log) => [log.entityId, log.after as { reason?: string } | null]));
  const manualLogs = await prisma.auditLog.findMany({
    where: { projectId, entityType: "EOI", action: "SITE_HEAD_MANUAL_KYC_CONFIRMED", entityId: { in: orderedIds } },
    select: { entityId: true },
  });
  const manualReviewed = new Set(manualLogs.map((log) => log.entityId));

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Allotment Desk";
  workbook.subject = "Published EOI allotment selection";
  const sheet = workbook.addWorksheet("EOI Allotment");
  sheet.addRow(["Rank", "EOI Number", "Customer Name", "Mobile", "Email", "EOI Date", "EOI Amount", "Payment Status", "Payment Realised At", "KYC Status", "PAN", "Aadhaar", "Manual KYC Review", "Finance Deferred", "Deferral Reason"]);
  orderedIds.forEach((id, index) => {
    const eoi = byId.get(id)!;
    const verifications = eoi.kycCase?.verifications ?? [];
    const verification = (type: string) => verifications.find((item) => item.type === type)?.status ?? "NOT STARTED";
    sheet.addRow([
      index + 1, eoi.eoiNumber, eoi.customer.fullName, eoi.customer.mobileNumber, eoi.customer.email ?? "",
      eoi.createdAt, Number(eoi.amount), eoi.payment?.status ?? "NOT RECORDED",
      eoi.payment?.paidAt ?? "", eoi.kycCase?.status ?? "NOT STARTED",
      verification("PAN"), verification("AADHAAR"), manualReviewed.has(id) ? "CONFIRMED" : "NOT REQUIRED / PENDING",
      deferred.has(id) ? "YES" : "NO", deferred.get(id)?.reason ?? "",
    ]);
  });
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = { from: "A1", to: "O1" };
  sheet.getRow(1).font = { bold: true };
  sheet.columns = [
    { width: 9 }, { width: 20 }, { width: 28 }, { width: 18 }, { width: 30 },
    { width: 20 }, { width: 16 }, { width: 18 }, { width: 24 }, { width: 16 },
    { width: 16 }, { width: 16 }, { width: 24 }, { width: 18 }, { width: 48 },
  ];
  for (let row = 2; row <= sheet.rowCount; row++) sheet.getRow(row).getCell(6).numFmt = "dd-mmm-yyyy hh:mm";
  const buffer = await workbook.xlsx.writeBuffer();
  return new Response(buffer, { status: 200, headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="eoi-allotment-${projectId}.xlsx"`,
    "Cache-Control": "no-store",
  } });
}
