import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { getCurrentStaff } from "../../../../lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../lib/prisma";

export const instant = false;

export default async function MyEnquiriesPage() {
  await connection();

  const staff = await getCurrentStaff();
  if (!staff) redirect("/");

  const allEnquiries = await prisma.enquiry.findMany({
    where: { assignedStaffId: staff.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      projectId: true,
      enquiryNumber: true,
      status: true,
      source: true,
      createdAt: true,
      walkInForm: { select: { status: true } },
      customer: {
        select: {
          fullName: true,
          mobileNumber: true,
          residenceType: true,
        },
      },
      project: { select: { code: true, name: true } },
      _count: { select: { eois: true } },
    },
  });

  const projectIds = [...new Set(allEnquiries.map((enquiry) => enquiry.projectId))];
  const ownReadMap = await getEffectivePermissionMap(
    staff.id,
    "enquiry:read:own",
    projectIds,
  );
  const enquiries = allEnquiries.filter(
    (enquiry) => ownReadMap.get(enquiry.projectId) === true,
  );

  return (
    <main className="sales-dashboard manager-dashboard">
      <Link href="/sales" className="finance-back-link">← Sales overview</Link>
      <p className="sales-eyebrow">SALES WORKSPACE</p>
      <h1>My enquiries</h1>
      <p className="sales-subtitle">
        Track your assigned customers, open their enquiry details and complete their Walk-in Forms.
      </p>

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
              <div><dt>Source</dt><dd>{enquiry.source.replaceAll("_", " ")}</dd></div>
              <div><dt>EOIs</dt><dd>{enquiry._count.eois}</dd></div>
              <div><dt>Created</dt><dd>{enquiry.createdAt.toLocaleDateString("en-IN")}</dd></div>
            </dl>

            <div className="manager-list-actions">
              <Link href={`/sales/enquiries/${enquiry.id}`} className="sales-action-pill">
                Open enquiry →
              </Link>
              {enquiry.customer.residenceType ? (
                <Link
                  href={`/sales/enquiries/${enquiry.id}/walk-in`}
                  className="sales-action-pill sales-action-pill-secondary"
                >
                  {!enquiry.walkInForm
                    ? "Open Walk-in Form →"
                    : enquiry.walkInForm.status === "COMPLETED"
                      ? "View Walk-in Form →"
                      : "Continue Walk-in Form →"}
                </Link>
              ) : (
                <span className="field-hint">
                  Walk-in Form unavailable — customer residence type is missing
                </span>
              )}
            </div>
          </article>
        ))}
        {enquiries.length === 0 && (
          <section className="new-enquiry-empty">
            <strong>No assigned enquiries yet</strong>
            <p>Enquiries assigned to you will appear here.</p>
          </section>
        )}
      </div>
    </main>
  );
}
