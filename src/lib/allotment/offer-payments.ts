import { prisma } from "@/src/lib/prisma";
import { rupeesToPaise } from "@/src/lib/allotment/money";
import { enqueueSalesforceProjectSync, enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { triggerProjectInventoryUpdated } from "@/src/lib/realtime/pusher-server";

function decimalToPaise(value: { toString(): string } | string | number) {
  return rupeesToPaise(value);
}

export async function finalizeOfferAfterPayment(offerId: string) {
  const result = await prisma.$transaction(async (tx) => {
    const offer = await tx.offer.findUnique({
      where: { id: offerId },
      select: {
        id: true, offerNumber: true, projectId: true, customerId: true, inventoryUnitId: true,
        eoiId: true, workflowStage: true,
        customer: { select: { fullName: true, email: true } },
        project: { select: { name: true, allotmentSettings: { select: { closedWonPercentBasisPoints: true } } } },
        eoi: { select: { payment: { select: { status: true, amountPaid: true } } } },
        costSheets: {
          where: { status: "APPROVED" }, orderBy: { revision: "desc" }, take: 1,
          select: { id: true, totalAmountPaise: true },
        },
      },
    });
    if (!offer || !offer.inventoryUnitId || !offer.costSheets[0]) throw new Error("OFFER_NOT_READY_FOR_PAYMENT");
    if (offer.workflowStage === "CLOSED_WON") return { closedWon: true, holdActive: true, allotmentDate: null as Date | null };

    const costSheet = offer.costSheets[0];
    const payments = await tx.offerPayment.aggregate({
      where: { offerId, status: "REALISED" },
      _sum: { amountPaise: true },
    });
    const eoiPrepayment = offer.eoi?.payment?.status === "PAID"
      ? decimalToPaise(offer.eoi.payment.amountPaid)
      : 0n;
    const realisedTotal = (payments._sum.amountPaise ?? 0n) + eoiPrepayment;
    const threshold = offer.project.allotmentSettings?.closedWonPercentBasisPoints ?? 500;
    const thresholdReached = realisedTotal * 10_000n > costSheet.totalAmountPaise * BigInt(threshold);

    if (!thresholdReached) {
      await tx.offer.updateMany({
        where: { id: offer.id, workflowStage: { not: "CLOSED_WON" } },
        data: { workflowStage: "PAYMENT" },
      });
      return { closedWon: false, holdActive: true, allotmentDate: null as Date | null };
    }

    const now = new Date();
    const activeHold = await tx.inventoryHold.findFirst({
      where: {
        offerId, inventoryUnitId: offer.inventoryUnitId, status: "ACTIVE",
        holdType: { in: ["DISCUSSION", "SALES_MANAGER"] },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { id: true },
    });
    if (!activeHold) {
      await tx.auditLog.create({
        data: {
          projectId: offer.projectId,
          action: "PAYMENT_REALIZED_AFTER_HOLD_EXPIRY",
          entityType: "Offer",
          entityId: offer.id,
          after: {
            offerNumber: offer.offerNumber,
            inventoryUnitId: offer.inventoryUnitId,
            realisedTotalPaise: realisedTotal.toString(),
            thresholdBasisPoints: threshold,
          },
        },
      });
      await tx.offer.updateMany({
        where: { id: offer.id, workflowStage: { not: "CLOSED_WON" } },
        data: { workflowStage: "PAYMENT" },
      });
      return { closedWon: false, holdActive: false, allotmentDate: null as Date | null };
    }

    const updatedOffer = await tx.offer.updateMany({
      where: { id: offer.id, workflowStage: { not: "CLOSED_WON" } },
      data: { workflowStage: "CLOSED_WON", status: "APPROVED", closedWonAt: now },
    });
    if (updatedOffer.count !== 1) {
      const current = await tx.offer.findUnique({ where: { id: offer.id }, select: { workflowStage: true } });
      if (current?.workflowStage === "CLOSED_WON") return { closedWon: true, holdActive: true, allotmentDate: null as Date | null };
      throw new Error("OFFER_CLOSE_CONFLICT");
    }

    const unit = await tx.inventoryUnit.updateMany({
      where: { id: offer.inventoryUnitId, status: { in: ["DISCUSSION_HOLD", "SALES_MANAGER_HOLD"] } },
      data: { status: "SOLD", version: { increment: 1 } },
    });
    if (unit.count !== 1) throw new Error("UNIT_NOT_HELD_AT_CLOSE");
    if (offer.eoiId) {
      await tx.eOI.updateMany({
        where: { id: offer.eoiId, status: { not: "CANCELLED" } },
        data: { status: "ALLOTTED" },
      });
      await enqueueSalesforceSync(tx, "EOI", offer.eoiId);
    }
    await enqueueSalesforceSync(tx, "CONTACT", offer.customerId);
    await enqueueSalesforceSync(tx, "UNIT", offer.inventoryUnitId);
    await enqueueSalesforceSync(tx, "OFFER", offer.id);
    await enqueueSalesforceProjectSync(tx, offer.projectId);
    await tx.inventoryHold.updateMany({
      where: { offerId, inventoryUnitId: offer.inventoryUnitId, status: "ACTIVE" },
      data: { status: "RELEASED", releasedAt: now },
    });

    // Scheduling is a separate manager-controlled step after Closed Won.
    // Never attach this customer to an arbitrary earliest schedule.
    const existingParticipant = await tx.allotmentParticipant.findFirst({
      where: { offerId: offer.id, schedule: { status: "SCHEDULED" } },
      orderBy: { schedule: { allotmentDate: "asc" } },
      select: { schedule: { select: { id: true, allotmentDate: true } } },
    });
    const schedule = existingParticipant?.schedule ?? null;

    await tx.auditLog.create({
      data: {
        projectId: offer.projectId,
        action: "OFFER_CLOSED_WON",
        entityType: "Offer",
        entityId: offer.id,
        after: {
          offerNumber: offer.offerNumber,
          inventoryUnitId: offer.inventoryUnitId,
          realisedTotalPaise: realisedTotal.toString(),
          totalAmountPaise: costSheet.totalAmountPaise.toString(),
          thresholdBasisPoints: threshold,
          allotmentScheduleId: schedule?.id ?? null,
        },
      },
    });

    if (offer.customer.email) {
      await tx.allotmentNotificationJob.create({
        data: {
          offerId: offer.id,
          channel: "EMAIL",
          templateKey: "BOOKING_SUCCESS",
          recipient: offer.customer.email,
          payload: {
            customerName: offer.customer.fullName,
            projectName: offer.project.name,
            offerNumber: offer.offerNumber,
            allotmentDate: schedule?.allotmentDate.toISOString() ?? null,
          },
          scheduledAt: now,
        },
      });
    }

    return { closedWon: true, holdActive: true, allotmentDate: schedule?.allotmentDate ?? null, projectId: offer.projectId };
  }, { isolationLevel: "Serializable" });

  if (result.closedWon && "projectId" in result && result.projectId) {
    await triggerProjectInventoryUpdated(result.projectId, "OFFER_CLOSED_WON");
  }
  return {
    closedWon: result.closedWon,
    holdActive: result.holdActive,
    allotmentDate: result.allotmentDate,
  };
}
