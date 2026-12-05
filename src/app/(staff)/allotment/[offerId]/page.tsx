import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { hasProjectAccess } from "@/src/lib/allotment/policy";
import { acquireOrRenewDeskLock } from "@/src/lib/allotment/desk-lock";
import { expireProjectHolds } from "@/src/lib/allotment/inventory";
import { prisma } from "@/src/lib/prisma";
import AllotmentDashboardClient from "./AllotmentDashboardClient";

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
      costSheets: { where: { status: "APPROVED" }, take: 1, select: { id: true } },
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

  const [lock] = await Promise.all([
    acquireOrRenewDeskLock(offer.id, staff.id),
    expireProjectHolds(offer.projectId),
  ]);
  if (!lock.acquired) {
    return (
      <main style={{ maxWidth: 680, margin: "48px auto", padding: "0 20px" }}>
        <section
          style={{
            padding: 28,
            borderRadius: 18,
            border: "1px solid var(--color-border)",
            background: "var(--color-surface)",
            boxShadow: "var(--shadow)",
            display: "grid",
            gap: 14,
          }}
        >
          <p style={{ margin: 0, color: "var(--color-accent)", fontSize: 11, fontWeight: 700, letterSpacing: "0.12em" }}>
            ALLOTMENT DESK LOCKED
          </p>
          <h1 style={{ margin: 0, fontSize: 26 }}>
            {offer.customer.fullName} · {offer.offerNumber}
          </h1>
          <p style={{ margin: 0, color: "var(--color-text-muted)", lineHeight: 1.6 }}>
            This customer&apos;s allotment is currently open by <strong>{lock.heldByName}</strong>. Two staff members cannot open the same customer&apos;s allotment at the same time.
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 6 }}>
            <a href={`/allotment/${offer.id}`} className="btn">
              Try again
            </a>
            <a href="/allotment" className="btn btn-secondary">
              ← Back to Allotment Desk
            </a>
          </div>
        </section>
      </main>
    );
  }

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

  const activeOfferHold = inventory.find(
    (unit) => unit.id === offer.inventoryUnitId && unit.holdOfferId === offer.id && unit.holdId,
  );
  const selfExtendCount = activeOfferHold?.holdId
    ? await prisma.auditLog.count({
        where: {
          entityType: "InventoryHold",
          entityId: activeOfferHold.holdId,
          action: "DISCUSSION_HOLD_SELF_EXTENDED",
        },
      })
    : 0;

  return (
    <AllotmentDashboardClient
      offer={{
        id: offer.id,
        projectId: offer.projectId,
        offerNumber: offer.offerNumber,
        customerName: offer.customer.fullName,
        customerMobile: offer.customer.mobileNumber,
        projectName: offer.project.name,
        eoiNumber: offer.eoi?.eoiNumber ?? null,
        eoiPaid: offer.eoi?.payment?.status === "PAID",
        workflowStage: offer.workflowStage,
        finalAmount: offer.finalAmount.toString(),
        selectedUnitId: offer.inventoryUnitId,
        hasApprovedCostSheet: offer.costSheets.length > 0,
        selfExtendCount,
        inventoryOpen: offer.project.allotmentSettings?.inventoryOpen ?? true,
        discussionHoldMinutes: offer.project.allotmentSettings?.discussionHoldMinutes ?? 30,
        salesManagerHoldMaxMinutes: offer.project.allotmentSettings?.salesManagerHoldMaxMinutes ?? 4320,
        closedWonPercentBasisPoints: offer.project.allotmentSettings?.closedWonPercentBasisPoints ?? 500,
      }}
      inventory={inventory}
    />
  );
}
