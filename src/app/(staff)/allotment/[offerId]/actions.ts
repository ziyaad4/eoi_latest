"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { claimDiscussionHold, releaseDiscussionHold } from "@/src/lib/allotment/inventory";
import { assertDeskLock } from "@/src/lib/allotment/desk-lock";
import { triggerProjectInventoryUpdated } from "@/src/lib/realtime/pusher-server";
import { requireProjectPermission } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";

export async function claimUnitAction(offerId: string, unitId: string) {
  const staff = await getCurrentStaff();
  if (!staff) return { success: false, message: "Please sign in again." };
  if (typeof offerId !== "string" || offerId.length > 191 || typeof unitId !== "string" || unitId.length > 191) {
    return { success: false, message: "Invalid unit selection." };
  }

  try {
    const hold = await claimDiscussionHold({ staff, offerId, unitId });
    revalidatePath(`/allotment/${offerId}`);
    return {
      success: true,
      holdId: hold.id,
      expiresAt: hold.expiresAt?.toISOString() ?? null,
      message: "Unit held for this allotment discussion.",
    };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const messages: Record<string, string> = {
      FORBIDDEN: "You do not have permission to hold inventory.",
      PROJECT_ACCESS_DENIED: "You do not have access to this project.",
      OFFER_NOT_AVAILABLE: "This offer is no longer available for allotment.",
      INVENTORY_CLOSED: "Inventory is currently closed for this project.",
      UNIT_NOT_FOUND: "This unit is not part of the offer's project.",
      UNIT_TAKEN: "This unit was just taken. Refresh inventory and try another unit.",
      UNIT_PRICE_MISSING: "This unit does not have a configured price and cannot be selected.",
      PREVIOUS_UNIT_HAS_EXTENDED_HOLD: "The current unit has an extended hold. It must be released before changing units.",
      OFFER_ALREADY_HAS_UNIT: "This offer already has a different unit selected.",
      OFFER_CHANGED: "The offer changed while you were selecting. Refresh and try again.",
      DESK_LOCKED_BY_OTHER: "Another staff member currently has this customer's allotment open.",
    };
    return { success: false, message: messages[code] ?? "Could not hold this unit. Please try again." };
  }
}

export async function releaseUnitAction(offerId: string, unitId: string) {
  const staff = await getCurrentStaff();
  if (!staff) return { success: false, message: "Please sign in again." };
  if (typeof offerId !== "string" || offerId.length > 191 || typeof unitId !== "string" || unitId.length > 191) {
    return { success: false, message: "Invalid unit selection." };
  }

  try {
    await releaseDiscussionHold({ staff, offerId, unitId });
    revalidatePath(`/allotment/${offerId}`);
    return {
      success: true,
      message: "Unit unselected and released back to available inventory.",
    };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const messages: Record<string, string> = {
      FORBIDDEN: "You do not have permission to release inventory.",
      PROJECT_ACCESS_DENIED: "You do not have access to this project.",
      OFFER_NOT_AVAILABLE: "This offer is no longer available for allotment.",
      HOLD_NOT_FOUND: "No active hold found for this unit.",
      PREVIOUS_UNIT_HAS_EXTENDED_HOLD: "This unit has an extended hold and cannot be unselected here.",
      DESK_LOCKED_BY_OTHER: "Another staff member currently has this customer's allotment open.",
    };
    return { success: false, message: messages[code] ?? "Could not unselect this unit. Please try again." };
  }
}

