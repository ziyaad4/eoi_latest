import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ApprovalRequestStatus, EOIStatus, EnquiryStatus, StaffRole } from "../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../lib/prisma";

export const instant = false;

export default async function SalesManagerDashboardPage() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!staff.roles.includes(StaffRole.SALES_MANAGER)) notFound();

  const [allEnquiries, allEois, pendingApprovals] = await Promise.all([
    prisma.enquiry.findMany({
      select: { projectId: true, status: true },
    }),
    prisma.eOI.findMany({
      where: { status: { not: EOIStatus.CANCELLED } },
      select: { projectId: true, status: true },
    }),
    prisma.approvalRequest.count({
      where: { status: ApprovalRequestStatus.PENDING },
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

  const visibleEnquiries = allEnquiries.filter(
    (enquiry) => enquiryReadMap.get(enquiry.projectId) === true,
  );
  const visibleEois = allEois.filter(
    (eoi) => eoiReadMap.get(eoi.projectId) === true,
  );
  const totalEnquiries = visibleEnquiries.length;
  const openEnquiries = visibleEnquiries.filter(
    (item) => item.status !== EnquiryStatus.CLOSED,
  ).length;
  const totalEois = visibleEois.length;
  const paymentPendingEois = visibleEois.filter(
    (item) => item.status === EOIStatus.PAYMENT_PENDING,
  ).length;

  const cards = [
    { label: "Open enquiries", value: openEnquiries, detail: `${totalEnquiries} total enquiries`, href: "/sales/manager/enquiries" },
    { label: "Team EOIs", value: totalEois, detail: "Not including cancelled EOIs", href: "/sales/manager/eois" },
    { label: "Payment pending", value: paymentPendingEois, detail: "Awaiting payment review", href: "/sales/payments" },
    { label: "Pending approvals", value: pendingApprovals, detail: "Waiting for a manager decision", href: "/sales/manager/approvals" },
  ];

  return (
    <main className="sales-dashboard manager-dashboard">
      <div className="sales-page-heading">
        <div>
          <p className="sales-eyebrow">SALES MANAGER WORKSPACE</p>
          <h1>Welcome, {staff.fullName}</h1>
          <p className="sales-subtitle">Track team enquiries, EOIs, and payment progress.</p>
        </div>
        <span className="sales-role-badge">Sales Manager</span>
      </div>

      <section className="dashboard-grid manager-stats" aria-label="Team overview">
        {cards.map((card) => (
          <Link className="stat-card manager-stat-link" href={card.href} key={card.label}>
            <p>{card.label}</p>
            <strong>{card.value}</strong>
            <span>{card.detail}</span>
          </Link>
        ))}
      </section>

      <section className="sales-section">
        <div className="sales-section-heading">
          <h2>Team workflow</h2>
          <p>Open a team view or create a new enquiry.</p>
        </div>
        <div className="sales-workflow-grid">
          <article className="sales-workflow-card">
            <h3>My team</h3>
            <p>See active Sales Executives and their enquiry and EOI workload.</p>
            <Link className="sales-workflow-link" href="/sales/manager/team">View team →</Link>
          </article>
          <article className="sales-workflow-card">
            <h3>Team enquiries</h3>
            <p>Review customer enquiries and open their existing detail pages.</p>
            <Link className="sales-workflow-link" href="/sales/manager/enquiries">View enquiries →</Link>
          </article>
          <article className="sales-workflow-card">
            <h3>EOI pipeline</h3>
            <p>Monitor EOI status and payment information across the team.</p>
            <Link className="sales-workflow-link" href="/sales/manager/eois">View EOIs →</Link>
          </article>
          <article className="sales-workflow-card">
            <h3>New enquiry</h3>
            <p>Capture a customer enquiry for an active project.</p>
            <Link className="sales-workflow-link" href="/sales/enquiries/new">Create enquiry →</Link>
          </article>
          <article className="sales-workflow-card">
            <h3>Approval queue</h3>
            <p>Review requests from Sales Executives and record your decision.</p>
            <Link className="sales-workflow-link" href="/sales/manager/approvals">Review approvals →</Link>
          </article>
          <article className="sales-workflow-card">
            <h3>Request approval</h3>
            <p>Submit a request yourself and track the decision from another manager.</p>
            <Link className="sales-workflow-link" href="/sales/approvals">Make a request →</Link>
          </article>
          <article className="sales-workflow-card">
            <h3>Payments</h3>
            <p>Record cheque or demand draft details for a team EOI.</p>
            <Link className="sales-workflow-link" href="/sales/payments">Manage payments →</Link>
          </article>
        </div>
      </section>
    </main>
  );
}
