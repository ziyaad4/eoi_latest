import Link from "next/link";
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
          code: true,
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

  if (!canReadTeam && !(canReadOwn && eoi.createdById === staff.id)) {
    notFound();
  }

  const reasons: string[] = [];
  if (eoi.status !== "ALLOTMENT_PENDING") {
    reasons.push(
      `EOI status is currently ${eoi.status.replaceAll("_", " ")}. Flat selection requires ALLOTMENT PENDING.`
    );
  }
  if (!canSelect) {
    reasons.push("Your role does not have unit selection/hold permission for this project.");
  }
  if (!hasAccess) {
    reasons.push("You do not currently have project access assigned for this project.");
  }
  if (eoi.project.status !== "ACTIVE") {
    reasons.push(`Project "${eoi.project.name}" is currently ${eoi.project.status.toLowerCase()}, not active.`);
  }

  if (reasons.length > 0) {
    return (
      <main className="sales-dashboard">
        <div className="walkin-topbar">
          <Link href={`/sales/eois/${eoi.id}`} className="finance-back-link" style={{ marginBottom: 0 }}>
            ← Back to EOI details
          </Link>
          <Link href="/sales/eois" className="sales-action-pill sales-action-pill-secondary">
            My EOIs →
          </Link>
        </div>

        <section className="enquiry-detail-card" style={{ marginTop: 14 }}>
          <div className="enquiry-detail-hero">
            <div>
              <p className="sales-eyebrow">FLAT SELECTION UNAVAILABLE</p>
              <h1 className="enquiry-detail-number">{eoi.eoiNumber}</h1>
              <p className="sales-subtitle">
                {eoi.customer.fullName} · {eoi.project.code} — {eoi.project.name}
              </p>
            </div>
            <span className="badge badge-warning">{eoi.status.replaceAll("_", " ")}</span>
          </div>

          <div className="alert alert-warning">
            <div>
              <strong>Flat selection cannot be opened yet</strong>
              <ul style={{ margin: "6px 0 0 18px", padding: 0 }}>
                {reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="enquiry-detail-actions">
            <Link href={`/sales/eois/${eoi.id}`} className="btn">
              Return to EOI
            </Link>
            <Link href="/sales/payments" className="btn btn-secondary">
              Review payment status
            </Link>
          </div>
        </section>
      </main>
    );
  }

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
