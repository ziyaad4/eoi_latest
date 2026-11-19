import { redirect, notFound } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { requireProjectPermission } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";
import { recordOfflineOfferPaymentAction } from "./actions";
import BalancePaymentLinkButton from "./BalancePaymentLinkButton";
import styles from "./PaymentEntry.module.css";

export const instant = false;

function money(paise: bigint) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(paise) / 100);
}

export default async function OfferPaymentEntryPage({ params }: { params: Promise<{ offerId: string }> }) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  const { offerId } = await params;
  if (!staff.roles.includes("SALES_MANAGER") && !staff.roles.includes("ADMIN")) redirect("/dashboard");
  const offer = await prisma.offer.findUnique({
    where: { id: offerId },
    select: {
      id: true, offerNumber: true, workflowStage: true,
      projectId: true, project: { select: { name: true } },
      customer: { select: { fullName: true } },
      costSheets: { where: { status: "APPROVED" }, orderBy: { revision: "desc" }, take: 1, select: { id: true, totalAmountPaise: true, dueNowPaise: true } },
      bookingPayments: { orderBy: { createdAt: "desc" }, select: { id: true, amountPaise: true, method: true, status: true, instrumentNumber: true, createdAt: true } },
    },
  });
  if (!offer) notFound();
  await requireProjectPermission(staff, offer.projectId, "payment:record", { requireManage: true });
  const costSheet = offer.costSheets[0];
  if (!costSheet) notFound();
  const action = recordOfflineOfferPaymentAction.bind(null, offer.id);

  return (
    <main className={styles.page}>
      <header className={styles.heading}>
        <div><span className={styles.eyebrow}>ALLOTMENT / PAYMENTS</span><h1>Record offline payment</h1><p>{offer.customer.fullName} · {offer.project.name} · {offer.offerNumber}</p></div>
        <span className={styles.stage}>{offer.workflowStage.replaceAll("_", " ")}</span>
      </header>
      <section className={styles.card}>
        <h2>Payment details</h2>
        <p>Recording a cheque, draft or transfer acknowledges receipt only. Finance must verify and realise the payment before it counts toward Closed Won.</p>
        <form action={action} className={styles.form}>
          <label>Payment purpose<select name="purpose" defaultValue="BOOKING"><option value="BOOKING">Booking amount</option><option value="BALANCE">Balance payment</option></select></label>
          <label>Amount received (₹)<input name="amount" type="number" min="0.01" step="0.01" required /></label>
          <label>Payment method<select name="method" defaultValue="CHEQUE"><option value="CHEQUE">Cheque</option><option value="DEMAND_DRAFT">Demand draft</option><option value="BANK_TRANSFER">Bank transfer</option><option value="CASH">Cash</option><option value="UPI">UPI</option><option value="OTHER">Other</option></select></label>
          <label>Instrument / transaction number<input name="instrumentNumber" maxLength={191} /></label>
          <label>Instrument date<input name="instrumentDate" type="date" /></label>
          <label>Bank name<input name="bankName" maxLength={191} /></label>
          <label>Branch<input name="branch" maxLength={191} /></label>
          <label className={styles.full}>Remarks<textarea name="remarks" rows={3} maxLength={1000} /></label>
          <button className={styles.primaryButton}>Record payment for Finance verification</button>
        </form>
      </section>
      {offer.workflowStage === "CLOSED_WON" && (
        <section className={styles.card}>
          <h2>Balance payment</h2>
          <p>Issue a short-lived secure link for the outstanding balance. The customer can pay online without seeing inventory.</p>
          <BalancePaymentLinkButton offerId={offer.id} />
        </section>
      )}
      <section className={styles.card}>
        <h2>Payment history</h2>
        <div className={styles.tableWrap}><table><thead><tr><th>Recorded</th><th>Method</th><th>Instrument</th><th>Amount</th><th>Status</th></tr></thead><tbody>
          {offer.bookingPayments.map((payment) => <tr key={payment.id}><td>{payment.createdAt.toLocaleDateString("en-IN")}</td><td>{payment.method.replaceAll("_", " ")}</td><td>{payment.instrumentNumber ?? "—"}</td><td>{money(payment.amountPaise)}</td><td>{payment.status.replaceAll("_", " ")}</td></tr>)}
          {offer.bookingPayments.length === 0 && <tr><td colSpan={5}>No payments recorded yet.</td></tr>}
        </tbody></table></div>
      </section>
    </main>
  );
}
