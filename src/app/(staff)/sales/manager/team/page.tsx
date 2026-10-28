import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { StaffRole } from "../../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { can } from "../../../../../lib/permissions";
import { prisma } from "../../../../../lib/prisma";

export const instant = false;

export default async function SalesManagerTeamPage() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (staff.role !== StaffRole.SALES_MANAGER || !can(staff.role, "enquiry:read:team")) notFound();

  const teamMembers = await prisma.staffUser.findMany({
    where: { role: StaffRole.SALES_EXECUTIVE, isActive: true },
    orderBy: { fullName: "asc" },
    select: {
      id: true,
      fullName: true,
      phoneNumber: true,
      _count: { select: { assignedEnquiries: true, createdEOIs: true } },
    },
  });

  return (
    <main className="sales-dashboard manager-dashboard">
      <Link href="/sales/manager" className="finance-back-link">← Manager overview</Link>
      <p className="sales-eyebrow">SALES MANAGER WORKSPACE</p>
      <h1>My team</h1>
      <p className="sales-subtitle">Active Sales Executives and their current workload.</p>

      <div className="manager-list">
        {teamMembers.map((member) => (
          <article className="manager-list-card" key={member.id}>
            <div className="manager-list-heading">
              <div>
                <p className="manager-list-kicker">SALES EXECUTIVE</p>
                <h2>{member.fullName}</h2>
              </div>
              <span className="manager-status">Active</span>
            </div>
            <dl>
              <div><dt>Mobile</dt><dd>{member.phoneNumber ?? "Not provided"}</dd></div>
              <div><dt>Assigned enquiries</dt><dd>{member._count.assignedEnquiries}</dd></div>
              <div><dt>Created EOIs</dt><dd>{member._count.createdEOIs}</dd></div>
            </dl>
            <Link href={`/sales/manager/enquiries?staffId=${encodeURIComponent(member.id)}`} className="sales-workflow-link">View enquiries →</Link>
          </article>
        ))}
        {teamMembers.length === 0 && <p>No active Sales Executives are on the team yet.</p>}
      </div>
    </main>
  );
}
