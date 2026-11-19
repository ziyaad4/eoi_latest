
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { hasProjectAccess } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";

import FlatSelectionClient from "./FlatSelectionClient";

export const instant = false;

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function FlatSelectionPage({
  params,
}: PageProps) {
  await connection();

  const { id } = await params;
  const staff = await getCurrentStaff();

  if (!staff) redirect("/");

  const eoi = await prisma.eOI.findUnique({
    where: { id },
    include: {
      customer: {
        select: { fullName: true },
      },
      project: {
        select: {
          name: true,
          status: true,
          towers: {
            select: { id: true, name: true },
            orderBy: { name: "asc" },
          },
        },
      },
      lines: {
        where: { status: "SELECTED" },
        select: { inventoryUnitId: true },
      },
    },
  });

  if (!eoi) notFound();

  const [canReadTeam, canReadOwn, canSelect, hasAccess] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "eoi:read:team",
      projectId: eoi.projectId,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "eoi:read:own",
      projectId: eoi.projectId,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "inventory:hold",
      projectId: eoi.projectId,
    }),
    hasProjectAccess(staff, eoi.projectId),
  ]);
  if (!canSelect || !hasAccess ||
      (!canReadTeam && !(canReadOwn && eoi.createdById === staff.id))) {
    notFound();
  }

  if (eoi.status !== "ALLOTMENT_PENDING") notFound();

  // Do not expose inactive projects through this workflow.
  if (eoi.project.status !== "ACTIVE") notFound();

  const flats = await prisma.inventoryUnit.findMany({
    where: { projectId: eoi.projectId },
    include: {
      tower: {
        select: { id: true, name: true },
      },
      inventoryHolds: {
        where: {
          status: "ACTIVE",
          expiresAt: { gt: new Date() },
        },
        select: { eoiId: true },
      },
    },
    orderBy: [
      { towerId: "asc" },
      { floor: "asc" },
      { code: "asc" },
    ],
  });

  const selectedUnitIds = eoi.lines
    .map((line) => line.inventoryUnitId)
    .filter((unitId): unitId is string => unitId !== null);

  const serializedFlats = flats.map((flat) => {
    const activeOtherHold = flat.inventoryHolds.some(
      (hold) => hold.eoiId !== eoi.id,
    );

    const available = flat.status === "AVAILABLE" && !activeOtherHold;

    let reason: string | null = null;

    if (flat.status !== "AVAILABLE") {
      reason = `Inventory status: ${flat.status}`;
    } else if (activeOtherHold) {
      reason = "Held for another EOI";
    }

    return {
      id: flat.id,
      code: flat.code,
      floor: flat.floor,
      type: flat.type,
      areaSqFt: flat.areaSqFt?.toString() ?? null,
      towerId: flat.towerId,
      towerName: flat.tower?.name ?? "Unassigned tower",
      status: flat.status,
      canSelect: available,
      reason,
    };
  });

  return (
    
<FlatSelectionClient
  eoiId={eoi.id}
  eoiNumber={eoi.eoiNumber}
  customerName={eoi.customer.fullName}
  projectName={eoi.project.name}
  towers={eoi.project.towers}
  flats={serializedFlats}
  selectedUnitIds={selectedUnitIds}
/>

  );
}
