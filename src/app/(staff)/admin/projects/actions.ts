"use server";
import { UnitStatus } from "../../../../generated/prisma/client";
import { redirect } from "next/navigation";

import { ProjectStatus } from "../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { hasProjectAccess } from "@/src/lib/allotment/policy";
import { prisma } from "../../../../lib/prisma";
import { enqueueSalesforceProjectSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { triggerProjectInventoryUpdated } from "@/src/lib/realtime/pusher-server";

function isUniqueConstraintError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export async function createProject(formData: FormData) {
  const currentStaff = await getCurrentStaff();

  if (!currentStaff || !can(currentStaff.roles, "inventory:manage")) {
    throw new Error("You do not have permission to manage properties.");
  }

  const name = String(formData.get("name") || "").trim();
  const code = String(formData.get("code") || "").trim().toUpperCase();
  const status = String(formData.get("status") || "");

  if (!name || !code) {
    redirect("/admin/projects?error=missing-fields");
  }

  if (!Object.values(ProjectStatus).includes(status as ProjectStatus)) {
    redirect("/admin/projects?error=invalid-status");
  }

  const existingProject = await prisma.project.findUnique({
    where: { code },
    select: { id: true },
  });

  if (existingProject) {
    redirect("/admin/projects?error=code-exists");
  }

  try {
    await prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data: {
          name,
          code,
          status: status as ProjectStatus,
          allotmentSettings: { create: {} },
        },
        select: { id: true },
      });
      await enqueueSalesforceProjectSync(tx, project.id);
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      redirect("/admin/projects?error=code-exists");
    }

    throw error;
  }

  redirect("/admin/projects?success=property-created");
}
export async function createTower(formData: FormData) {
  const currentStaff = await getCurrentStaff();

  if (!currentStaff || !can(currentStaff.roles, "inventory:manage")) {
    throw new Error("You do not have permission to manage towers.");
  }

  const projectId = String(formData.get("projectId") || "");
  const name = String(formData.get("name") || "").trim();
  const code = String(formData.get("code") || "").trim().toUpperCase();

  if (!projectId || !name || !code) {
    redirect("/admin/projects?error=tower-missing-fields");
  }

  const property = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });

  if (!property) {
    redirect("/admin/projects?error=property-not-found");
  }

  const existingTower = await prisma.tower.findUnique({
    where: {
      projectId_code: {
        projectId,
        code,
      },
    },
    select: { id: true },
  });

  if (existingTower) {
    redirect("/admin/projects?error=tower-code-exists");
  }

  try {
    await prisma.tower.create({
      data: {
        projectId,
        name,
        code,
      },
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      redirect("/admin/projects?error=tower-code-exists");
    }

    throw error;
  }

  redirect("/admin/projects?success=tower-created");
}

export async function createInventoryUnit(formData: FormData) {
  const currentStaff = await getCurrentStaff();

  if (!currentStaff) {
    throw new Error("You must be signed in to manage inventory.");
  }

  const projectId = String(formData.get("projectId") ?? "").trim();
  const towerId = String(formData.get("towerId") ?? "").trim();
  const code = String(formData.get("code") ?? "")
    .trim()
    .toUpperCase();
  const type = String(formData.get("type") ?? "").trim();
  const floorValue = String(formData.get("floor") ?? "").trim();
  const areaValue = String(formData.get("areaSqFt") ?? "").trim();
  const priceValue = String(formData.get("price") ?? "").trim();
  const statusValue = String(formData.get("status") ?? "");

  if (!projectId || !code || !type) {
    redirect("/admin/projects?error=unit-missing-fields");
  }

  const floor = floorValue === "" ? null : Number(floorValue);
  const areaSqFt = areaValue === "" ? null : Number(areaValue);
  const price = Number(priceValue);

  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(priceValue) || !Number.isFinite(price) || price <= 0) {
    redirect("/admin/projects?error=unit-invalid-price");
  }

  if (floor !== null && !Number.isInteger(floor)) {
    redirect("/admin/projects?error=unit-invalid-floor");
  }

  if (
    areaSqFt !== null &&
    (!Number.isFinite(areaSqFt) || areaSqFt <= 0)
  ) {
    redirect("/admin/projects?error=unit-invalid-area");
  }

  if (!Object.values(UnitStatus).includes(statusValue as UnitStatus)) {
    redirect("/admin/projects?error=unit-invalid-status");
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });

  if (!project) {
    redirect("/admin/projects?error=property-not-found");
  }

  const [canManageInventory, hasAccess] = await Promise.all([
    hasEffectivePermission({
      staffId: currentStaff.id,
      permission: "inventory:manage",
      projectId,
    }),
    hasProjectAccess(currentStaff, projectId, true),
  ]);
  if (!canManageInventory || !hasAccess) {
    throw new Error("You do not have inventory management access to this project.");
  }

  if (towerId) {
    const tower = await prisma.tower.findFirst({
      where: { id: towerId, projectId },
      select: { id: true },
    });

    if (!tower) {
      redirect("/admin/projects?error=unit-invalid-tower");
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.inventoryUnit.create({
        data: {
          projectId,
          towerId: towerId || null,
          code,
          type,
          floor,
          areaSqFt,
          price: price.toFixed(2),
          status: statusValue as UnitStatus,
        },
      });
      await enqueueSalesforceProjectSync(tx, projectId);
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      redirect("/admin/projects?error=unit-code-exists");
    }

    throw error;
  }

  redirect("/admin/projects?success=unit-created");
}

