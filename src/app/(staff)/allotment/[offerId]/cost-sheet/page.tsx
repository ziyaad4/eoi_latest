import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { hasProjectAccess } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";
import CreateBookingLinkButton from "./CreateBookingLinkButton";
import { createCostSheetAction } from "./actions";
import styles from "./CostSheet.module.css";

function money(paise: bigint) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(paise) / 100);
}

export default async function CostSheetPage({
  params,
  searchParams,
}: {
  params: Promise<{ offerId: string }>;
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  const { offerId } = await params;
  const [query, offer] = await Promise.all([
    searchParams,
    prisma.offer.findUnique({
      where: { id: offerId },
      select: {
        id: true,
        offerNumber: true,
        projectId: true,
        inventoryUnitId: true,
        workflowStage: true,
        customer: { select: { fullName: true, email: true } },
        project: {
          select: {
            name: true,
            allotmentSettings: {
              select: {
                defaultBookingPercentBasisPoints: true,
                belowThresholdPercentBasisPoints: true,
                autoProceedPercentBasisPoints: true,
              },
            },
          },
        },
        inventoryUnit: {
          select: { code: true, type: true, areaSqFt: true, price: true, tower: { select: { name: true } } },
        },
        eoi: { select: { payment: { select: { status: true, amountPaid: true } } } },
        costSheets: {
          orderBy: { revision: "desc" },
          take: 1,
          include: { lines: { orderBy: { sortOrder: "asc" } } },
        },
      },
    }),
  ]);

  if (!offer || !offer.inventoryUnit) notFound();
  const [canManageCostSheet, hasManagementAccess] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "cost-sheet:manage",
      projectId: offer.projectId,
    }),
    hasProjectAccess(staff, offer.projectId, true),
  ]);
  if (!canManageCostSheet || !hasManagementAccess) notFound();

  const [charges, discounts, plans] = await Promise.all([
    prisma.projectCharge.findMany({ where: { projectId: offer.projectId, isActive: true }, orderBy: { sortOrder: "asc" } }),
    prisma.discountOption.findMany({ where: { projectId: offer.projectId, isActive: true }, orderBy: { sortOrder: "asc" } }),
    prisma.projectPaymentPlan.findMany({ where: { projectId: offer.projectId, isActive: true }, orderBy: { sortOrder: "asc" } }),
  ]);

  const latest = offer.costSheets[0] ?? null;
  const defaultBookingPercent = (offer.project.allotmentSettings?.defaultBookingPercentBasisPoints ?? 1_000) / 100;
  const threshold = (offer.project.allotmentSettings?.belowThresholdPercentBasisPoints ?? 500) / 100;
  const autoProceed = (offer.project.allotmentSettings?.autoProceedPercentBasisPoints ?? 1_000) / 100;
  const eoiPrepayment = offer.eoi?.payment?.status === "PAID" ? Number(offer.eoi.payment.amountPaid) : 0;

  return (
    <main className={styles.page}>
      <div className={styles.topline}>
        <Link href={`/allotment/${offer.id}`}>← Back to Allotment Desk</Link>
        <span>{offer.offerNumber}</span>
      </div>
      <header className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>ALLOTMENT / COST SHEET</span>
          <h1>Booking cost sheet</h1>
          <p>{offer.customer.fullName} · {offer.project.name} · {offer.inventoryUnit.tower?.name ?? "Tower"} / {offer.inventoryUnit.code}</p>
        </div>
        <div className={styles.unitValue}><span>Unit price</span><strong>{money(BigInt(Math.round(Number(offer.inventoryUnit.price) * 100)))}</strong></div>
      </header>

      {query.error && <p className={styles.errorMessage} role="alert">{query.error}</p>}
      {query.success === "created" && <p className={styles.successMessage} role="status">Cost sheet created and approved under the project booking rule.</p>}
      {query.success === "approval-pending" && <p className={styles.warningMessage} role="status">Cost sheet submitted. A Site Head approval is required before the customer link can be issued.</p>}

      <div className={styles.layout}>
        <section className={styles.formCard}>
          <span className={styles.eyebrow}>PROJECT CONFIGURATION</span>
          <h2>Prepare a new revision</h2>
          <p>Charges, discounts and payment plans are loaded from this project’s configuration. The server recalculates every amount before saving.</p>
          <form action={createCostSheetAction.bind(null, offer.id)} className={styles.form}>
            <fieldset>
              <legend>Applicable discounts</legend>
              {discounts.length ? discounts.map((discount) => (
                <label className={styles.option} key={discount.id}>
                  <input type="checkbox" name="discountIds" value={discount.id} />
                  <span><strong>{discount.name}</strong><small>{discount.description || (discount.amountPaise ? money(discount.amountPaise) : `${(discount.percentBps ?? 0) / 100}%`)}</small></span>
                </label>
              )) : <p className={styles.emptyHint}>No active discounts configured for this project.</p>}
            </fieldset>

            <div className={styles.field}>
              <label htmlFor="promoCode">Promo code (optional)</label>
              <input id="promoCode" name="promoCode" maxLength={64} placeholder="Enter promo code" />
            </div>

            <div className={styles.field}>
              <label htmlFor="paymentPlanId">Payment plan</label>
              <select id="paymentPlanId" name="paymentPlanId" defaultValue="">
                <option value="">Select a payment plan</option>
                {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
              </select>
            </div>

            <div className={styles.field}>
              <label htmlFor="bookingPercent">Booking amount (%)</label>
              <input id="bookingPercent" name="bookingPercent" type="number" min="0.01" max="100" step="0.01" defaultValue={defaultBookingPercent} required />
              <small>Project default: {defaultBookingPercent}%</small>
            </div>

            <div className={styles.ruleMeter} aria-label={`Booking amount rules: below ${threshold}% needs approval, ${threshold}% to below ${autoProceed}% requires balance reminders, ${autoProceed}% and above proceeds automatically`}>
              <div className={styles.ruleLow}><strong>Below {threshold}%</strong><span>Site Head approval</span></div>
              <div className={styles.ruleMid}><strong>{threshold}%–below {autoProceed}%</strong><span>Allowed with balance reminders</span></div>
              <div className={styles.ruleHigh}><strong>{autoProceed}% and above</strong><span>Proceeds automatically</span></div>
            </div>

            <button className={styles.primaryButton} type="submit">Calculate and save cost sheet</button>
          </form>
        </section>

        <aside className={styles.quoteCard}>
          <div className={styles.quoteHeader}>
            <span className={styles.eyebrow}>ARVIND SMARTSPACES</span>
            <h2>Cost sheet summary</h2>
            <span>{offer.offerNumber}{latest ? ` · Revision ${latest.revision}` : ""}</span>
          </div>
          {latest ? (
            <>
              <div className={styles.lineItems}>
                {latest.lines
                  .filter((line) => line.code !== "EOI_PREPAYMENT")
                  .map((line) => (
                    <div className={styles.lineItem} key={line.id}>
                      <span>{line.label}</span>
                      <strong>{line.unitAmountPaise < 0n ? "−" : ""}{money(line.unitAmountPaise < 0n ? -line.unitAmountPaise : line.unitAmountPaise)}</strong>
                    </div>
                  ))}
              </div>
              <div className={styles.totalRow}><span>Agreement value</span><strong>{money(latest.totalAmountPaise)}</strong></div>
              <div className={styles.paymentSummary}>
                <div><span>Booking amount ({latest.bookingPercentBasisPoints / 100}%)</span><strong>{money(latest.bookingAmountPaise)}</strong></div>
                <div><span>Less EOI prepayment</span><strong>−{money(latest.eoiPrepaymentPaise)}</strong></div>
                <div className={styles.dueNow}><span>Due now</span><strong>{money(latest.dueNowPaise)}</strong></div>
              </div>
              <div className={styles.sheetStatus}>
                <span>Status</span>
                <strong>{latest.status.replaceAll("_", " ")}</strong>
              </div>
              {latest.status === "PENDING_APPROVAL" ? (
                <p className={styles.warningMessage}>Awaiting Site Head approval. Customer booking link is disabled until approved.</p>
              ) : latest.status === "APPROVED" ? (
                <>
                  <CreateBookingLinkButton offerId={offer.id} costSheetId={latest.id} />
                  <div className={styles.linkAction}>
                    <Link href={`/allotment/${offer.id}/payment`} className={styles.secondaryButton}>
                      Record offline payment
                    </Link>
                  </div>
                </>
              ) : null}
            </>
          ) : (
            <div className={styles.emptyQuote}>
              <span aria-hidden="true">₹</span>
              <strong>No cost sheet yet</strong>
              <p>Choose project charges, discounts and a booking percentage, then calculate the first revision.</p>
            </div>
          )}
          <div className={styles.quoteFootnote}>
            {charges.length} project charges configured · {eoiPrepayment > 0 ? `EOI prepayment of ${money(BigInt(Math.round(eoiPrepayment * 100)))} recognised` : "No realised EOI prepayment recognised"}
          </div>
        </aside>
      </div>
    </main>
  );
}
