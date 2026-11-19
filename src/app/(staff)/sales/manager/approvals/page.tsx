import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { ApprovalRequestStatus, ApprovalRequestType } from "../../../../../generated/prisma/client";
import { approvalTypeLabels } from "../../../../../lib/approval-rules";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { can } from "../../../../../lib/permissions";
import { prisma } from "../../../../../lib/prisma";
import StatusChip from "../../../../../components/StatusChip";
import { decideApprovalRequest } from "./actions";
export const instant = false;

export default async function ManagerApprovalsPage({ searchParams }: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!can(staff.roles, "approval:decide")) notFound();
  const [params, requests] = await Promise.all([
    searchParams,
    prisma.approvalRequest.findMany({ where: { status: ApprovalRequestStatus.PENDING, type: { in: [ApprovalRequestType.DISCOUNT, ApprovalRequestType.EOI_CANCELLATION, ApprovalRequestType.REFUND, ApprovalRequestType.OTHER] } }, orderBy: { createdAt: "asc" }, select: {
      id: true, requestedById: true, type: true, title: true, details: true, requestedAmount: true, createdAt: true,
      requestedBy: { select: { fullName: true, role: true } }, enquiry: { select: { enquiryNumber: true } }, eoi: { select: { eoiNumber: true } },
    } }),
  ]);
  const errors: Record<string,string> = {
    "invalid-decision": "A rejection note is required. Add feedback and try again.",
    "already-decided": "This request is no longer pending or cannot be approved by its requester.",
  };
  return <main className="sales-dashboard manager-approvals-page">
    <Link href="/sales/manager" className="finance-back-link">← Manager overview</Link>
    <Link href="/approvals" className="finance-back-link">Allotment approval queue →</Link>
    <header className="approvals-heading"><div><p className="sales-eyebrow">SALES MANAGER WORKSPACE / TEAM DECISIONS</p><h1>Pending approval queue</h1><p className="sales-subtitle">Review requests from your team, then approve or return them with clear feedback.</p></div><span className="approvals-heading-count">{requests.length} awaiting review</span></header>
    {params.success && <p role="status" className="alert alert-success">Request {params.success.replaceAll("-", " ")} successfully.</p>}
    {params.error && errors[params.error] && <p role="alert" className="alert alert-danger">{errors[params.error]}</p>}
    <section className="approval-queue-summary"><div><span className="approval-queue-icon">◷</span><div><strong>{requests.length}</strong><span>Requests awaiting your decision</span></div></div><p>Requests are shown oldest first so earlier submissions receive attention.</p></section>
    <section className="manager-approval-queue" aria-label="Pending approval requests">
      {requests.map(request => <article className="manager-approval-card" key={request.id}>
        <div className="manager-approval-card-top"><div><span className="approval-type-label">{approvalTypeLabels[request.type]}</span><h2>{request.title}</h2></div><StatusChip status="PENDING"/></div>
        <div className="manager-approval-requester"><span className="manager-requester-avatar">{request.requestedBy.fullName.split(" ").map(n=>n[0]).slice(0,2).join("").toUpperCase()}</span><div><strong>{request.requestedBy.fullName}</strong><span>{request.requestedBy.role.replaceAll("_"," ")} · Submitted {request.createdAt.toLocaleString("en-IN")}</span></div></div>
        <p className="manager-approval-description">{request.details}</p>
        <div className="manager-approval-meta">{request.requestedAmount && <span><small>Requested amount</small><strong>₹{request.requestedAmount.toString()}</strong></span>}{(request.enquiry || request.eoi) && <span><small>Related record</small><strong>{request.enquiry?.enquiryNumber ?? request.eoi?.eoiNumber}</strong></span>}</div>
        {request.requestedById !== staff.id ? <form action={decideApprovalRequest} className="manager-decision-panel">
          <input type="hidden" name="requestId" value={request.id}/>
          <label htmlFor={`decision-note-${request.id}`}>Decision note <small>Required when rejecting</small><textarea id={`decision-note-${request.id}`} name="decisionNote" rows={2} maxLength={5000} placeholder="Add context or explain what needs to change..."/></label>
          <div className="manager-decision-actions"><p>Approving confirms this request. Rejection requires a note.</p><div><button type="submit" name="decision" value={ApprovalRequestStatus.REJECTED} className="btn btn-danger">Reject request</button><button type="submit" name="decision" value={ApprovalRequestStatus.APPROVED} className="btn">Approve request</button></div></div>
        </form> : <p className="manager-self-approval-note">You submitted this request, so you cannot approve it yourself.</p>}
      </article>)}
      {requests.length === 0 && <div className="empty-state"><strong>You&apos;re all caught up</strong><span>There are no pending approval requests at the moment.</span></div>}
    </section>
  </main>;
}
