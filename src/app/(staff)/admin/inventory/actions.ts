"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { prisma } from "../../../../lib/prisma";
import { enqueueSalesforceProjectSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { triggerProjectInventoryUpdated } from "@/src/lib/realtime/pusher-server";

function requiredText(form: FormData, key: string, maxLength: number) {
  const value = form.get(key);
  if (typeof value !== "string") throw new Error("INVALID_INPUT");
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLength) throw new Error("INVALID_INPUT");
  return trimmed;
}

async function requireAdmin() {
  const staff = await getCurrentStaff();
  if (!staff || staff.role !== "ADMIN") throw new Error("FORBIDDEN");
  return staff;
}

export async function createManagementHoldAction(projectId: string, unitId: string, form: FormData) {
  const staff = await requireAdmin();
  const reason = requiredText(form, "reason", 1000);
  if (!projectId || !unitId) throw new Error("INVALID_INPUT");

  await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM InventoryUnit WHERE id = ${unitId} AND projectId = ${projectId} FOR UPDATE
    `;
    if (locked.length !== 1) throw new Error("UNIT_NOT_FOUND");

    const unit = await tx.inventoryUnit.findUnique({
      where: { id: unitId },
      select: { id: true, projectId: true, code: true, status: true, version: true },
    });
    if (!unit || unit.projectId !== projectId) throw new Error("UNIT_NOT_FOUND");
    if (unit.status !== "AVAILABLE") throw new Error("UNIT_NOT_AVAILABLE");
    const activeHold = await tx.inventoryHold.findFirst({
      where: { inventoryUnitId: unit.id, status: "ACTIVE", OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      select: { id: true },
    });
    if (activeHold) throw new Error("UNIT_NOT_AVAILABLE");

    const changed = await tx.inventoryUnit.updateMany({
      where: { id: unit.id, projectId, status: "AVAILABLE", version: unit.version },
      data: { status: "MANAGEMENT_HOLD", version: { increment: 1 } },
    });
    if (changed.count !== 1) throw new Error("UNIT_NOT_AVAILABLE");

    const hold = await tx.inventoryHold.create({
      data: {
        inventoryUnitId: unit.id,
        holdType: "MANAGEMENT",
        status: "ACTIVE",
        heldAt: new Date(),
        expiresAt: null,
        requestedById: staff.id,
      },
      select: { id: true },
    });

    await enqueueSalesforceProjectSync(tx, projectId);

    await tx.auditLog.create({
      data: {
        projectId,
        actorId: staff.id,
        action: "MANAGEMENT_HOLD_CREATED",
        entityType: "InventoryHold",
        entityId: hold.id,
        before: { unitStatus: "AVAILABLE" },
        after: { inventoryUnitId: unit.id, unitCode: unit.code, holdType: "MANAGEMENT", reason, expiresAt: null },
      },
    });
  }, { isolationLevel: "Serializable" });

  await triggerProjectInventoryUpdated(projectId, "MANAGEMENT_HOLD_CREATED");
  revalidatePath("/admin/inventory");
  revalidatePath("/allotment");
}

export async function releaseManagementHoldAction(projectId: string, holdId: string, form: FormData) {
  const staff = await requireAdmin();
  const reason = requiredText(form, "reason", 1000);
  if (!projectId || !holdId) throw new Error("INVALID_INPUT");

  await prisma.$transaction(async (tx) => {
    const hold = await tx.inventoryHold.findUnique({
      where: { id: holdId },
      select: { id: true, inventoryUnitId: true, holdType: true, status: true, inventoryUnit: { select: { projectId: true, code: true, status: true, version: true } } },
    });
    if (!hold || hold.inventoryUnit.projectId !== projectId) throw new Error("HOLD_NOT_FOUND");
    if (hold.holdType !== "MANAGEMENT" || hold.status !== "ACTIVE" || hold.inventoryUnit.status !== "MANAGEMENT_HOLD") {
      throw new Error("HOLD_NOT_ACTIVE");
    }

    await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM InventoryUnit WHERE id = ${hold.inventoryUnitId} AND projectId = ${projectId} FOR UPDATE
    `;
    const changedHold = await tx.inventoryHold.updateMany({
      where: { id: hold.id, holdType: "MANAGEMENT", status: "ACTIVE" },
      data: { status: "RELEASED", releasedAt: new Date() },
    });
    if (changedHold.count !== 1) throw new Error("HOLD_NOT_ACTIVE");

    const changedUnit = await tx.inventoryUnit.updateMany({
      where: { id: hold.inventoryUnitId, projectId, status: "MANAGEMENT_HOLD", version: hold.inventoryUnit.version },
      data: { status: "AVAILABLE", version: { increment: 1 } },
    });
    if (changedUnit.count !== 1) throw new Error("UNIT_STATE_CHANGED");

    await enqueueSalesforceProjectSync(tx, projectId);

    await tx.auditLog.create({
      data: {
        projectId,
        actorId: staff.id,
        action: "MANAGEMENT_HOLD_RELEASED",
        entityType: "InventoryHold",
        entityId: hold.id,
        before: { unitStatus: "MANAGEMENT_HOLD" },
        after: { inventoryUnitId: hold.inventoryUnitId, unitCode: hold.inventoryUnit.code, reason },
      },
    });
  }, { isolationLevel: "Serializable" });

  await triggerProjectInventoryUpdated(projectId, "MANAGEMENT_HOLD_RELEASED");
  revalidatePath("/admin/inventory");
  revalidatePath("/allotment");
}
