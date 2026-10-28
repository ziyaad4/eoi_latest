
import { prisma } from "./prisma";
import {
  InventoryHoldStatus,
  UnitStatus,
} from "../generated/prisma/client";

export async function getInventoryAvailability(projectId: string) {
  if (!projectId.trim()) {
    throw new Error("Project ID is required.");
  }

  const now = new Date();

  const units = await prisma.inventoryUnit.findMany({
    where: { projectId },
    orderBy: [{ code: "asc" }],
    select: {
      id: true,
      code: true,
      floor: true,
      type: true,
      areaSqFt: true,
      status: true,
      tower: {
        select: {
          code: true,
          name: true,
        },
      },
      inventoryHolds: {
        where: {
          status: InventoryHoldStatus.ACTIVE,
          expiresAt: { gt: now },
        },
        orderBy: { expiresAt: "desc" },
        take: 1,
        select: {
          id: true,
          eoiId: true,
          heldAt: true,
          expiresAt: true,
        },
      },
    },
  });

  return units.map((unit) => {
    const activeHold = unit.inventoryHolds[0] ?? null;

    let availability:
      | "AVAILABLE"
      | "HELD"
      | "SOLD"
      | "UNAVAILABLE";

    if (unit.status === UnitStatus.SOLD) {
      availability = "SOLD";
    } else if (unit.status !== UnitStatus.AVAILABLE) {
      availability = "UNAVAILABLE";
    } else if (activeHold) {
      availability = "HELD";
    } else {
      availability = "AVAILABLE";
    }

    return {
      id: unit.id,
      code: unit.code,
      floor: unit.floor,
      type: unit.type,
      areaSqFt: unit.areaSqFt?.toString() ?? null,
      tower: unit.tower,
      status: unit.status,
      availability,
      hold: activeHold
        ? {
            id: activeHold.id,
            eoiId: activeHold.eoiId,
            heldAt: activeHold.heldAt,
            expiresAt: activeHold.expiresAt,
          }
        : null,
    };
  });
}
