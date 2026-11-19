import { NextResponse } from "next/server";
import { connection } from "next/server";
import { EOIStatus, PaymentStatus } from "../../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { can } from "../../../../../lib/permissions";
import { prisma } from "../../../../../lib/prisma";

function csvCell(value: string | number | null | undefined) {
  const text = value == null ? "" : String(value);
  return '"' + text.replaceAll('"', '""') + '"';
}

export async function GET() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(staff.roles, "payment:realise")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const payments = await prisma.payment.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true, amountDue: true, amountPaid: true, status: true,
      instrumentType: true, instrumentNumber: true, instrumentBank: true,
      instrumentDate: true, createdAt: true, paidAt: true,
      gatewayOrderId: true, gatewayPaymentId: true,
      eoi: { select: {
        eoiNumber: true, status: true,
        customer: { select: { fullName: true, mobileNumber: true } },
        project: { select: { code: true, name: true } },
      } },
    },
  });

  const realizedStatuses: EOIStatus[] = [EOIStatus.PAYMENT_REALIZED, EOIStatus.KYC_PENDING, EOIStatus.ALLOTMENT_PENDING, EOIStatus.ALLOTTED];

  const headers = [
    "Payment ID", "EOI Number", "Customer", "Mobile", "Project Code",
    "Project Name", "Payment Method", "Instrument Number", "Bank",
    "Instrument Date", "Amount Due", "Amount Paid", "Payment Status",
    "EOI Status", "Finance Queue", "Gateway Order ID", "Gateway Payment ID",
    "Recorded At", "Paid At",
  ];
  const rows = payments.map((payment) => {
    const isRealized = realizedStatuses.includes(payment.eoi.status);
    const review = !isRealized &&
      ((payment.status === PaymentStatus.PENDING && payment.instrumentType !== null) ||
       (payment.status === PaymentStatus.PAID && payment.instrumentType === null));
    return [
      payment.id, payment.eoi.eoiNumber, payment.eoi.customer.fullName,
      payment.eoi.customer.mobileNumber, payment.eoi.project.code,
      payment.eoi.project.name, payment.instrumentType ?? "Online",
      payment.instrumentNumber, payment.instrumentBank,
      payment.instrumentDate?.toISOString().slice(0, 10),
      payment.amountDue.toString(), payment.amountPaid.toString(),
      payment.status, payment.eoi.status, review ? "AWAITING_REVIEW" : isRealized ? "REALIZED" : "HISTORY_OR_EXCEPTION",
      payment.gatewayOrderId, payment.gatewayPaymentId,
      payment.createdAt.toISOString(), payment.paidAt?.toISOString(),
    ];
  });
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");

  return new NextResponse("\uFEFF" + csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="arvind-smartspaces-payment-register.csv"',
      "Cache-Control": "no-store",
    },
  });
}

