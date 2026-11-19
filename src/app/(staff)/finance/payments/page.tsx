import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { EOIStatus, PaymentStatus } from "../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";
import { deferFailedEoiPaymentForAllotment, realizePayment, resendPaymentReceipt } from "../actions";
import StatusChip from "../../../../components/StatusChip";

export const instant = false;

type View = "review" | "realized" | "failed" | "all";
const money = (value: unknown) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value ?? 0));

export default async function FinancePaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string; view?: string; q?: string }>;
}) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!can(staff.roles, "payment:realise")) notFound();

  const [params, payments] = await Promise.all([
    searchParams,
    prisma.payment.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true, amountDue: true, amountPaid: true, status: true,
        instrumentType: true, instrumentNumber: true, instrumentBank: true,
        instrumentDate: true, createdAt: true, paidAt: true,
        gatewayOrderId: true, gatewayPaymentId: true,
        eoi: { select: {
          id: true, eoiNumber: true, status: true,
          customer: { select: { fullName: true, mobileNumber: true, email: true } },
          project: { select: { name: true, code: true } },
        } },
      },
    }),
  ]);

  const deferredLogs = await prisma.auditLog.findMany({ where: { entityType: "EOI", action: "FINANCE_EOI_PAYMENT_DEFERRED" }, select: { entityId: true } });
  const deferredEoiIds = new Set(deferredLogs.map((log) => log.entityId));

  const view: View = ["review", "realized", "failed", "all"].includes(params.view ?? "")
    ? (params.view as View) : "review";
  const query = (params.q ?? "").trim().toLocaleLowerCase();

  const realizedStatuses: EOIStatus[] = [EOIStatus.PAYMENT_REALIZED, EOIStatus.KYC_PENDING, EOIStatus.ALLOTMENT_PENDING, EOIStatus.ALLOTTED];
  const isRealized = (payment: typeof payments[number]) =>
    realizedStatuses.includes(payment.eoi.status);
  const needsReview = (payment: typeof payments[number]) =>
    !isRealized(payment) &&
    ((payment.status === PaymentStatus.PENDING && payment.instrumentType !== null) ||
      (payment.status === PaymentStatus.PAID && payment.instrumentType === null));
  const isFailed = (payment: typeof payments[number]) =>
    payment.status === PaymentStatus.FAILED || payment.status === PaymentStatus.EXPIRED;

  const filteredPayments = payments.filter((payment) => {
    const matchesView = view === "review" ? needsReview(payment)
      : view === "realized" ? isRealized(payment)
      : view === "failed" ? isFailed(payment) : true;
    const haystack = [
      payment.eoi.eoiNumber, payment.eoi.customer.fullName, payment.eoi.customer.mobileNumber,
      payment.eoi.project.code, payment.eoi.project.name, payment.instrumentNumber,
      payment.gatewayOrderId, payment.gatewayPaymentId,
    ].filter(Boolean).join(" ").toLocaleLowerCase();
    return matchesView && (!query || haystack.includes(query));
  });

  const reviewCount = payments.filter(needsReview).length;
  const realizedPayments = payments.filter(isRealized);
  const failedCount = payments.filter(isFailed).length;
  const realizedTotal = realizedPayments.reduce((sum, payment) => sum + Number(payment.amountPaid), 0);

  const errors: Record<string, string> = {
    "payment-not-found": "That payment could not be found.",
    "deferral-details-required": "Enter a reason of at least 5 characters to defer this payment.",
    "deferral-payment-not-failed": "Only a failed EOI payment can be deferred.",
    "payment-not-pending": "That payment has already been reviewed or its status has changed.",
    "receipt-unavailable": "A receipt is available only for a payment marked as paid.",
    "receipt-no-email": "No email address is saved for this customer.",
    "receipt-email-not-configured": "Receipt email could not be sent because SMTP is not configured.",
    "receipt-send-failed": "Could not resend the receipt email. Check the server logs and SMTP settings.",
  };
  const labels: Record<View, string> = {
    review: "Payment review queue",
    realized: "Realized payments",
    failed: "Failed / expired payments",
    all: "All payment records",
  };

  return (
    <main className="sales-dashboard finance-review-page">
      <Link href="/finance" className="finance-back-link">← Finance overview</Link>
      <header className="finance-review-heading">
        <div><p className="sales-eyebrow">FINANCE WORKSPACE / PAYMENT OPERATIONS</p><h1>Payment operations</h1><p className="sales-subtitle">Review incoming payments, track realization and investigate failed or expired transactions.</p></div>
        <span className="finance-review-count">{reviewCount} awaiting review</span>
      </header>

      {params.success === "payment-realized" && <p role="status" className="alert alert-success">Payment marked as realized. The EOI has been updated.</p>}
      {params.success === "payment-deferred" && <p role="status" className="alert alert-success">Payment deferred for allotment-day consideration. It remains unrealised.</p>}
      {params.success === "receipt-resent" && <p role="status" className="alert alert-success">Receipt email sent successfully.</p>}
      {params.error && errors[params.error] && <p role="alert" className="alert alert-danger">{errors[params.error]}</p>}

      <section className="finance-review-stats" aria-label="Payment summary">
        <article><span>Awaiting review</span><strong>{reviewCount}</strong><small>Requires Finance confirmation</small></article>
        <article><span>Realized records</span><strong>{realizedPayments.length}</strong><small>{money(realizedTotal)} recorded as realized</small></article>
        <article><span>Failed / expired</span><strong>{failedCount}</strong><small>Requires follow-up outside this screen</small></article>
      </section>

      <section className="finance-all-payments" aria-labelledby="finance-all-title">
        <div className="finance-all-heading">
          <div><p className="sales-eyebrow">PAYMENT REGISTER</p><h2 id="finance-all-title">{labels[view]}</h2><p>Search by EOI, customer, mobile, project or transaction reference.</p></div>
          <div className="finance-all-actions"><span>{filteredPayments.length} records</span><a className="btn btn-secondary" href="/finance/payments/export">↓ Export CSV</a></div>
        </div>

        <nav className="finance-filter-tabs" aria-label="Payment views">
          <Link aria-current={view === "review" ? "page" : undefined} href="/finance/payments?view=review">Needs review <span>{reviewCount}</span></Link>
          <Link aria-current={view === "realized" ? "page" : undefined} href="/finance/payments?view=realized">Realized <span>{realizedPayments.length}</span></Link>
          <Link aria-current={view === "failed" ? "page" : undefined} href="/finance/payments?view=failed">Failed / expired <span>{failedCount}</span></Link>
          <Link aria-current={view === "all" ? "page" : undefined} href="/finance/payments?view=all">All records <span>{payments.length}</span></Link>
        </nav>

        <form className="finance-search-form" action="/finance/payments" method="get">
          <input type="hidden" name="view" value={view} />
          <label htmlFor="finance-payment-search">Search payments</label>
          <div><input id="finance-payment-search" name="q" type="search" defaultValue={params.q ?? ""} placeholder="EOI number, customer, mobile or transaction ID" /><button className="btn btn-secondary" type="submit">Search</button>{query && <Link className="btn btn-quiet" href={"/finance/payments?view=" + view}>Clear</Link>}</div>
        </form>

        <div className="finance-payment-queue">
          {filteredPayments.map((payment) => {
            const review = needsReview(payment);
            return (
              <article className="finance-payment-record" key={payment.id}>
                <div className="finance-payment-record-heading">
                  <div><span className="finance-record-label">{payment.instrumentType ? payment.instrumentType.replaceAll("_", " ") : "Online payment"}</span><h3>{payment.eoi.eoiNumber}</h3></div>
                  <StatusChip status={isRealized(payment) ? payment.eoi.status : payment.status} />
                </div>
                <div className="finance-payment-record-grid">
                  <div><span>Customer</span><strong>{payment.eoi.customer.fullName}</strong><small>{payment.eoi.customer.mobileNumber}</small><small>{payment.eoi.customer.email || "No email saved"}</small></div>
                  <div><span>Project</span><strong>{payment.eoi.project.code} — {payment.eoi.project.name}</strong></div>
                  <div><span>Amount due</span><strong>{money(payment.amountDue)}</strong></div>
                  <div><span>Amount recorded</span><strong>{money(payment.amountPaid)}</strong></div>
                  <div><span>Payment status</span><strong>{payment.status.replaceAll("_", " ")}</strong></div>
                  <div><span>Recorded</span><strong>{payment.createdAt.toLocaleDateString("en-IN")}</strong></div>
                </div>
                {payment.instrumentType && (
                  <div className="finance-instrument-panel">
                    <div><span>Instrument number</span><strong>{payment.instrumentNumber || "Not provided"}</strong></div>
                    <div><span>Bank</span><strong>{payment.instrumentBank || "Not provided"}</strong></div>
                    <div><span>Instrument date</span><strong>{payment.instrumentDate?.toLocaleDateString("en-IN") ?? "Not provided"}</strong></div>
                  </div>
                )}
                {(payment.gatewayOrderId || payment.gatewayPaymentId) && (
                  <div className="finance-transaction-refs">
                    {payment.gatewayOrderId && <span>Gateway order: <strong>{payment.gatewayOrderId}</strong></span>}
                    {payment.gatewayPaymentId && <span>Gateway payment: <strong>{payment.gatewayPaymentId}</strong></span>}
                  </div>
                )}
                <div className="finance-payment-record-footer">
                  <p>{review ? (payment.instrumentType ? "Confirm only after the cheque or demand draft has cleared." : "Gateway reports this payment as captured. Confirm the transaction before marking the EOI realized.") : isRealized(payment) ? "Realization is recorded against this EOI." : "This payment is failed or expired. The current data model does not provide a retry, bounce-clearance or inventory-release action here."}</p>
                  {review && <form action={realizePayment}><input type="hidden" name="paymentId" value={payment.id} /><button type="submit" className="btn">Confirm funds realized</button></form>}
                  {staff.role === "FINANCE" && payment.status === PaymentStatus.FAILED && !deferredEoiIds.has(payment.eoi.id) && <form action={deferFailedEoiPaymentForAllotment} style={{ display: "grid", gap: 8, width: "min(100%, 420px)" }}><input type="hidden" name="paymentId" value={payment.id} /><label>Defer to allotment day — reason<textarea name="reason" required minLength={5} maxLength={1000} rows={2} placeholder="Explain why Finance is allowing this failed payment to be considered on allotment day." /></label><button type="submit" className="btn btn-secondary">Mark deferred for allotment day</button></form>}
                  {deferredEoiIds.has(payment.eoi.id) && <strong>Deferred for allotment day · payment remains FAILED / unrealised</strong>}
                  {!review && payment.status === PaymentStatus.PAID && (
                    <form action={resendPaymentReceipt}>
                      <input type="hidden" name="paymentId" value={payment.id} />
                      <button type="submit" className="btn btn-secondary" disabled={!payment.eoi.customer.email}>
                        Resend receipt
                      </button>
                    </form>
                  )}
                </div>
              </article>
            );
          })}
          {filteredPayments.length === 0 && <div className="empty-state"><strong>No matching payment records</strong><span>{query ? "Try another search term or clear the search." : "There are no records in this view yet."}</span></div>}
        </div>
      </section>
    </main>
  );
}