export async function requestExtendedHoldAction(offerId: string) {
  const staff = await getCurrentStaff();
  if (!staff) return { success: false, message: "Please sign in again." };

  try {
    const offer = await prisma.offer.findUnique({
      where: { id: offerId },
      select: { id: true, projectId: true, offerNumber: true, inventoryUnitId: true },
    });
    if (!offer || !offer.inventoryUnitId) return { success: false, message: "Select and hold a unit first." };

    await requireProjectPermission(staff, offer.projectId, "allotment:hold");
    await assertDeskLock(offer.id, staff.id);
    const hold = await prisma.inventoryHold.findFirst({
      where: {
        offerId,
        inventoryUnitId: offer.inventoryUnitId,
        holdType: "DISCUSSION",
        status: "ACTIVE",
        expiresAt: { gt: new Date() },
      },
      select: { id: true, approvalRequestId: true, expiresAt: true },
    });
    if (!hold) return { success: false, message: "There is no active discussion hold to extend." };
    if (hold.approvalRequestId) return { success: false, message: "An extension request is already pending." };

    const result = await prisma.$transaction(async (tx) => {
      const now = new Date();
      const selfExtendCount = await tx.auditLog.count({
        where: {
          entityType: "InventoryHold",
          entityId: hold.id,
          action: "DISCUSSION_HOLD_SELF_EXTENDED",
        },
      });

      if (selfExtendCount < 2) {
        const baseTime = hold.expiresAt && hold.expiresAt > now ? hold.expiresAt.getTime() : now.getTime();
        const newExpiry = new Date(baseTime + 30 * 60_000);
        const extended = await tx.inventoryHold.updateMany({
          where: {
            id: hold.id,
            status: "ACTIVE",
            holdType: "DISCUSSION",
            approvalRequestId: null,
            expiresAt: { gt: now },
          },
          data: { expiresAt: newExpiry },
        });
        if (extended.count !== 1) throw new Error("HOLD_NO_LONGER_ACTIVE");

        const used = selfExtendCount + 1;
        await tx.auditLog.create({
          data: {
            projectId: offer.projectId,
            actorId: staff.id,
            action: "DISCUSSION_HOLD_SELF_EXTENDED",
            entityType: "InventoryHold",
            entityId: hold.id,
            after: {
              offerId,
              extensionNumber: used,
              previousExpiry: hold.expiresAt?.toISOString() ?? null,
              newExpiry: newExpiry.toISOString(),
            },
          },
        });
        return {
          selfExtended: true as const,
          expiresAt: newExpiry.toISOString(),
          remainingSelfExtensions: 2 - used,
        };
      }

      const request = await tx.approvalRequest.create({
        data: {
          requestedById: staff.id,
          offerId,
          type: "INVENTORY_HOLD",
          title: `Extended unit hold — ${offer.offerNumber}`,
          details: `Request to extend the discussion hold for unit ${offer.inventoryUnitId}. A Site Head must approve and set the approved duration.`,
        },
        select: { id: true },
      });
      const attached = await tx.inventoryHold.updateMany({
        where: {
          id: hold.id,
          status: "ACTIVE",
          holdType: "DISCUSSION",
          approvalRequestId: null,
          expiresAt: { gt: now },
        },
        data: { approvalRequestId: request.id },
      });
      if (attached.count !== 1) throw new Error("HOLD_REQUEST_ALREADY_EXISTS");
      await tx.auditLog.create({
        data: {
          projectId: offer.projectId,
          actorId: staff.id,
          action: "EXTENDED_HOLD_REQUESTED",
          entityType: "InventoryHold",
          entityId: hold.id,
          after: { approvalRequestId: request.id, offerId, previousExpiry: hold.expiresAt?.toISOString() ?? null },
        },
      });
      return { selfExtended: false as const, requestId: request.id };
    }, { isolationLevel: "Serializable" });

    if (result.selfExtended) {
      await triggerProjectInventoryUpdated(offer.projectId, "DISCUSSION_HOLD_SELF_EXTENDED");
      revalidatePath(`/allotment/${offerId}`);
      return {
        success: true,
        selfExtended: true,
        expiresAt: result.expiresAt,
        remainingSelfExtensions: result.remainingSelfExtensions,
        message:
          result.remainingSelfExtensions > 0
            ? `Hold extended by 30 minutes (${result.remainingSelfExtensions} self-extension left).`
            : "Hold extended by 30 minutes. Next extension will require Site Head approval.",
      };
    }

    revalidatePath("/sales/manager/approvals");
    revalidatePath("/allotment");
    return { success: true, selfExtended: false, requestId: result.requestId, message: "Extended hold request sent for approval." };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    return { success: false, message: code === "PROJECT_ACCESS_DENIED" || code === "FORBIDDEN" ? "You do not have access to this project." : "Could not request an extended hold." };
  }
}
