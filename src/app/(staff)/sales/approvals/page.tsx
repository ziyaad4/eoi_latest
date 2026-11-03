import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { ApprovalRequestType } from "../../../../generated/prisma/client";
import { approvalTypeLabels } from "../../../../lib/approval-rules";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";
import StatusChip from "../../../../components/StatusChip";
import { submitApprovalRequest } from "./actions";
export const instant = false;

export default async function SalesApprovalsPage({ searchParams }: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!can(staff.role, "approval:request")) redirect("/dashboard");
  const canReadTeam = can(staff.role, "enquiry:read:team");
  const canReadEoiTeam = can(staff.role, "eoi:read:team");
  const [params, enquiries, eois, requests] = await Promise.all([
    searchParams,
    prisma.enquiry.findMany({ where: canReadTeam ? undefined : { assignedStaffId: staff.id }, orderBy: { createdAt: "desc" }, select: { id: true, enquiryNumber: true, customer: { select: { fullName: true } } } }),
    prisma.eOI.findMany({ where: canReadEoiTeam ? undefined : { createdById: staff.id }, orderBy: { createdAt: "desc" }, select: { id: true, eoiNumber: true, customer: { select: { fullName: true } } } }),
    prisma.approvalRequest.findMany({ where: { requestedById: staff.id }, orderBy: { createdAt: "desc" }, take: 50, select: {
      id: true, type: true, status: true, title: true, details: true, requestedAmount: true, decisionNote: true, createdAt: true, decidedAt: true,
      decidedBy: { select: { fullName: true } }, enquiry: { select: { enquiryNumber: true } }, eoi: { select: { eoiNumber: true } },
    } }),
  ]);
  const errors: Record<string,string> = {
    "invalid-request": "Check the category, title, details and optional amount.",
    "invalid-context": "The selected enquiry or EOI is unavailable to your account.",
  };
  const pending = requests.filter(r => r.status === "PENDING").length;
  const approved = requests.filter(r => r.status === "APPROVED").length;
  const rejected = requests.filter(r => r.status === "REJECTED").length;
  return <main className="sales-dashboard approvals-page">
    <Link href={staff.role === "SALES_MANAGER" ? "/sales/manager" : "/sales"} className="finance-back-link">← Sales overview</Link>
    <header className="approvals-heading"><div><p className="sales-eyebrow">SALES WORKSPACE / TEAM DECISIONS</p><h1>Approval requests</h1><p className="sales-subtitle">Submit a request to your Sales Manager and track every decision in one place.</p></div><span className="approvals-heading-count">{requests.length} requests submitted</span></header>
    {params.success === "request-submitted" && <p role="status" className="alert alert-success">Your request was sent to the Sales Manager queue.</p>}
    {params.error && errors[params.error] && <p role="alert" className="alert alert-danger">{errors[params.error]}</p>}
    <section className="approval-metrics" aria-label="My approval request summary">
      <article><span>Pending</span><strong>{pending}</strong><small>Awaiting manager decision</small></article>
      <article><span>Approved</span><strong>{approved}</strong><small>Requests accepted</small></article>
      <article><span>Rejected</span><strong>{rejected}</strong><small>Review manager feedback</small></article>
    </section>
    <div className="approval-workspace-grid">
      <section className="approval-compose-card">
        <div className="approval-section-heading"><span className="approval-step-number">01</span><div><h2>New approval request</h2><p>Give your manager the context needed to make a decision.</p></div></div>
        <form action={submitApprovalRequest} className="approval-compose-form">
          <label htmlFor="approval-type">Request category <span>*</span><select id="approval-type" name="type" defaultValue={ApprovalRequestType.OTHER} required>{Object.values(ApprovalRequestType).map(type => <option key={type} value={type}>{approvalTypeLabels[type]}</option>)}</select></label>
          <label htmlFor="approval-title">Short summary <span>*</span><input id="approval-title" name="title" maxLength={191} required placeholder="e.g. Request for pricing exception" /></label>
          <label htmlFor="approval-details">What do you need approved? <span>*</span><textarea id="approval-details" name="details" rows={5} maxLength={5000} required placeholder="Explain the situation, reason and any relevant details..." /></label>
          <div className="approval-form-two-col">
            <label htmlFor="approval-amount">Amount <small>Optional</small><input id="approval-amount" name="requestedAmount" type="number" min="0.01" max="9999999999.99" step="0.01" placeholder="₹ 0.00" /></label>
            <label htmlFor="approval-context">Related record <small>Optional</small><select id="approval-context" name="context" defaultValue=""><option value="">No related record</option>{enquiries.map(e => <option key={`enquiry-${e.id}`} value={`enquiry:${e.id}`}>Enquiry {e.enquiryNumber} — {e.customer.fullName}</option>)}{eois.map(e => <option key={`eoi-${e.id}`} value={`eoi:${e.id}`}>EOI {e.eoiNumber} — {e.customer.fullName}</option>)}</select></label>
          </div>
          <div className="approval-submit-row"><p>Your request will be visible to the Sales Manager.</p><button type="submit" className="btn">Send for approval <span aria-hidden="true">→</span></button></div>
        </form>
      </section>
      <aside className="approval-guidance-card"><span className="approval-guidance-icon">✓</span><h2>What happens next?</h2><ol><li><strong>Submit your request</strong><span>Include a clear summary and supporting details.</span></li><li><strong>Manager review</strong><span>Your Sales Manager reviews the request in their approval queue.</span></li><li><strong>Decision and feedback</strong><span>You&apos;ll see the outcome and any note from the manager here.</span></li></ol></aside>
    </div>
    <section className="approval-history-section"><div className="approval-history-heading"><div><p className="sales-eyebrow">REQUEST ACTIVITY</p><h2>My requests</h2><p>Recent submissions and manager decisions.</p></div><span>{requests.length} total</span></div>
      <div className="approval-history-list">{requests.map(request => <article className="approval-history-card" key={request.id}>
        <div className="approval-history-top"><div><span className="approval-type-label">{approvalTypeLabels[request.type]}</span><h3>{request.title}</h3></div><StatusChip status={request.status}/></div>
        <p className="approval-history-details">{request.details}</p>
        <div className="approval-history-meta">{request.requestedAmount && <span><small>Amount</small><strong>₹{request.requestedAmount.toString()}</strong></span>}{(request.enquiry || request.eoi) && <span><small>Related record</small><strong>{request.enquiry?.enquiryNumber ?? request.eoi?.eoiNumber}</strong></span>}<span><small>Submitted</small><strong>{request.createdAt.toLocaleDateString("en-IN")}</strong></span>{request.decidedBy && <span><small>Decision by</small><strong>{request.decidedBy.fullName} · {request.decidedAt?.toLocaleDateString("en-IN")}</strong></span>}</div>
        {request.decisionNote && <div className="approval-decision-feedback"><strong>Manager feedback</strong><p>{request.decisionNote}</p></div>}
      </article>)}{requests.length === 0 && <div className="empty-state"><strong>No approval requests yet</strong><span>When you submit a request, its progress and manager feedback will appear here.</span></div>}</div>
    </section>
  </main>;
}
