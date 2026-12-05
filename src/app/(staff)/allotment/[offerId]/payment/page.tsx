import { redirect, notFound } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { requireProjectPermission } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";
import { recordOfflineOfferPaymentAction } from "./actions";
import BalancePaymentLinkButton from "./BalancePaymentLinkButton";
import OfflinePaymentForm from "./OfflinePaymentForm";
import styles from "./PaymentEntry.module.css";

function money(paise: bigint) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(paise) / 100);
}

function paiseToRupeesInput(paise: bigint) {
  const safe = paise > 0n ? paise : 0n;
  return `${safe / 100n}.${String(safe % 100n).padStart(2, "0")}`;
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
  const committedBookingPaise = offer.bookingPayments
    .filter((payment) => ["ACKNOWLEDGED", "REALISED", "PENDING"].includes(payment.status))
    .reduce((sum, payment) => sum + payment.amountPaise, 0n);
  const bookingDuePaise = costSheet.dueNowPaise > committedBookingPaise
    ? costSheet.dueNowPaise - committedBookingPaise
    : 0n;
  const bookingAmountRupees = paiseToRupeesInput(bookingDuePaise);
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
        <OfflinePaymentForm action={action} bookingAmountRupees={bookingAmountRupees} />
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
