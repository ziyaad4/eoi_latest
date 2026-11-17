import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getBookingResultContext } from "@/src/lib/allotment/customer-booking";
import styles from "./Result.module.css";

export const instant = false;

function money(paise: string) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(paise) / 100);
}

export default async function CustomerBookingResultPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{32,100}$/.test(token)) notFound();
  const result = await getBookingResultContext(token);
  if (!result) notFound();
  const closedWon = result.workflowStage === "CLOSED_WON";
  const paidTotal = result.payments.reduce((sum, payment) => sum + BigInt(payment.amountPaise), 0n);

  return (
    <main className={styles.page}>
      <header className={styles.header}><span className={styles.brandMark}>A</span><div><strong>Arvind SmartSpaces</strong><span>{result.projectName}</span></div></header>
      <section className={styles.card}>
        <span className={closedWon ? styles.successIcon : styles.pendingIcon}>{closedWon ? "✓" : "✓"}</span>
        <span className={styles.eyebrow}>{closedWon ? "BOOKING CONFIRMED" : "PAYMENT RECEIVED"}</span>
        <h1>{closedWon ? "You’re all set" : "Thank you. We’ve received your payment."}</h1>
        <p>{closedWon
          ? "Your booking has crossed the project’s Closed Won payment threshold. Our team will guide you through the remaining allotment formalities."
          : "Your payment is recorded. Your Sales Manager will review the unit hold and confirm the next step."}</p>
        <div className={styles.reference}>
          <span>{result.eoiNumber ? "EOI number" : "Offer number"}</span>
          <strong>{result.eoiNumber ?? result.offerNumber}</strong>
          <small>{result.offerNumber} · {result.customerName}</small>
        </div>
        <div className={styles.details}>
          <div><span>Project</span><strong>{result.projectName}</strong></div>
          <div><span>Payment received</span><strong>{money(paidTotal.toString())}</strong></div>
          <div className={styles.dateBlock}><span>Allotment date</span><strong>{result.allotmentDate ? new Date(result.allotmentDate).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "To be confirmed"}</strong><small>{result.allotmentFormat === "VIDEO_CALL" ? "Video-call allotment" : result.allotmentFormat === "PHYSICAL" ? "In-person allotment" : "Your Sales Manager will share the schedule."}</small></div>
        </div>
        {result.salesManagerName && (
          <div className={styles.manager}>
            <span>YOUR SALES MANAGER</span>
            <strong>{result.salesManagerName}</strong>
            {result.salesManagerPhone && <a href={`tel:${result.salesManagerPhone}`}>{result.salesManagerPhone}</a>}
          </div>
        )}
        <Link className={styles.homeLink} href="/">Return to Arvind SmartSpaces</Link>
      </section>
      <footer className={styles.footer}>Arvind SmartSpaces · Thank you for choosing us.</footer>
    </main>
  );
}
