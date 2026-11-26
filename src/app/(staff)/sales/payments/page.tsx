import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { PaymentStatus } from "../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../lib/prisma";
import StatusChip from "../../../../components/StatusChip";
import FloatingAlertToast from "@/src/components/FloatingAlertToast";
import { generatePaymentLink, recordOfflinePayment } from "./actions";
import CopyPaymentLink from "./CopyPaymentLink";
import CopyRefButton from "./CopyRefButton";

const payableStatuses = new Set(["DRAFT", "SUBMITTED", "PAYMENT_PENDING"]);
export const instant = false;

function formatAmount(value: { toString(): string } | null | undefined) {
  if (value == null) return "₹0";
  const num = Number(value.toString());
  if (!Number.isFinite(num)) return `₹${value.toString()}`;
  return `₹${num.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export default async function SalesPaymentsPage({ searchParams }: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  const [params, allEois] = await Promise.all([
    searchParams,
    prisma.eOI.findMany({
      where: { status: { notIn: ["CANCELLED", "ALLOTTED"] } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, projectId: true, createdById: true,
        eoiNumber: true, amount: true, status: true, createdAt: true,
        customer: { select: { fullName: true, mobileNumber: true } },
        project: { select: { name: true, code: true } },
        payment: {
          select: {
            amountDue: true,
            amountPaid: true,
            status: true,
            paidAt: true,
            paymentLink: true,
            instrumentType: true,
            instrumentNumber: true,
            instrumentBank: true,
            instrumentDate: true,
          },
        },
      },
    }),
  ]);

  const projectIds = [...new Set(allEois.map((eoi) => eoi.projectId))];
  const [teamReadMap, ownReadMap, realiseMap, recordMap] = await Promise.all([
    getEffectivePermissionMap(staff.id, "eoi:read:team", projectIds),
    getEffectivePermissionMap(staff.id, "eoi:read:own", projectIds),
    getEffectivePermissionMap(staff.id, "payment:realise", projectIds),
    getEffectivePermissionMap(staff.id, "payment:record", projectIds),
  ]);

  const eois = allEois.flatMap((eoi) => {
    const canReadTeam = teamReadMap.get(eoi.projectId) ?? false;
    const canReadOwn = ownReadMap.get(eoi.projectId) ?? false;
    const canRealise = realiseMap.get(eoi.projectId) ?? false;
    const canRecord = recordMap.get(eoi.projectId) ?? false;
    const canView = canReadTeam || canRealise || (canReadOwn && eoi.createdById === staff.id);
    return canView ? [{ ...eoi, canRecord }] : [];
  });

  const errors: Record<string, string> = {
    "invalid-details": "Enter valid cheque or demand draft details.",
    "invalid-eoi": "Select a valid EOI.",
    "eoi-not-found": "That EOI could not be found or is not available to you.",
    "eoi-not-payable": "That EOI is no longer awaiting payment.",
    "payment-exists": "Payment details have already been recorded for this EOI.",
    "invalid-amount": "This EOI has no valid payment amount configured.",
  };
  const pending = eois.filter((e) => e.payment?.status !== PaymentStatus.PAID && payableStatuses.has(e.status)).length;
  const paid = eois.filter((e) => e.payment?.status === PaymentStatus.PAID).length;
  const awaiting = eois.filter((e) => !e.payment?.instrumentType && !e.payment?.paymentLink && e.payment?.status !== PaymentStatus.PAID).length;

  const toastMessage =
    params.success === "payment-recorded"
      ? "Payment details recorded for finance review."
      : params.success === "payment-link-created"
        ? "Payment link generated. It is available in the relevant EOI below."
        : params.error && errors[params.error]
          ? errors[params.error]
          : null;
  const toastVariant = params.success ? "success" : "error";

  return (
    <main className="sales-dashboard sales-payments-page">
      <FloatingAlertToast message={toastMessage} variant={toastVariant} />

      <div className="payments-topbar">
        <Link href="/sales" className="finance-back-link" style={{ marginBottom: 0 }}>← Sales workspace</Link>
        <Link href="/sales/eois" className="sales-action-pill sales-action-pill-secondary">View my EOIs →</Link>
      </div>

      <header className="payments-page-heading">
        <div>
          <p className="sales-eyebrow">SALES WORKSPACE / COLLECTIONS</p>
          <h1>Payments</h1>
          <p className="sales-subtitle">Create secure payment links and record cheque or demand draft details. Finance confirms offline receipts.</p>
        </div>
        <span className="badge badge-primary">{eois.length} EOIs</span>
      </header>

      <section className="payments-summary" aria-label="Payment summary">
        <article className="payments-kpi-card payments-kpi-primary">
          <span>EOIs in view</span>
          <strong>{eois.length}</strong>
          <small>Eligible records</small>
        </article>
        <article className="payments-kpi-card payments-kpi-warn">
          <span>Awaiting payment</span>
          <strong>{pending}</strong>
          <small>Payment action may be needed</small>
        </article>
        <article className="payments-kpi-card payments-kpi-ok">
          <span>Paid</span>
          <strong>{paid}</strong>
          <small>Payment confirmed</small>
        </article>
        <article className="payments-kpi-card payments-kpi-neutral">
          <span>Needs payment setup</span>
          <strong>{awaiting}</strong>
          <small>No link or instrument recorded</small>
        </article>
      </section>

      <div className="payments-list-heading">
        <div>
          <h2>EOI payment queue</h2>
          <p>Most recently created EOIs appear first.</p>
        </div>
        <span className="badge">{eois.length} records</span>
      </div>

      <section className="payments-queue" aria-label="EOI payments">
        {eois.map((eoi) => {
          const canRecord = eoi.canRecord;
          const isPayable = payableStatuses.has(eoi.status);
          const hasInstrument = Boolean(eoi.payment?.instrumentType);
          const isPaid = eoi.payment?.status === PaymentStatus.PAID;

          const eoiNum = Number(eoi.amount?.toString() ?? 0);
          const paidNum = Number(eoi.payment?.amountPaid?.toString() ?? 0);
          const targetNum = Number(
            (eoi.payment?.amountDue ?? eoi.amount)?.toString() ?? eoiNum,
          );
          const progressPercent =
            isPaid
              ? 100
              : targetNum > 0
                ? Math.min(100, Math.max(0, Math.round((paidNum / targetNum) * 100)))
                : 0;

          const realisedDateLabel = (eoi.payment?.paidAt ?? eoi.createdAt).toLocaleString(
            "en-IN",
            {
              day: "2-digit",
              month: "short",
              year: "numeric",
              hour: "numeric",
              minute: "2-digit",
              hour12: true,
            },
          );

          return (
            <article className="payment-work-item" key={eoi.id}>
              {/* Block 1: Customer Header + Status + Short Copyable EOI Ref */}
              <div className="payment-card-header">
                <div className="payment-customer-block">
                  <h3>{eoi.customer.fullName}</h3>
                  <p className="payment-customer-mobile">{eoi.customer.mobileNumber}</p>
                  <CopyRefButton value={eoi.eoiNumber} />
                </div>
                <StatusChip status={isPaid ? "PAID" : (eoi.payment?.status ?? eoi.status)} />
              </div>

              {/* Block 2: Project | EOI amount | Created */}
              <div className="payment-meta-row">
                <div>
                  <span>Project</span>
                  <strong>{eoi.project.code}</strong>
                  <small>{eoi.project.name}</small>
                </div>
                <div>
                  <span>EOI amount</span>
                  <strong className="payment-amount">{formatAmount(eoi.amount)}</strong>
                </div>
                <div>
                  <span>Created</span>
                  <strong>
                    {eoi.createdAt.toLocaleDateString("en-IN", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })}
                  </strong>
                </div>
              </div>

              {/* Block 3: Received Progress Bar */}
              {isPaid && (
                <div className="payment-progress-block">
                  <div className="payment-progress-labels">
                    <span className="payment-progress-status">Received</span>
                    <span className="payment-progress-figures">
                      <strong>{formatAmount(eoi.payment!.amountPaid)}</strong> of{" "}
                      {formatAmount(eoi.payment?.amountDue ?? eoi.amount)}
                    </span>
                  </div>
                  <div
                    className="payment-progress-track"
                    role="progressbar"
                    aria-valuenow={progressPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Payment received progress"
                  >
                    <div
                      className="payment-progress-fill"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>
              )}

              {hasInstrument && (
                <div className="payment-instrument-note">
                  <strong>{eoi.payment!.instrumentType!.replaceAll("_", " ")}</strong>
                  <span>{eoi.payment!.instrumentNumber}</span>
                  <span>{eoi.payment!.instrumentBank}</span>
                  <span>{eoi.payment!.instrumentDate?.toLocaleDateString("en-IN")}</span>
                  <StatusChip status={eoi.payment?.status ?? "PENDING"} />
                </div>
              )}

              {!isPaid && eoi.payment?.paymentLink && <CopyPaymentLink url={eoi.payment.paymentLink} />}

              {!isPaid && !hasInstrument && canRecord && isPayable && (
                <div className="payment-actions-panel">
                  <form action={generatePaymentLink} className="payment-link-action">
                    <input type="hidden" name="eoiId" value={eoi.id} />
                    <button type="submit" className="btn">
                      {eoi.payment?.paymentLink ? "Regenerate link" : "Generate payment link"}
                    </button>
                  </form>

                  <details className="offline-payment-details">
                    <summary>Record cheque / demand draft</summary>
                    <form action={recordOfflinePayment} className="sales-payment-form payment-record-form">
                      <input type="hidden" name="eoiId" value={eoi.id} />
                      <label>
                        Instrument
                        <select name="instrumentType" defaultValue="CHEQUE">
                          <option value="CHEQUE">Cheque</option>
                          <option value="DEMAND_DRAFT">Demand draft</option>
                        </select>
                      </label>
                      <label>
                        Instrument number
                        <input name="instrumentNumber" maxLength={100} required placeholder="Enter number" />
                      </label>
                      <label>
                        Bank
                        <input name="instrumentBank" maxLength={191} required placeholder="Bank name" />
                      </label>
                      <label>
                        Instrument date
                        <input name="instrumentDate" type="date" required />
                      </label>
                      <button type="submit" className="btn">Save payment details</button>
                    </form>
                    <p className="payment-helper">
                      This records the instrument for finance review. It does not mark the payment as received.
                    </p>
                  </details>
                </div>
              )}

              {/* Block 4: Realised Note + Action Buttons */}
              {isPaid && (
                <div className="payment-card-footer">
                  <p className="payment-realised-caption">
                    Realised by <strong>Finance</strong> on {realisedDateLabel}
                  </p>
                  <div className="payment-card-buttons">
                    <Link href={`/sales/eois/${eoi.id}`} className="btn btn-secondary">
                      View receipt
                    </Link>
                    <Link href={`/sales/eois/${eoi.id}/flats`} className="btn">
                      Proceed to allotment
                    </Link>
                  </div>
                </div>
              )}

              {hasInstrument && !isPaid && (
                <div className="payment-card-footer">
                  <p className="payment-realised-caption">
                    Awaiting finance confirmation
                  </p>
                </div>
              )}

              {!canRecord && !eoi.payment?.paymentLink && !hasInstrument && !isPaid && (
                <div className="payment-card-footer">
                  <p className="payment-realised-caption">
                    Payment actions are managed by an authorised team member.
                  </p>
                </div>
              )}
            </article>
          );
        })}

        {eois.length === 0 && (
          <div className="empty-state">
            <strong>No EOIs need payment attention</strong>
            <span>When an eligible EOI is created, it will appear here.</span>
            <Link className="btn btn-secondary" href="/sales/eois">View EOIs</Link>
          </div>
        )}
      </section>
    </main>
  );
}
