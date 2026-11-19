import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { StaffRole } from "../../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../../lib/prisma";

export const instant = false;

export default async function TeamEnquiriesPage({
  searchParams,
}: {
  searchParams: Promise<{ staffId?: string }>;
}) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!staff.roles.includes(StaffRole.SALES_MANAGER)) notFound();

  const { staffId } = await searchParams;
  const teamMember = staffId
    ? await prisma.staffUser.findFirst({
        where: { id: staffId, isActive: true, OR: [{ role: StaffRole.SALES_EXECUTIVE }, { additionalRoles: { some: { role: StaffRole.SALES_EXECUTIVE } } }] },
        select: { id: true, fullName: true },
      })
    : null;

  if (staffId && !teamMember) redirect("/sales/manager/team");

  const allEnquiries = await prisma.enquiry.findMany({
    where: teamMember ? { assignedStaffId: teamMember.id } : undefined,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      projectId: true,
      enquiryNumber: true,
      status: true,
      source: true,
      createdAt: true,
      customer: { select: { fullName: true, mobileNumber: true } },
      project: { select: { code: true, name: true } },
      assignedStaff: { select: { fullName: true } },
      _count: { select: { eois: true } },
    },
  });

  const projectIds = [...new Set(allEnquiries.map((enquiry) => enquiry.projectId))];
  const teamReadMap = await getEffectivePermissionMap(
    staff.id,
    "enquiry:read:team",
    projectIds,
  );
  const enquiries = allEnquiries.filter(
    (enquiry) => teamReadMap.get(enquiry.projectId) === true,
  );

  return (
    <main className="sales-dashboard manager-dashboard">
      <Link href={teamMember ? "/sales/manager/team" : "/sales/manager"} className="finance-back-link">← {teamMember ? "My team" : "Manager overview"}</Link>
      <p className="sales-eyebrow">SALES MANAGER WORKSPACE</p>
      <h1>{teamMember ? `${teamMember.fullName}'s enquiries` : "Team enquiries"}</h1>
      <p className="sales-subtitle">{teamMember ? "Review enquiries assigned to this Sales Executive." : "Review enquiry ownership and progress across the team."}</p>

      <div className="manager-list">
        {enquiries.map((enquiry) => (
          <article className="manager-list-card" key={enquiry.id}>
            <div className="manager-list-heading">
              <div>
                <p className="manager-list-kicker">{enquiry.enquiryNumber}</p>
                <h2>{enquiry.customer.fullName}</h2>
              </div>
              <span className="manager-status">{enquiry.status.replaceAll("_", " ")}</span>
            </div>
            <dl>
              <div><dt>Mobile</dt><dd>{enquiry.customer.mobileNumber}</dd></div>
              <div><dt>Project</dt><dd>{enquiry.project.code} — {enquiry.project.name}</dd></div>
              <div><dt>Assigned to</dt><dd>{enquiry.assignedStaff?.fullName ?? "Unassigned"}</dd></div>
              <div><dt>Source / EOIs</dt><dd>{enquiry.source.replaceAll("_", " ")} · {enquiry._count.eois}</dd></div>
              <div><dt>Created</dt><dd>{enquiry.createdAt.toLocaleDateString("en-IN")}</dd></div>
            </dl>
            <Link href={`/sales/enquiries/${enquiry.id}`} className="sales-workflow-link">Open enquiry →</Link>
          </article>
        ))}
        {enquiries.length === 0 && <p>No team enquiries yet.</p>}
      </div>
    </main>
  );
}
