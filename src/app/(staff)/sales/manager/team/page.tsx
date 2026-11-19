import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { StaffRole } from "../../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../../lib/prisma";

export const instant = false;

export default async function SalesManagerTeamPage() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!staff.roles.includes(StaffRole.SALES_MANAGER)) notFound();

  const teamMembersRaw = await prisma.staffUser.findMany({
    where: { isActive: true, OR: [{ role: StaffRole.SALES_EXECUTIVE }, { additionalRoles: { some: { role: StaffRole.SALES_EXECUTIVE } } }] },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, phoneNumber: true },
  });

  const memberIds = teamMembersRaw.map((member) => member.id);
  const [allEnquiries, allEois] = await Promise.all([
    prisma.enquiry.findMany({
      where: { assignedStaffId: { in: memberIds } },
      select: { assignedStaffId: true, projectId: true },
    }),
    prisma.eOI.findMany({
      where: { createdById: { in: memberIds } },
      select: { createdById: true, projectId: true },
    }),
  ]);

  const projectIds = [...new Set([
    ...allEnquiries.map((enquiry) => enquiry.projectId),
    ...allEois.map((eoi) => eoi.projectId),
  ])];
  const [enquiryReadMap, eoiReadMap] = await Promise.all([
    getEffectivePermissionMap(staff.id, "enquiry:read:team", projectIds),
    getEffectivePermissionMap(staff.id, "eoi:read:team", projectIds),
  ]);

  const teamMembers = teamMembersRaw.map((member) => ({
    ...member,
    _count: {
      assignedEnquiries: allEnquiries.filter(
        (enquiry) => enquiryReadMap.get(enquiry.projectId) === true &&
          enquiry.assignedStaffId === member.id,
      ).length,
      createdEOIs: allEois.filter(
        (eoi) => eoiReadMap.get(eoi.projectId) === true &&
          eoi.createdById === member.id,
      ).length,
    },
  }));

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
