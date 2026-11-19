import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { EOIStatus, PaymentStatus } from "../../../generated/prisma/client";
import { getCurrentStaff } from "../../../lib/current-staff";
import { can } from "../../../lib/permissions";
import { prisma } from "../../../lib/prisma";
import StatusChip from "../../../components/StatusChip";

export const instant = false;

const money = (value: unknown) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value ?? 0));

export default async function FinanceDashboardPage() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!can(staff.roles, "payment:realise")) notFound();

  const realizedStatuses: EOIStatus[] = [EOIStatus.PAYMENT_REALIZED, EOIStatus.KYC_PENDING, EOIStatus.ALLOTMENT_PENDING, EOIStatus.ALLOTTED];

  const [payments, pendingCount, paidCount, failedCount, expiredCount, realizedAggregate] = await Promise.all([
    prisma.payment.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true, amountDue: true, amountPaid: true, status: true, instrumentType: true, createdAt: true,
        eoi: { select: { eoiNumber: true, status: true, customer: { select: { fullName: true } }, project: { select: { code: true, name: true } } } },
      },
    }),
    prisma.payment.count({ where: { status: PaymentStatus.PENDING, instrumentType: { not: null } } }),
    prisma.payment.count({ where: { status: PaymentStatus.PAID } }),
    prisma.payment.count({ where: { status: PaymentStatus.FAILED } }),
    prisma.payment.count({ where: { status: PaymentStatus.EXPIRED } }),
    prisma.payment.aggregate({
      where: { eoi: { status: { in: realizedStatuses } } },
      _sum: { amountPaid: true },
      _count: { id: true },
    }),
  ]);

  const awaitingOnlineReview = Math.max(0, paidCount - realizedAggregate._count.id);
  const reviewCount = pendingCount + awaitingOnlineReview;
  const failedTotal = failedCount + expiredCount;

  return (
    <main className="sales-dashboard finance-dashboard-v2">
      <header className="finance-dashboard-heading">
        <div>
          <p className="sales-eyebrow">FINANCE WORKSPACE</p>
          <h1>Good day, {staff.fullName.split(" ")[0]}</h1>
          <p className="sales-subtitle">Verify submitted payments, confirm realized funds and monitor exceptions across EOI records.</p>
        </div>
        <Link className="btn" href="/finance/payments">Open payment operations <span aria-hidden="true">→</span></Link>
      </header>

      <section className="finance-stat-grid" aria-label="Finance overview">
        <article>
          <span>Awaiting Finance review</span><strong>{reviewCount}</strong>
          <small>Offline submissions and captured online payments awaiting confirmation</small>
          <StatusChip status="PENDING" />
        </article>
        <article>
          <span>Realized payments</span><strong>{realizedAggregate._count.id}</strong>
          <small>EOI records marked as payment realized</small>
          <StatusChip status="PAYMENT_REALIZED" />
        </article>
        <article className="finance-stat-total">
          <span>Total realized amount</span><strong>{money(realizedAggregate._sum.amountPaid)}</strong>
          <small>Based on EOI payment-realized status</small>
        </article>
        <article>
          <span>Failed / expired</span><strong>{failedTotal}</strong>
          <small>Payment records requiring exception follow-up</small>
          <StatusChip status="FAILED" />
        </article>
      </section>

      <section className="finance-dashboard-section">
        <div className="finance-section-heading">
          <div><p className="sales-eyebrow">WORK QUEUE</p><h2>Recent payment activity</h2><p>Latest payment records, with the next action determined by their current status.</p></div>
          <Link href="/finance/payments">View all records <span aria-hidden="true">→</span></Link>
        </div>
        <div className="finance-recent-list">
          {payments.map((payment) => {
            const paymentRealized = realizedStatuses.includes(payment.eoi.status);
            const needsReview = !paymentRealized &&
              ((payment.status === PaymentStatus.PENDING && payment.instrumentType !== null) ||
               (payment.status === PaymentStatus.PAID && payment.instrumentType === null));
            return (
              <article className="finance-recent-card" key={payment.id}>
                <div className="finance-recent-main">
                  <span className="finance-record-label">{payment.instrumentType ? payment.instrumentType.replaceAll("_", " ") : "Online payment"}</span>
                  <h3>{payment.eoi.eoiNumber}</h3>
                  <p>{payment.eoi.customer.fullName} · {payment.eoi.project.code} — {payment.eoi.project.name}</p>
                </div>
                <div className="finance-recent-amount"><span>Amount recorded</span><strong>{money(payment.amountPaid)}</strong></div>
                <StatusChip status={paymentRealized ? payment.eoi.status : payment.status} />
                {needsReview && <Link className="btn btn-secondary" href="/finance/payments?view=review">Review payment</Link>}
              </article>
            );
          })}
          {payments.length === 0 && <div className="empty-state"><strong>No payment activity yet</strong><span>New payment records will appear here when customers submit payments.</span></div>}
        </div>
      </section>

      <section className="finance-dashboard-section finance-workflow-grid">
        <Link className="finance-workflow-card" href="/finance/payments?view=review"><span className="sales-eyebrow">ACTION REQUIRED</span><strong>Payment review</strong><small>{reviewCount} records awaiting Finance confirmation</small><span>Open queue →</span></Link>
        <Link className="finance-workflow-card" href="/finance/payments?view=realized"><span className="sales-eyebrow">CONFIRMED FUNDS</span><strong>Realized payments</strong><small>{realizedAggregate._count.id} realized EOI payments</small><span>View history →</span></Link>
        <Link className="finance-workflow-card" href="/finance/payments?view=failed"><span className="sales-eyebrow">EXCEPTIONS</span><strong>Failed / expired</strong><small>{failedTotal} failed or expired payment records</small><span>Review exceptions →</span></Link>
      </section>

      <aside className="finance-review-guidance">
        <span aria-hidden="true">i</span>
        <p><strong>Realisation matters.</strong> A gateway acknowledgement or cheque submission is not proof that funds have cleared. Confirm an offline instrument only after clearance. Current workflow records a single EOI payment and its realization; booking-stage collections and separate Offer-level payments are not represented in the current schema.</p>
      </aside>
    </main>
  );
}
