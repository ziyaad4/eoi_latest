import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { EOIStatus, StaffRole } from "../../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../../lib/prisma";

export const instant = false;

export default async function TeamEoisPage() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!staff.roles.includes(StaffRole.SALES_MANAGER)) notFound();

  const allEois = await prisma.eOI.findMany({
    where: { status: { not: EOIStatus.CANCELLED } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      projectId: true,
      eoiNumber: true,
      amount: true,
      status: true,
      createdAt: true,
      customer: { select: { fullName: true, mobileNumber: true } },
      project: { select: { code: true, name: true } },
      createdBy: { select: { fullName: true } },
      payment: { select: { status: true, instrumentType: true } },
      enquiryId: true,
    },
  });

  const projectIds = [...new Set(allEois.map((eoi) => eoi.projectId))];
  const teamReadMap = await getEffectivePermissionMap(
    staff.id,
    "eoi:read:team",
    projectIds,
  );
  const eois = allEois.filter((eoi) => teamReadMap.get(eoi.projectId) === true);

  return (
    <main className="sales-dashboard manager-dashboard">
      <Link href="/sales/manager" className="finance-back-link">← Manager overview</Link>
      <p className="sales-eyebrow">SALES MANAGER WORKSPACE</p>
      <h1>Team EOI pipeline</h1>
      <p className="sales-subtitle">Track team EOIs and their payment status.</p>

      <div className="manager-list">
        {eois.map((eoi) => (
          <article className="manager-list-card" key={eoi.id}>
            <div className="manager-list-heading">
              <div>
                <p className="manager-list-kicker">{eoi.eoiNumber}</p>
                <h2>{eoi.customer.fullName}</h2>
              </div>
              <span className="manager-status">{eoi.status.replaceAll("_", " ")}</span>
            </div>
            <dl>
              <div><dt>Mobile</dt><dd>{eoi.customer.mobileNumber}</dd></div>
              <div><dt>Project</dt><dd>{eoi.project.code} — {eoi.project.name}</dd></div>
              <div><dt>Amount</dt><dd>₹{eoi.amount?.toString() ?? "0.00"}</dd></div>
              <div><dt>Payment</dt><dd>{eoi.payment?.status ?? "Not recorded"}{eoi.payment?.instrumentType ? ` · ${eoi.payment.instrumentType.replaceAll("_", " ")}` : ""}</dd></div>
              <div><dt>Created by</dt><dd>{eoi.createdBy.fullName}</dd></div>
              <div><dt>Created</dt><dd>{eoi.createdAt.toLocaleDateString("en-IN")}</dd></div>
            </dl>
            {eoi.enquiryId && <Link href={`/sales/enquiries/${eoi.enquiryId}`} className="sales-workflow-link">Open enquiry →</Link>}
          </article>
        ))}
        {eois.length === 0 && <p>No team EOIs yet.</p>}
      </div>
    </main>
  );
}
