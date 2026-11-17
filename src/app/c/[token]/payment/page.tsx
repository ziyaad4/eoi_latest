import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { getBookingLinkContext } from "@/src/lib/allotment/customer-booking";
import BookingPaymentClient from "./BookingPaymentClient";
import styles from "./Payment.module.css";

export const instant = false;

export default async function CustomerBookingPaymentPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{32,100}$/.test(token)) notFound();
  const context = await getBookingLinkContext(token);
  if (!context) notFound();
  if (!context.applicantsSaved) redirect(`/c/${token}`);
  if (!context.costSheet) notFound();

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.brandMark}>A</div>
        <div><strong>Arvind SmartSpaces</strong><span>{context.projectName}</span></div>
      </header>
      <div className={styles.progress}><span /><span /><span /></div>
      <div className={styles.stepLabel}>Step 3 · Booking payment</div>
      <BookingPaymentClient
        token={token}
        offerNumber={context.offerNumber}
        projectName={context.projectName}
        customerEmail={context.customerEmail}
        dueNowPaise={context.costSheet.dueNowPaise}
        totalAmountPaise={context.costSheet.totalAmountPaise}
        eoiPrepaymentPaise={context.costSheet.eoiPrepaymentPaise}
      />
      <footer className={styles.footer}>Arvind SmartSpaces · Secure booking journey</footer>
    </main>
  );
}