export async function updateInventoryUnit(formData: FormData) {
  const currentStaff = await getCurrentStaff();

  if (!currentStaff) {
    throw new Error("You must be signed in to manage inventory.");
  }

  const id = String(formData.get("id") ?? "").trim();
  const projectId = String(formData.get("projectId") ?? "").trim();
  const towerId = String(formData.get("towerId") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  const type = String(formData.get("type") ?? "").trim();
  const floorValue = String(formData.get("floor") ?? "").trim();
  const areaValue = String(formData.get("areaSqFt") ?? "").trim();
  const priceValue = String(formData.get("price") ?? "").trim();
  const statusValue = String(formData.get("status") ?? "");

  if (!id || !projectId || !code || !type) {
    redirect("/admin/projects?error=unit-missing-fields");
  }

  const floor = floorValue === "" ? null : Number(floorValue);
  const areaSqFt = areaValue === "" ? null : Number(areaValue);
  const price = Number(priceValue);

  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(priceValue) || !Number.isFinite(price) || price <= 0) {
    redirect("/admin/projects?error=unit-invalid-price");
  }

  if (floor !== null && !Number.isInteger(floor)) {
    redirect("/admin/projects?error=unit-invalid-floor");
  }

  if (
    areaSqFt !== null &&
    (!Number.isFinite(areaSqFt) || areaSqFt <= 0)
  ) {
    redirect("/admin/projects?error=unit-invalid-area");
  }

  if (!Object.values(UnitStatus).includes(statusValue as UnitStatus)) {
    redirect("/admin/projects?error=unit-invalid-status");
  }

  const existingUnit = await prisma.inventoryUnit.findUnique({
    where: { id },
    select: { id: true, projectId: true },
  });

  if (!existingUnit) {
    redirect("/admin/projects?error=unit-not-found");
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });

  if (!project) {
    redirect("/admin/projects?error=property-not-found");
  }

  const [canManageSource, hasSourceAccess, canManageTarget, hasTargetAccess] = await Promise.all([
    hasEffectivePermission({
      staffId: currentStaff.id,
      permission: "inventory:manage",
      projectId: existingUnit.projectId,
    }),
    hasProjectAccess(currentStaff, existingUnit.projectId, true),
    hasEffectivePermission({
      staffId: currentStaff.id,
      permission: "inventory:manage",
      projectId,
    }),
    hasProjectAccess(currentStaff, projectId, true),
  ]);
  if (!canManageSource || !hasSourceAccess || !canManageTarget || !hasTargetAccess) {
    throw new Error("You do not have inventory management access to both projects.");
  }

  if (towerId) {
    const tower = await prisma.tower.findFirst({
      where: { id: towerId, projectId },
      select: { id: true },
    });

    if (!tower) {
      redirect("/admin/projects?error=unit-invalid-tower");
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.inventoryUnit.update({
        where: { id },
        data: {
          projectId,
          towerId: towerId || null,
          code,
          type,
          floor,
          areaSqFt,
          price: price.toFixed(2),
          status: statusValue as UnitStatus,
          version: { increment: 1 },
        },
      });
      if (statusValue === UnitStatus.AVAILABLE) {
        await tx.inventoryHold.updateMany({
          where: { inventoryUnitId: id, status: "ACTIVE" },
          data: { status: "RELEASED", releasedAt: new Date() },
        });
        await tx.offer.updateMany({
          where: { inventoryUnitId: id, workflowStage: { not: "CLOSED_WON" } },
          data: { inventoryUnitId: null, workflowStage: "ENTRY" },
        });
      }
      await enqueueSalesforceProjectSync(tx, existingUnit.projectId);
      if (projectId !== existingUnit.projectId) {
        await enqueueSalesforceProjectSync(tx, projectId);
      }
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      redirect("/admin/projects?error=unit-code-exists");
    }

    throw error;
  }

  await triggerProjectInventoryUpdated(existingUnit.projectId, "UNIT_UPDATED");
  if (projectId !== existingUnit.projectId) {
    await triggerProjectInventoryUpdated(projectId, "UNIT_UPDATED");
  }
  redirect("/admin/projects?success=unit-updated");
}

export async function deleteInventoryUnit(formData: FormData) {
  const currentStaff = await getCurrentStaff();

  if (!currentStaff || !can(currentStaff.roles, "inventory:manage")) {
    throw new Error("You do not have permission to manage inventory units.");
  }

  const id = String(formData.get("id") || "").trim();
  if (!id) {
    redirect("/admin/projects?error=unit-not-found");
  }

  const unit = await prisma.inventoryUnit.findUnique({
    where: { id },
    select: {
      id: true,
      projectId: true,
      status: true,
      _count: {
        select: {
          eoiLines: true,
          inventoryHolds: true,
          offers: true,
        },
      },
    },
  });

  if (!unit) {
    redirect("/admin/projects?error=unit-not-found");
  }

  const [canManage, hasAccess] = await Promise.all([
    hasEffectivePermission({
      staffId: currentStaff.id,
      permission: "inventory:manage",
      projectId: unit.projectId,
    }),
    hasProjectAccess(currentStaff, unit.projectId, true),
  ]);

  if (!canManage || !hasAccess) {
    throw new Error("You do not have inventory management access to this project.");
  }

  if (
    unit.status !== "AVAILABLE" ||
    unit._count.eoiLines > 0 ||
    unit._count.inventoryHolds > 0 ||
    unit._count.offers > 0
  ) {
    redirect("/admin/projects?error=unit-has-references");
  }

  await prisma.$transaction(async (tx) => {
    await tx.inventoryUnit.delete({ where: { id: unit.id } });
    await enqueueSalesforceProjectSync(tx, unit.projectId);
  });

  await triggerProjectInventoryUpdated(unit.projectId, "UNIT_DELETED");
  redirect("/admin/projects?success=unit-deleted");
}
