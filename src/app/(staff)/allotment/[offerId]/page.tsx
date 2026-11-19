import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { hasProjectAccess } from "@/src/lib/allotment/policy";
import { expireProjectHolds } from "@/src/lib/allotment/inventory";
import { prisma } from "@/src/lib/prisma";
import AllotmentDashboardClient from "./AllotmentDashboardClient";

export const instant = false;

export default async function AllotmentDashboardPage({
  params,
}: {
  params: Promise<{ offerId: string }>;
}) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  const { offerId } = await params;
  const offer = await prisma.offer.findUnique({
    where: { id: offerId },
    select: {
      id: true,
      offerNumber: true,
      projectId: true,
      inventoryUnitId: true,
      status: true,
      workflowStage: true,
      finalAmount: true,
      customer: { select: { fullName: true, mobileNumber: true } },
      eoi: {
        select: {
          eoiNumber: true,
          payment: { select: { status: true } },
        },
      },
      project: {
        select: {
          name: true,
          status: true,
          allotmentSettings: {
            select: {
              inventoryOpen: true,
              discussionHoldMinutes: true,
              salesManagerHoldMaxMinutes: true,
              closedWonPercentBasisPoints: true,
            },
          },
        },
      },
    },
  });

  if (!offer || offer.project.status !== "ACTIVE") notFound();
  const [canManageAllotment, hasAccess] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "allotment:manage",
      projectId: offer.projectId,
    }),
    hasProjectAccess(staff, offer.projectId),
  ]);
  if (!canManageAllotment || !hasAccess) notFound();

  await expireProjectHolds(offer.projectId);
  const now = new Date();

  const units = await prisma.inventoryUnit.findMany({
    where: { projectId: offer.projectId },
    include: {
      tower: { select: { id: true, name: true } },
      inventoryHolds: {
        where: {
          status: "ACTIVE",
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        select: { id: true, offerId: true, holdType: true, expiresAt: true },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
    orderBy: [{ towerId: "asc" }, { floor: "asc" }, { code: "asc" }],
  });

  const inventory = units.map((unit) => {
    const hold = unit.inventoryHolds[0] ?? null;
    const status: "AVAILABLE" | "SOLD" | "HELD" | "MGMT_HOLD" | "SM_HOLD" = unit.status === "DISCUSSION_HOLD"
      ? "HELD"
      : unit.status === "MANAGEMENT_HOLD"
        ? "MGMT_HOLD"
        : unit.status === "SALES_MANAGER_HOLD"
          ? "SM_HOLD"
          : unit.status;
    return {
      id: unit.id,
      code: unit.code,
      towerName: unit.tower?.name ?? "Unassigned tower",
      towerId: unit.towerId,
      floor: unit.floor,
      type: unit.type,
      areaSqFt: unit.areaSqFt?.toString() ?? null,
      facing: unit.facing,
      price: unit.price?.toString() ?? null,
      status,
      version: unit.version,
      holdId: hold?.id ?? null,
      holdOfferId: hold?.offerId ?? null,
      holdType: hold?.holdType ?? null,
      expiresAt: hold?.expiresAt?.toISOString() ?? null,
      canSelect: Boolean(unit.price && Number(unit.price) > 0) && ((status === "AVAILABLE" && !hold) || hold?.offerId === offer.id),
    };
  });

  return (
    <AllotmentDashboardClient
      offer={{
        id: offer.id,
        offerNumber: offer.offerNumber,
        customerName: offer.customer.fullName,
        customerMobile: offer.customer.mobileNumber,
        projectName: offer.project.name,
        eoiNumber: offer.eoi?.eoiNumber ?? null,
        eoiPaid: offer.eoi?.payment?.status === "PAID",
        workflowStage: offer.workflowStage,
        finalAmount: offer.finalAmount.toString(),
        selectedUnitId: offer.inventoryUnitId,
        inventoryOpen: offer.project.allotmentSettings?.inventoryOpen ?? true,
        discussionHoldMinutes: offer.project.allotmentSettings?.discussionHoldMinutes ?? 30,
        salesManagerHoldMaxMinutes: offer.project.allotmentSettings?.salesManagerHoldMaxMinutes ?? 4320,
        closedWonPercentBasisPoints: offer.project.allotmentSettings?.closedWonPercentBasisPoints ?? 500,
      }}
      inventory={inventory}
    />
  );
}
