import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getBalancePaymentContext } from "@/src/lib/allotment/customer-booking";
import BookingPaymentClient from "../payment/BookingPaymentClient";
import styles from "../payment/Payment.module.css";

export const instant = false;

export default async function CustomerBalancePaymentPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{32,100}$/.test(token)) notFound();
  const context = await getBalancePaymentContext(token);
  if (!context) notFound();

  return (
    <main className={styles.page}>
      <header className={styles.header}><span className={styles.brandMark}>A</span><div><strong>Arvind SmartSpaces</strong><span>{context.projectName}</span></div></header>
      <div className={styles.progress}><span /><span /><span /></div>
      <div className={styles.stepLabel}>Balance payment · {context.offerNumber}</div>
      {BigInt(context.dueNowPaise) > 0n ? (
        <BookingPaymentClient
          token={token}
          offerNumber={context.offerNumber}
          projectName={context.projectName}
          customerEmail={context.customerEmail}
          dueNowPaise={context.dueNowPaise}
          totalAmountPaise={context.totalAmountPaise}
          eoiPrepaymentPaise={context.eoiPrepaymentPaise}
          successPath={`/c/${token}/result`}
        />
      ) : (
        <section className={styles.card}>
          <span className={styles.eyebrow}>BALANCE SETTLED</span>
          <h1>No balance is due</h1>
          <p>Your payments cover the current approved cost sheet.</p>
          <Link className={styles.primaryButton} href={`/c/${token}/result`}>View booking confirmation</Link>
        </section>
      )}
      <footer className={styles.footer}>Arvind SmartSpaces · Secure payment journey</footer>
    </main>
  );
}
