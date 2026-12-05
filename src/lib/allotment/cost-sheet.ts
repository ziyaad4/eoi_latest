import type { StaffRole } from "@/src/generated/prisma/client";
import { prisma } from "@/src/lib/prisma";
import { enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { requireProjectPermission } from "@/src/lib/allotment/policy";
import { assertDeskLock } from "@/src/lib/allotment/desk-lock";
import { calculateCostSheet, classifyBookingAmount, isPromoValid } from "@/src/lib/allotment/rules";

type Actor = { id: string; role: StaffRole };

function decimalToPaise(value: { toString(): string } | string | number) {
  const raw = String(value);
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw);
  if (!match) throw new RangeError("Invalid rupee amount");
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
}

function paiseToDecimal(value: bigint) {
  const whole = value / 100n;
  const fraction = String(value % 100n).padStart(2, "0");
  return `${whole}.${fraction}`;
}

function percentAmount(amount: bigint, bps: number) {
  if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) throw new RangeError("Invalid project charge percentage");
  return (amount * BigInt(bps) + 9_999n) / 10_000n;
}

export async function createOfferCostSheet(input: {
  staff: Actor;
  offerId: string;
  discountIds: string[];
  promoCode?: string;
  paymentPlanId?: string;
  bookingPercentBasisPoints?: number;
}) {
  const offer = await prisma.offer.findUnique({
    where: { id: input.offerId },
    select: {
      id: true,
      offerNumber: true,
      projectId: true,
      eoiId: true,
      inventoryUnitId: true,
      workflowStage: true,
      customer: { select: { email: true, fullName: true } },
      inventoryUnit: { select: { code: true, price: true, type: true, areaSqFt: true } },
    },
  });
  if (!offer || !offer.inventoryUnitId || !offer.inventoryUnit) throw new Error("UNIT_REQUIRED");
  const inventoryUnit = offer.inventoryUnit;
  const unitPrice = inventoryUnit.price;
  if (!unitPrice) throw new Error("UNIT_PRICE_REQUIRED");
  if (offer.workflowStage === "CLOSED_WON") throw new Error("OFFER_CLOSED");

  await requireProjectPermission(input.staff, offer.projectId, "cost-sheet:manage", { requireManage: true });
  await assertDeskLock(offer.id, input.staff.id);

  const now = new Date();
  const bookingBps = input.bookingPercentBasisPoints ?? 1_000;
  if (!Number.isInteger(bookingBps) || bookingBps < 1 || bookingBps > 10_000) {
    throw new Error("INVALID_BOOKING_PERCENT");
  }

  return prisma.$transaction(async (tx) => {
    const existingPayments = await tx.offerPayment.count({
      where: { offerId: offer.id, status: { in: ["PENDING", "ACKNOWLEDGED", "REALISED"] } },
    });
    if (existingPayments > 0) throw new Error("PAYMENT_ALREADY_STARTED");

    const [settings, charges, discounts, promo, paymentPlan, eoiPayment] = await Promise.all([
      tx.projectSettings.findUnique({ where: { projectId: offer.projectId } }),
      tx.projectCharge.findMany({ where: { projectId: offer.projectId, isActive: true }, orderBy: { sortOrder: "asc" } }),
      input.discountIds.length
        ? tx.discountOption.findMany({ where: { id: { in: input.discountIds }, projectId: offer.projectId, isActive: true } })
        : Promise.resolve([]),
      input.promoCode
        ? tx.promoCode.findUnique({ where: { projectId_code: { projectId: offer.projectId, code: input.promoCode.trim().toUpperCase() } } })
        : Promise.resolve(null),
      input.paymentPlanId
        ? tx.projectPaymentPlan.findFirst({ where: { id: input.paymentPlanId, projectId: offer.projectId, isActive: true } })
        : Promise.resolve(null),
      offer.eoiId ? tx.payment.findUnique({ where: { eoiId: offer.eoiId }, select: { amountPaid: true, status: true } }) : Promise.resolve(null),
    ]);

    if (input.discountIds.length !== discounts.length) throw new Error("INVALID_DISCOUNT");
    if (input.paymentPlanId && !paymentPlan) throw new Error("INVALID_PAYMENT_PLAN");
    if (input.promoCode && (!promo || !isPromoValid({
      isActive: promo.isActive,
      amountPaise: promo.discountAmountPaise,
      percentBasisPoints: promo.discountPercentBps,
      startsAt: promo.startsAt,
      expiresAt: promo.expiresAt,
      maxRedemptions: promo.maxRedemptions,
      redemptionCount: promo.redemptionCount,
    }, now))) throw new Error("PROMO_NOT_VALID");

    const unitPricePaise = decimalToPaise(unitPrice);
    const chargeLines = charges.map((charge) => {
      if ((charge.amountPaise === null) === (charge.percentBasisPoints === null)) {
        throw new Error(`PROJECT_CHARGE_INVALID:${charge.code}`);
      }
      const amountPaise = charge.amountPaise ?? percentAmount(unitPricePaise, charge.percentBasisPoints ?? 0);
      if (amountPaise < 0n) throw new Error(`PROJECT_CHARGE_INVALID:${charge.code}`);
      return { code: charge.code, label: charge.label, description: charge.description, amountPaise };
    });

    const grossAmountPaise = unitPricePaise + chargeLines.reduce((sum, line) => sum + line.amountPaise, 0n);
    const discountInputs = discounts.map((discount) => {
      if ((discount.amountPaise === null) === (discount.percentBps === null)) {
        throw new Error(`DISCOUNT_INVALID:${discount.id}`);
      }
      return discount.amountPaise !== null
        ? { kind: "FIXED" as const, amountPaise: discount.amountPaise }
        : { kind: "PERCENT" as const, percentBasisPoints: discount.percentBps ?? 0 };
    });

    const eoiPrepaymentPaise = eoiPayment?.status === "PAID" ? decimalToPaise(eoiPayment.amountPaid) : 0n;
    const calculation = calculateCostSheet({
      baseAmountPaise: grossAmountPaise,
      discounts: discountInputs,
      promo: promo ? {
        isActive: promo.isActive,
        amountPaise: promo.discountAmountPaise,
        percentBasisPoints: promo.discountPercentBps,
        startsAt: promo.startsAt,
        expiresAt: promo.expiresAt,
        maxRedemptions: promo.maxRedemptions,
        redemptionCount: promo.redemptionCount,
      } : null,
      eoiPrepaymentPaise,
      bookingPercentBasisPoints: bookingBps,
      now,
    });

    if (calculation.totalAmountPaise <= 0n) throw new Error("COST_SHEET_TOTAL_INVALID");
    const decision = classifyBookingAmount(
      calculation.bookingAmountPaise,
      calculation.totalAmountPaise,
      settings?.belowThresholdPercentBasisPoints ?? 500,
      settings?.autoProceedPercentBasisPoints ?? 1_000,
    );
    const needsApproval = decision === "NEEDS_APPROVAL";
    const previous = await tx.costSheet.findFirst({
      where: { offerId: offer.id },
      orderBy: { revision: "desc" },
      select: { revision: true, id: true, promoCodeId: true, status: true },
    });
    if (previous) {
      if (previous.promoCodeId && ["DRAFT", "PENDING_APPROVAL", "APPROVED"].includes(previous.status)) {
        await tx.promoCode.updateMany({
          where: { id: previous.promoCodeId, redemptionCount: { gt: 0 } },
          data: { redemptionCount: { decrement: 1 } },
        });
      }
      await tx.costSheet.updateMany({
        where: { offerId: offer.id, status: { in: ["DRAFT", "APPROVED"] } },
        data: { status: "SUPERSEDED" },
      });
    }

    let discountRemaining = grossAmountPaise;
    const discountLines = discounts.map((discount, index) => {
      const inputDiscount = discountInputs[index];
      const requested = inputDiscount.kind === "FIXED"
        ? inputDiscount.amountPaise
        : percentAmount(discountRemaining, inputDiscount.percentBasisPoints);
      const applied = requested > discountRemaining ? discountRemaining : requested;
      discountRemaining -= applied;
      return {
        code: `DISCOUNT_${discount.id}`,
        label: discount.name,
        description: discount.description ?? undefined,
        amount: -applied,
      };
    });
    const lines = [
      { code: "UNIT_PRICE", label: `Unit ${inventoryUnit.code}`, description: inventoryUnit.type, amount: unitPricePaise },
      ...chargeLines.map((line) => ({ code: line.code, label: line.label, description: line.description ?? undefined, amount: line.amountPaise })),
      ...discountLines,
      ...(calculation.promoDiscountPaise > 0n ? [{
        code: "PROMO",
        label: `Promo ${promo?.code ?? ""}`,
        description: promo?.description ?? undefined,
        amount: -calculation.promoDiscountPaise,
      }] : []),
      ...(eoiPrepaymentPaise > 0n ? [{
        code: "EOI_PREPAYMENT",
        label: "Less EOI prepayment",
        description: "Already paid against the EOI",
        amount: -eoiPrepaymentPaise,
      }] : []),
    ];

    const approvalRequest = needsApproval ? await tx.approvalRequest.create({
      data: {
        requestedById: input.staff.id,
        offerId: offer.id,
        type: "BOOKING_THRESHOLD",
        title: `Below-threshold booking — ${offer.offerNumber}`,
        details: `Booking amount is below the configured ${settings?.belowThresholdPercentBasisPoints ?? 500} basis-point approval threshold. Site Head decision required.`,
        requestedAmount: paiseToDecimal(calculation.bookingAmountPaise),
      },
      select: { id: true },
    }) : null;

    const costSheet = await tx.costSheet.create({
      data: {
        offerId: offer.id,
        revision: (previous?.revision ?? 0) + 1,
        status: needsApproval ? "PENDING_APPROVAL" : "APPROVED",
        baseAmountPaise: calculation.baseAmountPaise,
        discountAmountPaise: calculation.discountAmountPaise,
        promoDiscountPaise: calculation.promoDiscountPaise,
        totalAmountPaise: calculation.totalAmountPaise,
        eoiPrepaymentPaise: calculation.eoiPrepaymentPaise,
        bookingPercentBasisPoints: bookingBps,
        bookingAmountPaise: calculation.bookingAmountPaise,
        dueNowPaise: calculation.dueNowPaise,
        discountSnapshot: discounts.map((discount) => ({ id: discount.id, name: discount.name, amountPaise: discount.amountPaise?.toString() ?? null, percentBps: discount.percentBps })),
        paymentPlanSnapshot: paymentPlan ? { id: paymentPlan.id, name: paymentPlan.name, milestones: paymentPlan.milestones } : undefined,
        promoSnapshot: promo ? { id: promo.id, code: promo.code, discountAmountPaise: promo.discountAmountPaise?.toString() ?? null, discountPercentBps: promo.discountPercentBps } : undefined,
        approvalRequestId: approvalRequest?.id,
        promoCodeId: promo?.id,
        approvedById: needsApproval ? undefined : input.staff.id,
        approvedAt: needsApproval ? undefined : now,
        immutableAt: needsApproval ? undefined : now,
        createdById: input.staff.id,
        lines: {
          create: lines.map((line, index) => ({
            code: line.code,
            label: line.label,
            description: line.description,
            unitAmountPaise: line.amount,
            totalAmountPaise: line.amount,
            sortOrder: index,
          })),
        },
      },
      select: { id: true, revision: true, status: true },
    });

    if (promo) {
      const promoUpdate = await tx.promoCode.updateMany({
        where: {
          id: promo.id,
          redemptionCount: promo.redemptionCount,
          isActive: true,
          OR: [{ startsAt: null }, { startsAt: { lte: now } }],
          AND: [
            { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
            { OR: [{ maxRedemptions: null }, { maxRedemptions: { gt: promo.redemptionCount } }] },
          ],
        },
        data: { redemptionCount: { increment: 1 } },
      });
      if (promoUpdate.count !== 1) throw new Error("PROMO_NOT_VALID");
    }

    await tx.offer.update({
      where: { id: offer.id },
      data: {
        baseAmount: paiseToDecimal(unitPricePaise),
        discountAmount: paiseToDecimal(calculation.discountAmountPaise + calculation.promoDiscountPaise),
        finalAmount: paiseToDecimal(calculation.totalAmountPaise),
        workflowStage: "COST_SHEET",
      },
    });

    if (decision === "SM_ALLOWED_WITH_REMINDERS" && offer.customer.email) {
      const cadence = Array.isArray(settings?.reminderCadenceHours)
        ? settings.reminderCadenceHours.filter((value): value is number => typeof value === "number" && value > 0).slice(0, 5)
        : [24, 72, 168];
      for (const hours of cadence) {
        await tx.allotmentNotificationJob.create({
          data: {
            offerId: offer.id,
            channel: "EMAIL",
            templateKey: "BALANCE_PAYMENT_REMINDER",
            recipient: offer.customer.email,
            payload: { customerName: offer.customer.fullName, offerNumber: offer.offerNumber, costSheetId: costSheet.id },
            scheduledAt: new Date(now.getTime() + hours * 3_600_000),
          },
        });
      }
    }

    await tx.auditLog.create({
      data: {
        projectId: offer.projectId,
        actorId: input.staff.id,
        action: needsApproval ? "COST_SHEET_SUBMITTED_FOR_APPROVAL" : "COST_SHEET_APPROVED",
        entityType: "CostSheet",
        entityId: costSheet.id,
        after: {
          offerId: offer.id,
          revision: costSheet.revision,
          status: costSheet.status,
          totalAmountPaise: calculation.totalAmountPaise.toString(),
          bookingAmountPaise: calculation.bookingAmountPaise.toString(),
          dueNowPaise: calculation.dueNowPaise.toString(),
          approvalRequestId: approvalRequest?.id ?? null,
        },
      },
    });

    await enqueueSalesforceSync(tx, "OFFER", offer.id);
    await enqueueSalesforceSync(tx, "COST_SHEET", costSheet.id);

    return {
      costSheetId: costSheet.id,
      revision: costSheet.revision,
      status: costSheet.status,
      decision,
      totalAmountPaise: calculation.totalAmountPaise.toString(),
      bookingAmountPaise: calculation.bookingAmountPaise.toString(),
      dueNowPaise: calculation.dueNowPaise.toString(),
      approvalRequestId: approvalRequest?.id ?? null,
    };
  }, { isolationLevel: "Serializable" });
}
