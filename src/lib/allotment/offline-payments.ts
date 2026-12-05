import { randomUUID } from "node:crypto";
import type { StaffRole } from "@/src/generated/prisma/client";
import { prisma } from "@/src/lib/prisma";
import { enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { requireProjectPermission } from "@/src/lib/allotment/policy";
import { assertDeskLock } from "@/src/lib/allotment/desk-lock";

type Actor = { id: string; role: StaffRole; roles: StaffRole[] };

function toPaise(value: string) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) throw new Error("INVALID_AMOUNT");
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
}

function fromDecimal(value: { toString(): string }) {
  return toPaise(value.toString());
}

export async function recordOfflineOfferPayment(input: {
  staff: Actor;
  offerId: string;
  amount: string;
  method: "CHEQUE" | "BANK_TRANSFER" | "DEMAND_DRAFT" | "CASH" | "UPI" | "OTHER";
  purpose: "BOOKING" | "BALANCE";
  instrumentNumber?: string;
  instrumentDate?: string;
  bankName?: string;
  branch?: string;
  remarks?: string;
}) {
  if (!input.staff.roles.includes("SALES_MANAGER") && !input.staff.roles.includes("ADMIN")) throw new Error("FORBIDDEN");
  const offer = await prisma.offer.findUnique({
    where: { id: input.offerId },
    select: {
      id: true,
      offerNumber: true,
      projectId: true,
      workflowStage: true,
      customer: { select: { fullName: true } },
      inventoryUnitId: true,
      eoi: { select: { payment: { select: { status: true, amountPaid: true } } } },
      costSheets: {
        where: { status: "APPROVED" },
        orderBy: { revision: "desc" },
        take: 1,
        select: { id: true, totalAmountPaise: true, bookingAmountPaise: true, dueNowPaise: true },
      },
    },
  });
  if (!offer || !offer.costSheets[0]) throw new Error("COST_SHEET_REQUIRED");
  await requireProjectPermission(input.staff, offer.projectId, "payment:record", { requireManage: true });
  await assertDeskLock(offer.id, input.staff.id);
  if (offer.workflowStage === "CLOSED_WON") throw new Error("OFFER_CLOSED");

  const amountPaise = toPaise(input.amount);
  if (amountPaise <= 0n) throw new Error("INVALID_AMOUNT");
  if (["CHEQUE", "DEMAND_DRAFT"].includes(input.method) && !input.instrumentNumber?.trim()) {
    throw new Error("INSTRUMENT_NUMBER_REQUIRED");
  }
  if (["CHEQUE", "DEMAND_DRAFT"].includes(input.method) && !input.instrumentDate) {
    throw new Error("INSTRUMENT_DATE_REQUIRED");
  }
  const instrumentDate = input.instrumentDate ? new Date(input.instrumentDate) : null;
  if (instrumentDate && Number.isNaN(instrumentDate.getTime())) throw new Error("INVALID_INSTRUMENT_DATE");

  const costSheet = offer.costSheets[0];
  const eoiPrepayment = offer.eoi?.payment?.status === "PAID" ? fromDecimal(offer.eoi.payment.amountPaid) : 0n;
  return prisma.$transaction(async (tx) => {
    // Keep the outstanding-balance check and payment insert in one serializable
    // transaction so two concurrent submissions cannot both spend the same due.
    const payments = await tx.offerPayment.aggregate({
      where: { offerId: offer.id, status: { in: ["ACKNOWLEDGED", "REALISED", "PENDING"] } },
      _sum: { amountPaise: true },
    });
    const committed = payments._sum.amountPaise ?? 0n;
    const remaining = costSheet.totalAmountPaise > eoiPrepayment + committed
      ? costSheet.totalAmountPaise - eoiPrepayment - committed
      : 0n;
    const bookingRemaining = costSheet.bookingAmountPaise > eoiPrepayment + committed
      ? costSheet.bookingAmountPaise - eoiPrepayment - committed
      : 0n;
    const allowed = input.purpose === "BOOKING" ? bookingRemaining : remaining;
    if (input.purpose === "BOOKING" && amountPaise !== bookingRemaining) {
      throw new Error("INVALID_AMOUNT");
    }
    if (amountPaise > allowed) throw new Error("PAYMENT_EXCEEDS_DUE");

    const payment = await tx.offerPayment.create({
      data: {
        offerId: offer.id,
        costSheetId: costSheet.id,
        paymentPurpose: input.purpose,
        amountPaise,
        method: input.method,
        status: "ACKNOWLEDGED",
        idempotencyKey: randomUUID(),
        enteredById: input.staff.id,
        instrumentNumber: input.instrumentNumber?.trim().slice(0, 100) || null,
        instrumentDate,
        instrumentBank: [input.bankName?.trim(), input.branch?.trim()].filter(Boolean).join(" / ").slice(0, 191) || null,
        metadata: input.remarks?.trim() ? { remarks: input.remarks.trim().slice(0, 1000) } : undefined,
        acknowledgedAt: new Date(),
      },
      select: { id: true, amountPaise: true, method: true, status: true },
    });

    await tx.auditLog.create({
      data: {
        projectId: offer.projectId,
        actorId: input.staff.id,
        action: "OFFER_OFFLINE_PAYMENT_RECORDED",
        entityType: "OfferPayment",
        entityId: payment.id,
        after: {
          offerId: offer.id,
          offerNumber: offer.offerNumber,
          amountPaise: amountPaise.toString(),
          method: input.method,
          purpose: input.purpose,
          status: "ACKNOWLEDGED",
        },
      },
    });
    await enqueueSalesforceSync(tx, "PRE_PAYMENT", payment.id);
    return payment;
  }, { isolationLevel: "Serializable" });
}
