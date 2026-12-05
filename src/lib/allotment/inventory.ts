import type { StaffRole } from "@/src/generated/prisma/client";
import { prisma } from "@/src/lib/prisma";
import { requireProjectPermission } from "@/src/lib/allotment/policy";
import { assertDeskLock } from "@/src/lib/allotment/desk-lock";
import { enqueueSalesforceProjectSync, enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { triggerProjectInventoryUpdated } from "@/src/lib/realtime/pusher-server";

type Actor = { id: string; role: StaffRole };

function holdError(code: string): never {
  throw new Error(code);
}

export async function claimDiscussionHold(input: {
  staff: Actor;
  offerId: string;
  unitId: string;
}) {
  const offer = await prisma.offer.findUnique({
    where: { id: input.offerId },
    select: {
      id: true,
      projectId: true,
      inventoryUnitId: true,
      status: true,
      workflowStage: true,
      eoiId: true,
      baseAmount: true,
    },
  });
  if (!offer || offer.workflowStage === "CLOSED_WON" || ["EXPIRED", "REJECTED", "WITHDRAWN"].includes(offer.status)) {
    holdError("OFFER_NOT_AVAILABLE");
  }

  await requireProjectPermission(input.staff, offer.projectId, "allotment:hold");
  await assertDeskLock(offer.id, input.staff.id);

  const settings = await prisma.projectSettings.findUnique({
    where: { projectId: offer.projectId },
    select: { inventoryOpen: true, discussionHoldMinutes: true },
  });
  if (settings && !settings.inventoryOpen) holdError("INVENTORY_CLOSED");

  const hold = await prisma.$transaction(async (tx) => {
    const now = new Date();

    const existing = await tx.inventoryHold.findFirst({
      where: {
        offerId: offer.id,
        inventoryUnitId: input.unitId,
        status: "ACTIVE",
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { id: true, expiresAt: true, holdType: true },
    });
    if (existing) return existing;

    const unit = await tx.inventoryUnit.findFirst({
      where: { id: input.unitId, projectId: offer.projectId },
      select: { id: true, status: true, version: true, price: true },
    });
    if (!unit) holdError("UNIT_NOT_FOUND");
    if (!unit.price || Number(unit.price) <= 0) holdError("UNIT_PRICE_MISSING");

    if (offer.inventoryUnitId && offer.inventoryUnitId !== unit.id) {
      const previousHold = await tx.inventoryHold.findFirst({
        where: {
          offerId: offer.id,
          inventoryUnitId: offer.inventoryUnitId,
          status: "ACTIVE",
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        select: { id: true, holdType: true },
      });
      if (previousHold && previousHold.holdType !== "DISCUSSION") {
        holdError("PREVIOUS_UNIT_HAS_EXTENDED_HOLD");
      }
      if (previousHold) {
        await tx.inventoryHold.update({
          where: { id: previousHold.id },
          data: { status: "RELEASED", releasedAt: now },
        });
        await tx.inventoryUnit.updateMany({
          where: { id: offer.inventoryUnitId, status: "DISCUSSION_HOLD" },
          data: { status: "AVAILABLE", version: { increment: 1 } },
        });
      }
    }

    const expired = await tx.inventoryHold.findMany({
      where: {
        inventoryUnitId: unit.id,
        status: "ACTIVE",
        expiresAt: { lte: now },
      },
      select: { id: true },
    });
    if (expired.length) {
      await tx.inventoryHold.updateMany({
        where: { id: { in: expired.map((hold) => hold.id) }, status: "ACTIVE" },
        data: { status: "EXPIRED", releasedAt: now },
      });
      await tx.inventoryUnit.updateMany({
        where: {
          id: unit.id,
          status: { in: ["DISCUSSION_HOLD", "SALES_MANAGER_HOLD"] },
        },
        data: { status: "AVAILABLE", version: { increment: 1 } },
      });
    }

    const refreshedUnit = expired.length
      ? await tx.inventoryUnit.findUnique({
          where: { id: unit.id },
          select: { status: true, version: true },
        })
      : unit;

    if (!refreshedUnit || refreshedUnit.status !== "AVAILABLE") holdError("UNIT_TAKEN");

    const updated = await tx.inventoryUnit.updateMany({
      where: {
        id: unit.id,
        projectId: offer.projectId,
        status: "AVAILABLE",
        version: refreshedUnit.version,
      },
      data: {
        status: "DISCUSSION_HOLD",
        version: { increment: 1 },
      },
    });
    if (updated.count !== 1) holdError("UNIT_TAKEN");

    const durationMinutes = Math.max(1, settings?.discussionHoldMinutes ?? 30);
    const expiresAt = new Date(now.getTime() + durationMinutes * 60_000);
    const hold = await tx.inventoryHold.create({
      data: {
        inventoryUnitId: unit.id,
        offerId: offer.id,
        eoiId: offer.eoiId,
        holdType: "DISCUSSION",
        status: "ACTIVE",
        heldAt: now,
        expiresAt,
        requestedById: input.staff.id,
      },
      select: { id: true, expiresAt: true, holdType: true },
    });

    const offerUpdate = await tx.offer.updateMany({
      where: {
        id: offer.id,
        projectId: offer.projectId,
        inventoryUnitId: offer.inventoryUnitId,
      },
      data: {
        inventoryUnitId: unit.id,
        workflowStage: "UNIT",
        ...(Number(offer.baseAmount) <= 0 && unit.price
          ? { baseAmount: unit.price, finalAmount: unit.price }
          : {}),
      },
    });
    if (offerUpdate.count !== 1) holdError("OFFER_CHANGED");

    await tx.auditLog.create({
      data: {
        projectId: offer.projectId,
        actorId: input.staff.id,
        action: "DISCUSSION_HOLD_CREATED",
        entityType: "InventoryHold",
        entityId: hold.id,
        before: { inventoryUnitId: offer.inventoryUnitId },
        after: {
          offerId: offer.id,
          previousInventoryUnitId: offer.inventoryUnitId,
          inventoryUnitId: unit.id,
          expiresAt: expiresAt.toISOString(),
          holdType: "DISCUSSION",
        },
      },
    });

    if (offer.inventoryUnitId && offer.inventoryUnitId !== unit.id) {
      await enqueueSalesforceSync(tx, "UNIT", offer.inventoryUnitId);
    }
    await enqueueSalesforceSync(tx, "UNIT", unit.id);
    await enqueueSalesforceSync(tx, "OFFER", offer.id);
    await enqueueSalesforceProjectSync(tx, offer.projectId);
    return hold;
  }, { isolationLevel: "Serializable" });

  await triggerProjectInventoryUpdated(offer.projectId, "DISCUSSION_HOLD_CLAIMED");
  return hold;
}

export async function releaseDiscussionHold(input: {
  staff: Actor;
  offerId: string;
  unitId: string;
}) {
  const offer = await prisma.offer.findUnique({
    where: { id: input.offerId },
    select: {
      id: true,
      projectId: true,
      inventoryUnitId: true,
      status: true,
      workflowStage: true,
    },
  });
  if (!offer || offer.workflowStage === "CLOSED_WON" || ["EXPIRED", "REJECTED", "WITHDRAWN"].includes(offer.status)) {
    holdError("OFFER_NOT_AVAILABLE");
  }

  await requireProjectPermission(input.staff, offer.projectId, "allotment:hold");
  await assertDeskLock(offer.id, input.staff.id);

  await prisma.$transaction(async (tx) => {
    const now = new Date();
    const activeHold = await tx.inventoryHold.findFirst({
      where: {
        offerId: offer.id,
        inventoryUnitId: input.unitId,
        status: "ACTIVE",
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { id: true, holdType: true },
    });
    if (!activeHold) holdError("HOLD_NOT_FOUND");
    if (activeHold.holdType !== "DISCUSSION") {
      holdError("PREVIOUS_UNIT_HAS_EXTENDED_HOLD");
    }

    await tx.inventoryHold.update({
      where: { id: activeHold.id },
      data: { status: "RELEASED", releasedAt: now },
    });

    await tx.inventoryUnit.updateMany({
      where: { id: input.unitId, status: "DISCUSSION_HOLD" },
      data: { status: "AVAILABLE", version: { increment: 1 } },
    });

    await tx.offer.updateMany({
      where: {
        id: offer.id,
        inventoryUnitId: input.unitId,
        workflowStage: { not: "CLOSED_WON" },
      },
      data: { inventoryUnitId: null, workflowStage: "ENTRY" },
    });

    await tx.auditLog.create({
      data: {
        projectId: offer.projectId,
        actorId: input.staff.id,
        action: "DISCUSSION_HOLD_RELEASED",
        entityType: "InventoryHold",
        entityId: activeHold.id,
        after: { offerId: offer.id, inventoryUnitId: input.unitId },
      },
    });

    await enqueueSalesforceSync(tx, "UNIT", input.unitId);
    await enqueueSalesforceSync(tx, "OFFER", offer.id);
    await enqueueSalesforceProjectSync(tx, offer.projectId);
  }, { isolationLevel: "Serializable" });

  await triggerProjectInventoryUpdated(offer.projectId, "DISCUSSION_HOLD_RELEASED");
}

export async function expireProjectHolds(projectId: string) {
  const now = new Date();
  const hasExpired = await prisma.inventoryHold.findFirst({
    where: {
      status: "ACTIVE",
      expiresAt: { lte: now },
      inventoryUnit: { projectId },
    },
    select: { id: true },
  });
  if (!hasExpired) return 0;

  let expiredCount = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      expiredCount = await prisma.$transaction(async (tx) => {
        const expired = await tx.inventoryHold.findMany({
          where: {
            status: "ACTIVE",
            expiresAt: { lte: now },
            inventoryUnit: { projectId },
          },
          select: { id: true, inventoryUnitId: true, holdType: true, offerId: true },
        });
        if (!expired.length) return 0;

        await tx.inventoryHold.updateMany({
          where: { id: { in: expired.map((hold) => hold.id) }, status: "ACTIVE" },
          data: { status: "EXPIRED", releasedAt: now },
        });

        for (const hold of expired) {
          const status = hold.holdType === "DISCUSSION"
            ? "DISCUSSION_HOLD"
            : hold.holdType === "SALES_MANAGER"
              ? "SALES_MANAGER_HOLD"
              : null;
          if (!status) continue;

          await tx.inventoryUnit.updateMany({
            where: { id: hold.inventoryUnitId, status },
            data: { status: "AVAILABLE", version: { increment: 1 } },
          });
          if (hold.offerId) {
            await tx.offer.updateMany({
              where: {
                id: hold.offerId,
                inventoryUnitId: hold.inventoryUnitId,
                workflowStage: { not: "CLOSED_WON" },
              },
              data: { inventoryUnitId: null, workflowStage: "ENTRY" },
            });
          }

          await tx.auditLog.create({
            data: {
              projectId,
              action: "INVENTORY_HOLD_EXPIRED",
              entityType: "InventoryHold",
              entityId: hold.id,
              after: { offerId: hold.offerId, inventoryUnitId: hold.inventoryUnitId, expiredAt: now.toISOString() },
            },
          });
        }
        for (const hold of expired) {
          await enqueueSalesforceSync(tx, "UNIT", hold.inventoryUnitId);
        }
        await enqueueSalesforceProjectSync(tx, projectId);
        return expired.length;
      }, { isolationLevel: "Serializable" });
      break;
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: unknown }).code
        : undefined;
      if (code === "P2034" && attempt === 0) continue;
      if (code === "P2034") return 0;
      throw error;
    }
  }

  if (expiredCount > 0) {
    await triggerProjectInventoryUpdated(projectId, "HOLDS_EXPIRED");
  }
  return expiredCount;
}

export async function expireAllExpiredHolds() {
  const now = new Date();
  const expiredUnits = await prisma.inventoryHold.findMany({
    where: {
      status: "ACTIVE",
      expiresAt: { lte: now },
    },
    select: { inventoryUnit: { select: { projectId: true } } },
  });
  if (!expiredUnits.length) return 0;

  const projectIds = [...new Set(expiredUnits.map((item) => item.inventoryUnit.projectId))];
  let total = 0;
  for (const projectId of projectIds) {
    total += await expireProjectHolds(projectId);
  }
  return total;
}
