"use server";

import { randomBytes } from "node:crypto";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { hasProjectAccess } from "@/src/lib/allotment/policy";
import { claimDiscussionHold } from "@/src/lib/allotment/inventory";
import { prisma } from "@/src/lib/prisma";
import { revalidatePath } from "next/cache";

export async function saveFlatSelection(
  eoiId: string,
  unitIds: string[],
) {
  const staff = await getCurrentStaff();

  if (!staff) {
    return { success: false, message: "Please log in first." };
  }

  if (!Array.isArray(unitIds) || unitIds.length === 0 || unitIds.length > 20) {
    return {
      success: false,
      message: "Select at least 1 flat (up to 20).",
    };
  }

  if (typeof eoiId !== "string" || !eoiId || eoiId.length > 191) {
    return { success: false, message: "Invalid EOI." };
  }

  const targetEoi = await prisma.eOI.findUnique({
    where: { id: eoiId },
    select: {
      id: true,
      eoiNumber: true,
      projectId: true,
      customerId: true,
      enquiryId: true,
      createdById: true,
      status: true,
    },
  });
  if (!targetEoi) {
    return { success: false, message: "EOI not found." };
  }

  const [canHold, canReadOwn, canReadTeam, hasAccess, canManageAllotment] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "inventory:hold",
      projectId: targetEoi.projectId,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "eoi:read:own",
      projectId: targetEoi.projectId,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "eoi:read:team",
      projectId: targetEoi.projectId,
    }),
    hasProjectAccess(staff, targetEoi.projectId),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "allotment:manage",
      projectId: targetEoi.projectId,
    }),
  ]);

  if (!canHold || !hasAccess ||
      (!canReadTeam && !(canReadOwn && targetEoi.createdById === staff.id))) {
    return {
      success: false,
      message: "You do not have permission to select flats for this EOI.",
    };
  }

  const uniqueUnitIds = [...new Set(unitIds)];

  try {
    await prisma.$transaction(async (tx) => {
      const eoi = await tx.eOI.findUnique({
        where: { id: eoiId },
        select: {
          id: true,
          projectId: true,
          status: true,
        },
      });

      if (!eoi) {
        throw new Error("EOI_NOT_FOUND");
      }
      if (eoi.status !== "ALLOTMENT_PENDING") {
        throw new Error("KYC_NOT_COMPLETED");
      }

      const units = await tx.inventoryUnit.findMany({
        where: {
          id: { in: uniqueUnitIds },
          projectId: eoi.projectId,
        },
        select: {
          id: true,
          status: true,
        },
      });

      if (units.length !== uniqueUnitIds.length) {
        throw new Error("INVALID_UNITS");
      }

      const now = new Date();

      for (const unit of units) {
        if (unit.status !== "AVAILABLE") {
          throw new Error("UNIT_UNAVAILABLE");
        }

        const conflictingHold = await tx.inventoryHold.findFirst({
          where: {
            inventoryUnitId: unit.id,
            status: "ACTIVE",
            expiresAt: { gt: now },
            eoiId: { not: eoi.id },
          },
          select: { id: true },
        });

        if (conflictingHold) {
          throw new Error("UNIT_HELD");
        }
      }

      await tx.eOILine.deleteMany({
        where: {
          eoiId: eoi.id,
          status: "SELECTED",
          inventoryUnitId: { notIn: uniqueUnitIds },
        },
      });

      for (const unitId of uniqueUnitIds) {
        await tx.eOILine.upsert({
          where: {
            eoiId_inventoryUnitId: {
              eoiId: eoi.id,
              inventoryUnitId: unitId,
            },
          },
          create: {
            eoiId: eoi.id,
            inventoryUnitId: unitId,
            status: "SELECTED",
            selectedAt: now,
          },
          update: {
            status: "SELECTED",
            selectedAt: now,
          },
        });
      }
    });

    const primaryUnitId = uniqueUnitIds[0];
    let redirectTo = `/sales/eois/${eoiId}?flatSelected=1`;

    if (canManageAllotment && primaryUnitId) {
      const offer = await prisma.$transaction(async (tx) => {
        const existingOffers = await tx.offer.findMany({
          where: { eoiId },
          orderBy: { revision: "desc" },
          select: { id: true, revision: true, workflowStage: true, status: true },
        });
        const active = existingOffers.find(
          (item) =>
            !["EXPIRED", "REJECTED", "WITHDRAWN"].includes(item.status) &&
            item.workflowStage !== "CLOSED_WON",
        );
        if (active) return active;

        const revision = (existingOffers[0]?.revision ?? 0) + 1;
        return tx.offer.create({
          data: {
            offerNumber: `OFR-${Date.now()}-${randomBytes(3).toString("hex").toUpperCase()}`,
            eoiId: targetEoi.id,
            enquiryId: targetEoi.enquiryId,
            customerId: targetEoi.customerId,
            projectId: targetEoi.projectId,
            revision,
            status: "DRAFT",
            baseAmount: "0.00",
            discountAmount: "0.00",
            finalAmount: "0.00",
            createdById: staff.id,
            workflowStage: "ENTRY",
          },
          select: { id: true, revision: true, workflowStage: true, status: true },
        });
      });

      try {
        await claimDiscussionHold({
          staff,
          offerId: offer.id,
          unitId: primaryUnitId,
        });
        revalidatePath(`/allotment/${offer.id}`);
        redirectTo = `/allotment/${offer.id}/cost-sheet`;
      } catch {
        redirectTo = `/allotment/${offer.id}`;
      }
    }

    revalidatePath(`/sales/eois/${eoiId}/flats`);
    revalidatePath(`/sales/eois/${eoiId}`);

    return {
      success: true,
      message: "Flat selection saved. Proceeding to next step...",
      redirectTo,
    };
  } catch (error) {
    const messages: Record<string, string> = {
      EOI_NOT_FOUND: "EOI not found.",
      INVALID_UNITS: "One or more flats do not belong to this project.",
      UNIT_UNAVAILABLE: "A selected flat is no longer available.",
      UNIT_HELD: "A selected flat is held for another EOI.",
      KYC_NOT_COMPLETED: "Complete PAN and Aadhaar KYC before selecting a flat.",
    };

    const key = error instanceof Error ? error.message : "";

    return {
      success: false,
      message: messages[key] ?? "Could not save the selection.",
    };
  }
}
