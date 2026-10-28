
import { prisma } from "./prisma";
import {
  InventoryHoldStatus,
  UnitStatus,
  EOIStatus,
} from "../generated/prisma/client";

const DEFAULT_HOLD_MINUTES = 15;
const MAX_HOLD_MINUTES = 60;

type CreateInventoryHoldInput = {
  eoiId: string;
  inventoryUnitId: string;
  holdMinutes?: number;
};

export async function createInventoryHold({
  eoiId,
  inventoryUnitId,
  holdMinutes = DEFAULT_HOLD_MINUTES,
}: CreateInventoryHoldInput) {
  if (
    !Number.isInteger(holdMinutes) ||
    holdMinutes < 1 ||
    holdMinutes > MAX_HOLD_MINUTES
  ) {
    throw new Error(
      `Hold duration must be between 1 and ${MAX_HOLD_MINUTES} minutes.`,
    );
  }

  if (!eoiId.trim() || !inventoryUnitId.trim()) {
    throw new Error("EOI ID and inventory unit ID are required.");
  }

  return prisma.$transaction(
    async (tx) => {
      // Serialize competing hold requests for this unit.
      // MySQL/InnoDB row locking is required.
      const lockedUnits = await tx.$queryRaw<{ id: string }[]>`
        SELECT id
        FROM InventoryUnit
        WHERE id = ${inventoryUnitId}
        FOR UPDATE
      `;

      if (lockedUnits.length === 0) {
        throw new Error("Inventory unit not found.");
      }

      const [eoi, unit] = await Promise.all([
        tx.eOI.findUnique({
          where: { id: eoiId },
          select: {
            id: true,
            projectId: true,
            status: true,
          },
        }),
        tx.inventoryUnit.findUnique({
          where: { id: inventoryUnitId },
          select: {
            id: true,
            projectId: true,
            status: true,
          },
        }),
      ]);

      if (!eoi) {
        throw new Error("EOI not found.");
      }

      if (!unit || unit.projectId !== eoi.projectId) {
        throw new Error(
          "The inventory unit does not belong to the EOI project.",
        );
      }

      if (
        eoi.status === EOIStatus.CANCELLED ||
        eoi.status === EOIStatus.ALLOTTED
      ) {
        throw new Error("This EOI cannot hold inventory.");
      }

      const now = new Date();

      // Expire old holds while the unit row is locked.
      await tx.inventoryHold.updateMany({
        where: {
          inventoryUnitId,
          status: InventoryHoldStatus.ACTIVE,
          expiresAt: { lte: now },
        },
        data: {
          status: InventoryHoldStatus.EXPIRED,
        },
      });

      // This implementation only creates timed holds for AVAILABLE units.
      if (unit.status !== UnitStatus.AVAILABLE) {
        throw new Error("This inventory unit is not available.");
      }

      const activeHold = await tx.inventoryHold.findFirst({
        where: {
          inventoryUnitId,
          status: InventoryHoldStatus.ACTIVE,
          expiresAt: { gt: now },
        },
        select: {
          id: true,
          eoiId: true,
          expiresAt: true,
        },
      });

      if (activeHold) {
        if (activeHold.eoiId === eoiId) {
          throw new Error(
            "This EOI already has an active hold on this unit.",
          );
        }

        throw new Error("This unit is currently held by another EOI.");
      }

      // Avoid creating a second active hold for the same EOI.
      const existingEoiHold = await tx.inventoryHold.findFirst({
        where: {
          eoiId,
          status: InventoryHoldStatus.ACTIVE,
          expiresAt: { gt: now },
        },
        select: { id: true },
      });

      if (existingEoiHold) {
        throw new Error(
          "This EOI already has an active inventory hold.",
        );
      }

      const expiresAt = new Date(
        now.getTime() + holdMinutes * 60 * 1000,
      );

      return tx.inventoryHold.create({
        data: {
          eoiId,
          inventoryUnitId,
          status: InventoryHoldStatus.ACTIVE,
          heldAt: now,
          expiresAt,
        },
      });
    },
    {
      isolationLevel: "ReadCommitted",
      maxWait: 5000,
      timeout: 10000,
    },
  );
}
