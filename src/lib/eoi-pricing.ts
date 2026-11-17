
import type { Prisma } from "../generated/prisma/client";
import { prisma } from "./prisma";

type DbClient = typeof prisma | Prisma.TransactionClient;

export async function getActiveEoiPrice(
  db: DbClient,
  projectId: string,
  unitTypeId: string,
) {
  const unitType = await db.unitType.findFirst({
    where: {
      id: unitTypeId,
      projectId,
      active: true,
      project: {
        status: "ACTIVE",
      },
    },
    select: {
      id: true,
      name: true,
      eoiAmounts: {
        where: {
          status: "ACTIVE",
          currentForUnitTypeId: unitTypeId,
          amountPaise: {
            gt: 0n,
          },
        },
        select: {
          id: true,
          amountPaise: true,
          version: true,
        },
        take: 1,
      },
    },
  });

  const price = unitType?.eoiAmounts[0];

  if (!unitType || !price) {
    return null;
  }

  return {
    unitTypeId: unitType.id,
    unitTypeName: unitType.name,
    eoiAmountId: price.id,
    amountPaise: price.amountPaise,
    pricingVersion: price.version,
  };
}
