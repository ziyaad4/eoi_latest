import Link from "next/link";
import { connection } from "next/server";
import { getBookingLinkContext } from "@/src/lib/allotment/customer-booking";
import BookingJourneyClient from "./BookingJourneyClient";
import styles from "./BookingJourney.module.css";

export const instant = false;

export default async function CustomerBookingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;
  const validFormat = /^[A-Za-z0-9_-]{32,100}$/.test(token);
  const context = validFormat ? await getBookingLinkContext(token) : null;

  if (!context) {
    return (
      <main className={styles.page}>
        <header className={styles.header}>
          <div className={styles.brandRow}>
            <span className={styles.brandMark}>A</span>
            <div>
              <strong>Arvind SmartSpaces</strong>
              <span>Booking Portal</span>
            </div>
          </div>
        </header>

        <div className={styles.content}>
          <section className={styles.task}>
            <span className={styles.eyebrow}>BOOKING LINK UNAVAILABLE</span>
            <h1>This booking link is no longer active</h1>
            <p>
              This link may have expired, already been used, or been replaced by a newer cost sheet revision.
            </p>
            <div className={styles.lockedField}>
              <span>Common reasons</span>
              <strong>A newer booking link or cost sheet revision was issued</strong>
              <small>Ask your Sales Manager to generate and share the latest booking link.</small>
            </div>
            <div className={styles.actions}>
              <Link href="/" className={styles.secondaryButton}>
                Return to home
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return <BookingJourneyClient token={token} context={context} />;
}
