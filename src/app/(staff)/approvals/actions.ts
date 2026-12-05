"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { requireProjectPermission } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";
import { enqueueSalesforceProjectSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { triggerProjectInventoryUpdated } from "@/src/lib/realtime/pusher-server";

export async function decideAllotmentApproval(
  requestId: string,
  decision: "APPROVE" | "REJECT",
  formData: FormData,
) {
  const staff = await getCurrentStaff();
  if (!staff) return;
  const noteValue = formData.get("decisionNote");
  const decisionNote = typeof noteValue === "string" ? noteValue.trim().slice(0, 1000) : "";

  const request = await prisma.approvalRequest.findUnique({
    where: { id: requestId },
    select: {
      id: true,
      type: true,
      status: true,
      requestedById: true,
      offerId: true,
      offer: {
        select: {
          id: true,
          offerNumber: true,
          projectId: true,
          inventoryUnitId: true,
          customer: { select: { email: true, fullName: true } },
        },
      },
      inventoryHold: {
        select: { id: true, inventoryUnitId: true, holdType: true, status: true },
      },
      costSheet: {
        select: {
          id: true,
          status: true,
          promoCodeId: true,
          bookingPercentBasisPoints: true,
          bookingAmountPaise: true,
          totalAmountPaise: true,
        },
      },
    },
  });
  if (!request || request.status !== "PENDING" || !request.offer) return;
  const offer = request.offer;
  if (request.requestedById === staff.id) throw new Error("SELF_APPROVAL_NOT_ALLOWED");

  const permission = request.type === "BOOKING_THRESHOLD"
    ? "booking:approve:below-threshold"
    : request.type === "INVENTORY_HOLD"
      ? "allotment:hold:extended"
      : request.type === "UNIT_RELEASE"
        ? "unit:release:failed"
        : "approval:decide";
  await requireProjectPermission(staff, offer.projectId, permission);

  await prisma.$transaction(async (tx) => {
    const changed = await tx.approvalRequest.updateMany({
      where: { id: request.id, status: "PENDING" },
      data: {
        status: decision === "APPROVE" ? "APPROVED" : "REJECTED",
        decidedById: staff.id,
        decidedAt: new Date(),
        decisionNote: decisionNote || null,
      },
    });
    if (changed.count !== 1) throw new Error("APPROVAL_ALREADY_DECIDED");

    const now = new Date();
    if (request.type === "INVENTORY_HOLD") {
      if (!request.inventoryHold) throw new Error("HOLD_NOT_FOUND");
      if (decision === "APPROVE") {
        const settings = await tx.projectSettings.findUnique({
          where: { projectId: offer.projectId },
          select: { salesManagerHoldMaxMinutes: true },
        });
        const duration = Math.max(1, settings?.salesManagerHoldMaxMinutes ?? 4_320);
        const expiresAt = new Date(now.getTime() + duration * 60_000);
        const hold = await tx.inventoryHold.updateMany({
          where: { id: request.inventoryHold.id, status: "ACTIVE", holdType: "DISCUSSION" },
          data: {
            holdType: "SALES_MANAGER",
            status: "ACTIVE",
            expiresAt,
            approvedById: staff.id,
          },
        });
        if (hold.count !== 1) throw new Error("HOLD_NO_LONGER_ACTIVE");
        const unit = await tx.inventoryUnit.updateMany({
          where: { id: request.inventoryHold.inventoryUnitId, status: "DISCUSSION_HOLD" },
          data: { status: "SALES_MANAGER_HOLD", version: { increment: 1 } },
        });
        if (unit.count !== 1) throw new Error("UNIT_NO_LONGER_HELD");
      } else {
        const releasedHold = await tx.inventoryHold.updateMany({
          where: { id: request.inventoryHold.id, status: "ACTIVE" },
          data: { status: "RELEASED", releasedAt: now },
        });
        if (releasedHold.count === 1) {
          const releasedUnit = await tx.inventoryUnit.updateMany({
            where: { id: request.inventoryHold.inventoryUnitId, status: { in: ["DISCUSSION_HOLD", "SALES_MANAGER_HOLD"] } },
            data: { status: "AVAILABLE", version: { increment: 1 } },
          });
          if (releasedUnit.count !== 1) throw new Error("UNIT_NO_LONGER_HELD");
        }
      }
    } else if (request.type === "BOOKING_THRESHOLD") {
      if (!request.costSheet) throw new Error("COST_SHEET_NOT_FOUND");
      if (decision === "APPROVE") {
        const approvedCostSheet = await tx.costSheet.updateMany({
          where: { id: request.costSheet.id, status: "PENDING_APPROVAL" },
          data: { status: "APPROVED", approvedById: staff.id, approvedAt: now, immutableAt: now },
        });
        if (approvedCostSheet.count !== 1) throw new Error("COST_SHEET_NO_LONGER_PENDING_APPROVAL");
        const settings = await tx.projectSettings.findUnique({
          where: { projectId: offer.projectId },
          select: { autoProceedPercentBasisPoints: true, reminderCadenceHours: true },
        });
        if (request.costSheet.bookingPercentBasisPoints < (settings?.autoProceedPercentBasisPoints ?? 1_000) &&
            offer.customer.email) {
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
                payload: { customerName: offer.customer.fullName, offerNumber: offer.offerNumber },
                scheduledAt: new Date(now.getTime() + hours * 3_600_000),
              },
            });
          }
        }
      } else {
        const rejectedCostSheet = await tx.costSheet.updateMany({
          where: { id: request.costSheet.id, status: "PENDING_APPROVAL" },
          data: { status: "REVOKED" },
        });
        if (rejectedCostSheet.count !== 1) throw new Error("COST_SHEET_NO_LONGER_PENDING_APPROVAL");
        if (request.costSheet.promoCodeId) {
          await tx.promoCode.updateMany({
            where: { id: request.costSheet.promoCodeId, redemptionCount: { gt: 0 } },
            data: { redemptionCount: { decrement: 1 } },
          });
        }
      }
    } else if (request.type === "UNIT_RELEASE" && decision === "APPROVE") {
      const hold = request.inventoryHold;
      if (hold) {
        const releasedHold = await tx.inventoryHold.updateMany({
          where: { id: hold.id, status: "ACTIVE" },
          data: { status: "RELEASED", releasedAt: now },
        });
        if (releasedHold.count !== 1) throw new Error("HOLD_NO_LONGER_ACTIVE");
        const releasedUnit = await tx.inventoryUnit.updateMany({
          where: { id: hold.inventoryUnitId, status: { in: ["DISCUSSION_HOLD", "SALES_MANAGER_HOLD"] } },
          data: { status: "AVAILABLE", version: { increment: 1 } },
        });
        if (releasedUnit.count !== 1) throw new Error("UNIT_NO_LONGER_HELD");
      } else if (offer.inventoryUnitId) {
        const released = await tx.inventoryUnit.updateMany({
          where: { id: offer.inventoryUnitId, status: "SOLD" },
          data: { status: "AVAILABLE", version: { increment: 1 } },
        });
        if (released.count !== 1) throw new Error("SOLD_UNIT_NO_LONGER_AVAILABLE_FOR_RELEASE");
        const reopenedOffer = await tx.offer.updateMany({
          where: { id: offer.id, workflowStage: "CLOSED_WON" },
          data: { workflowStage: "PAYMENT", status: "DRAFT", closedWonAt: null },
        });
        if (reopenedOffer.count !== 1) throw new Error("OFFER_NO_LONGER_CLOSED_WON");
      } else {
        throw new Error("UNIT_NOT_FOUND_FOR_RELEASE");
      }
    }

    if (request.type === "INVENTORY_HOLD" || request.type === "UNIT_RELEASE") {
      await enqueueSalesforceProjectSync(tx, offer.projectId);
    }

    await tx.auditLog.create({
      data: {
        projectId: offer.projectId,
        actorId: staff.id,
        action: `ALLOTMENT_APPROVAL_${decision}`,
        entityType: "ApprovalRequest",
        entityId: request.id,
        after: { type: request.type, decision, decisionNote: decisionNote || null },
      },
    });
  }, { isolationLevel: "Serializable" });

  if (request.type === "INVENTORY_HOLD" || request.type === "UNIT_RELEASE") {
    await triggerProjectInventoryUpdated(offer.projectId, `APPROVAL_${request.type}_${decision}`);
  }

  revalidatePath("/approvals");
  revalidatePath("/sales/manager/approvals");
  revalidatePath("/allotment");
  revalidatePath(`/allotment/${offer.id}`);
  revalidatePath(`/allotment/${offer.id}/cost-sheet`);
}

