"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";

const amountPattern = /^\d{1,10}(?:\.\d{1,2})?$/;

export async function updateProjectEoiAmount(formData: FormData) {
  const staff = await getCurrentStaff();

  if (!staff || !can(staff.roles, "settings:manage")) {
    throw new Error("You do not have permission to manage settings.");
  }

  const projectId = formData.get("projectId");
  const amount = formData.get("eoiAmount");

  if (
    typeof projectId !== "string" ||
    !projectId.trim() ||
    typeof amount !== "string" ||
    !amountPattern.test(amount)
  ) {
    redirect("/admin/settings?error=invalid-amount");
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });

  if (!project) {
    redirect("/admin/settings?error=project-not-found");
  }

  try {
    await prisma.project.update({
      where: { id: project.id },
      data: { eoiAmount: amount },
    });
  } catch (error) {
    console.error("Project EOI amount update failed:", error);
    redirect("/admin/settings?error=save-failed");
  }

  revalidatePath("/admin/settings");
  revalidatePath("/admin/projects");
  redirect("/admin/settings?success=eoi-amount");
}

export async function updateAllotmentReminderCadence(formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff || !can(staff.roles, "settings:manage")) throw new Error("You do not have permission to manage settings.");
  const projectId = String(formData.get("projectId") ?? "").trim();
  const days7 = Number(formData.get("days7"));
  const days3 = Number(formData.get("days3"));
  const hours24 = Number(formData.get("hours24"));
  if (!projectId || ![days7, days3, hours24].every((value) => Number.isInteger(value) && value >= 1 && value <= 2160) || !(days7 > days3 && days3 > hours24)) {
    redirect("/admin/settings?error=invalid-cadence");
  }
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
  if (!project) redirect("/admin/settings?error=project-not-found");
  await prisma.$transaction(async (tx) => {
    await tx.projectSettings.upsert({
      where: { projectId },
      create: { projectId, allotmentInvitationCadenceHours: { days7, days3, hours24 }, updatedById: staff.id },
      update: { allotmentInvitationCadenceHours: { days7, days3, hours24 }, updatedById: staff.id },
    });
    await tx.auditLog.create({
      data: { projectId, actorId: staff.id, action: "ALLOTMENT_REMINDER_CADENCE_UPDATED", entityType: "ProjectSettings", entityId: projectId, after: { days7, days3, hours24 } },
    });
  });
  revalidatePath("/admin/settings");
  redirect("/admin/settings?success=allotment-cadence");
}

export async function updateUnitTypeEoiAmount(formData: FormData) {
  const staff = await getCurrentStaff();

  if (!staff || !can(staff.roles, "settings:manage")) {
    throw new Error("You do not have permission to manage EOI pricing.");
  }

  const unitTypeId = String(formData.get("unitTypeId") ?? "").trim();
  const amountValue = String(formData.get("amount") ?? "").trim();

  if (
    !unitTypeId ||
    !/^[0-9]{1,10}(?:\.[0-9]{1,2})?$/.test(amountValue)
  ) {
    redirect("/admin/settings?error=invalid-unit-type-amount");
  }

  const [whole, fraction = ""] = amountValue.split(".");
  const amountPaise = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));

  if (amountPaise <= 0n) {
    redirect("/admin/settings?error=invalid-unit-type-amount");
  }

  const unitType = await prisma.unitType.findFirst({
    where: { id: unitTypeId, active: true, project: { status: "ACTIVE" } },
    select: { id: true, name: true, projectId: true, project: { select: { name: true } } },
  });

  if (!unitType) {
    redirect("/admin/settings?error=unit-type-not-found");
  }

  try {
    await prisma.$transaction(async (tx) => {
      const current = await tx.eoiAmount.findFirst({
        where: {
          unitTypeId: unitType.id,
          status: "ACTIVE",
          currentForUnitTypeId: unitType.id,
        },
        select: { id: true, amountPaise: true, version: true },
      });

      if (current?.amountPaise === amountPaise) {
        return;
      }

      const latest = await tx.eoiAmount.findFirst({
        where: { unitTypeId: unitType.id },
        orderBy: { version: "desc" },
        select: { version: true },
      });

      if (current) {
        await tx.eoiAmount.update({
          where: { id: current.id },
          data: { status: "SUPERSEDED", currentForUnitTypeId: null },
        });
      }

      const nextVersion = (latest?.version ?? 0) + 1;
      const now = new Date();

      await tx.eoiAmount.create({
        data: {
          projectId: unitType.projectId,
          unitTypeId: unitType.id,
          amountPaise,
          version: nextVersion,
          status: "ACTIVE",
          currentForUnitTypeId: unitType.id,
          effectiveFrom: now,
          createdById: staff.id,
          approvedById: staff.id,
          approvedAt: now,
        },
      });

      await tx.auditLog.create({
        data: {
          projectId: unitType.projectId,
          actorId: staff.id,
          action: "UNIT_TYPE_EOI_AMOUNT_UPDATED",
          entityType: "UnitType",
          entityId: unitType.id,
          ...(current
            ? {
                before: {
                  amountPaise: current.amountPaise.toString(),
                  version: current.version,
                },
              }
            : {}),
          after: { amountPaise: amountPaise.toString(), version: nextVersion },
        },
      });
    });
  } catch (error) {
    console.error("Unit Type EOI amount update failed:", error);
    redirect("/admin/settings?error=unit-type-save-failed");
  }

  revalidatePath("/admin/settings");
  revalidatePath("/sales/enquiries");
  redirect("/admin/settings?success=unit-type-eoi-amount");
}
