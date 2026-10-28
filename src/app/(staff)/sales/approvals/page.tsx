import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { ApprovalRequestType } from "../../../../generated/prisma/client";
import { approvalTypeLabels } from "../../../../lib/approval-rules";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";
import { submitApprovalRequest } from "./actions";

export const instant = false;

export default async function SalesApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!can(staff.role, "approval:request")) redirect("/dashboard");

  const canReadTeam = can(staff.role, "enquiry:read:team");
  const canReadEoiTeam = can(staff.role, "eoi:read:team");
  const [params, enquiries, eois, requests] = await Promise.all([
    searchParams,
    prisma.enquiry.findMany({
      where: canReadTeam ? undefined : { assignedStaffId: staff.id },
      orderBy: { createdAt: "desc" },
      select: { id: true, enquiryNumber: true, customer: { select: { fullName: true } } },
    }),
    prisma.eOI.findMany({
      where: canReadEoiTeam ? undefined : { createdById: staff.id },
      orderBy: { createdAt: "desc" },
      select: { id: true, eoiNumber: true, customer: { select: { fullName: true } } },
    }),
    prisma.approvalRequest.findMany({
      where: { requestedById: staff.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        type: true,
        status: true,
        title: true,
        details: true,
        requestedAmount: true,
        decisionNote: true,
        createdAt: true,
        decidedAt: true,
        decidedBy: { select: { fullName: true } },
        enquiry: { select: { enquiryNumber: true } },
        eoi: { select: { eoiNumber: true } },
      },
    }),
  ]);

  const errors: Record<string, string> = {
    "invalid-request": "Check the category, title, details, and optional amount.",
    "invalid-context": "The selected enquiry or EOI is unavailable to your account.",
  };

  return (
    <main className="sales-dashboard manager-dashboard">
      <Link href={staff.role === "SALES_MANAGER" ? "/sales/manager" : "/sales"} className="finance-back-link">← Sales overview</Link>
      <p className="sales-eyebrow">SALES WORKSPACE</p>
      <h1>Approval requests</h1>
      <p className="sales-subtitle">Send a request to the Sales Manager queue and follow its decision here.</p>

      {params.success === "request-submitted" && <p role="status">Your request was sent to the Sales Manager queue.</p>}
      {params.error && errors[params.error] && <p role="alert">{errors[params.error]}</p>}

      <form action={submitApprovalRequest} className="approval-request-form">
        <h2>Request approval</h2>
        <label htmlFor="approval-type">Request type</label>
        <select id="approval-type" name="type" defaultValue={ApprovalRequestType.OTHER} required>
          {Object.values(ApprovalRequestType).map((type) => <option key={type} value={type}>{approvalTypeLabels[type]}</option>)}
        </select>

        <label htmlFor="approval-title">Short summary</label>
        <input id="approval-title" name="title" maxLength={191} required />

        <label htmlFor="approval-details">What do you need approved?</label>
        <textarea id="approval-details" name="details" rows={4} maxLength={5000} required />

        <label htmlFor="approval-amount">Amount, if relevant</label>
        <input id="approval-amount" name="requestedAmount" type="number" min="0.01" max="9999999999.99" step="0.01" />

        <label htmlFor="approval-context">Related enquiry or EOI (optional)</label>
        <select id="approval-context" name="context" defaultValue="">
          <option value="">No related record</option>
          {enquiries.map((enquiry) => <option key={`enquiry-${enquiry.id}`} value={`enquiry:${enquiry.id}`}>Enquiry {enquiry.enquiryNumber} — {enquiry.customer.fullName}</option>)}
          {eois.map((eoi) => <option key={`eoi-${eoi.id}`} value={`eoi:${eoi.id}`}>EOI {eoi.eoiNumber} — {eoi.customer.fullName}</option>)}
        </select>
        <button type="submit">Send to manager</button>
      </form>

      <section className="sales-section">
        <div className="sales-section-heading"><h2>My requests</h2><p>Recent requests and manager decisions.</p></div>
        <div className="manager-list">
          {requests.map((request) => (
            <article className="manager-list-card" key={request.id}>
              <div className="manager-list-heading">
                <div><p className="manager-list-kicker">{approvalTypeLabels[request.type]}</p><h2>{request.title}</h2></div>
                <span className={`manager-status approval-status-${request.status.toLowerCase()}`}>{request.status}</span>
              </div>
              <p>{request.details}</p>
              <dl>
                {request.requestedAmount && <div><dt>Amount</dt><dd>₹{request.requestedAmount.toString()}</dd></div>}
                {(request.enquiry || request.eoi) && <div><dt>Related record</dt><dd>{request.enquiry?.enquiryNumber ?? request.eoi?.eoiNumber}</dd></div>}
                <div><dt>Submitted</dt><dd>{request.createdAt.toLocaleDateString("en-IN")}</dd></div>
                {request.decidedBy && <div><dt>Decision by</dt><dd>{request.decidedBy.fullName} · {request.decidedAt?.toLocaleDateString("en-IN")}</dd></div>}
              </dl>
              {request.decisionNote && <p className="approval-decision-note"><strong>Manager note:</strong> {request.decisionNote}</p>}
            </article>
          ))}
          {requests.length === 0 && <p>You have not submitted any approval requests.</p>}
        </div>
      </section>
    </main>
  );
}
