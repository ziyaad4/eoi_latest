import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ApprovalRequestStatus } from "../../../../../generated/prisma/client";
import { approvalTypeLabels } from "../../../../../lib/approval-rules";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { can } from "../../../../../lib/permissions";
import { prisma } from "../../../../../lib/prisma";
import { decideApprovalRequest } from "./actions";

export const instant = false;

export default async function ManagerApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!can(staff.role, "approval:decide")) notFound();

  const [params, requests] = await Promise.all([
    searchParams,
    prisma.approvalRequest.findMany({
      where: { status: ApprovalRequestStatus.PENDING },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        requestedById: true,
        type: true,
        title: true,
        details: true,
        requestedAmount: true,
        createdAt: true,
        requestedBy: { select: { fullName: true, role: true } },
        enquiry: { select: { enquiryNumber: true } },
        eoi: { select: { eoiNumber: true } },
      },
    }),
  ]);

  const errors: Record<string, string> = {
    "invalid-decision": "Add a rejection note and try again.",
    "already-decided": "This request is no longer pending or cannot be approved by its requester.",
  };

  return (
    <main className="sales-dashboard manager-dashboard">
      <Link href="/sales/manager" className="finance-back-link">← Manager overview</Link>
      <p className="sales-eyebrow">SALES MANAGER WORKSPACE</p>
      <h1>Pending approval queue</h1>
      <p className="sales-subtitle">Review team requests. A rejection note is required so the salesperson knows what to change.</p>

      {params.success && <p role="status">Request {params.success}.</p>}
      {params.error && errors[params.error] && <p role="alert">{errors[params.error]}</p>}

      <div className="manager-list">
        {requests.map((request) => (
          <article className="manager-list-card" key={request.id}>
            <div className="manager-list-heading">
              <div>
                <p className="manager-list-kicker">{approvalTypeLabels[request.type]} · {request.requestedBy.role.replaceAll("_", " ")}</p>
                <h2>{request.title}</h2>
              </div>
              <span className="manager-status approval-status-pending">PENDING</span>
            </div>
            <p className="approval-requester">Requested by {request.requestedBy.fullName} · {request.createdAt.toLocaleString("en-IN")}</p>
            <p>{request.details}</p>
            <dl>
              {request.requestedAmount && <div><dt>Amount</dt><dd>₹{request.requestedAmount.toString()}</dd></div>}
              {(request.enquiry || request.eoi) && <div><dt>Related record</dt><dd>{request.enquiry?.enquiryNumber ?? request.eoi?.eoiNumber}</dd></div>}
            </dl>

            {request.requestedById !== staff.id && (
              <form action={decideApprovalRequest} className="approval-decision-form">
                <input type="hidden" name="requestId" value={request.id} />
                <label htmlFor={`decision-note-${request.id}`}>Decision note</label>
                <textarea id={`decision-note-${request.id}`} name="decisionNote" rows={2} maxLength={5000} placeholder="Required when rejecting" />
                <div>
                  <button type="submit" name="decision" value={ApprovalRequestStatus.APPROVED}>Approve</button>
                  <button type="submit" name="decision" value={ApprovalRequestStatus.REJECTED} className="approval-reject-button">Reject</button>
                </div>
              </form>
            )}
            {request.requestedById === staff.id && <p className="approval-requester">You cannot approve your own request.</p>}
          </article>
        ))}
        {requests.length === 0 && <p>No approval requests have been submitted.</p>}
      </div>
    </main>
  );
}
