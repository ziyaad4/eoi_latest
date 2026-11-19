import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { prisma } from "@/src/lib/prisma";
import { realiseOfferPaymentAction, markOfferPaymentBouncedAction, reconcileRealisedOfferAction } from "./actions";
import styles from "./FinanceAllotment.module.css";

export const instant = false;

function money(paise: bigint) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(paise) / 100);
}

export default async function FinanceAllotmentPaymentsPage() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!staff.roles.includes("FINANCE") && !staff.roles.includes("ADMIN")) redirect("/dashboard");

  const projectIds = staff.roles.includes("ADMIN") ? null : (await prisma.projectStaffAccess.findMany({
    where: { staffId: staff.id }, select: { projectId: true },
  })).map((item) => item.projectId);

  const where = {
    status: { in: ["ACKNOWLEDGED", "BOUNCED", "REALISED"] as ("ACKNOWLEDGED" | "BOUNCED" | "REALISED")[] },
    ...(projectIds ? { offer: { projectId: { in: projectIds } } } : {}),
  };
  const payments = projectIds && projectIds.length === 0 ? [] : await prisma.offerPayment.findMany({
    where,
    include: {
      enteredBy: { select: { fullName: true, role: true } },
      offer: {
        select: {
          id: true, offerNumber: true, workflowStage: true, project: { select: { name: true } },
          customer: { select: { fullName: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
  const paymentsToDisplay = payments.filter((payment) => payment.status !== "REALISED" || payment.offer.workflowStage !== "CLOSED_WON");
  const waitingCount = projectIds && projectIds.length === 0 ? 0 : await prisma.offerPayment.count({ where: { ...where, status: "ACKNOWLEDGED" } });
  const bouncedCount = projectIds && projectIds.length === 0 ? 0 : await prisma.offerPayment.count({ where: { ...where, status: "BOUNCED" } });

  return (
    <main className={styles.page}>
      <header className={styles.heading}><div><span className={styles.eyebrow}>FINANCE / ALLOTMENT</span><h1>Payment realisation</h1><p>Review offline instruments. Only realised payments count toward the booking threshold.</p></div></header>
      <div className={styles.stats}>
        <div><span>Waiting for verification</span><strong>{waitingCount}</strong></div>
        <div><span>Bounced instruments</span><strong>{bouncedCount}</strong></div>
        <div><span>Visible records</span><strong>{paymentsToDisplay.length}</strong></div>
      </div>
      {paymentsToDisplay.length === 0 ? (
        <section className={styles.empty}><span>✓</span><h2>No payments awaiting action</h2><p>New offline payments recorded by Sales Managers will appear here.</p></section>
      ) : (
        <div className={styles.list}>
          {paymentsToDisplay.map((payment) => (
            <article className={styles.card} key={payment.id}>
              <div className={styles.cardTop}>
                <div><span className={styles.type}>{payment.method.replaceAll("_", " ")}</span><h2>{payment.offer.customer.fullName}</h2><p>{payment.offer.project.name} · {payment.offer.offerNumber}</p></div>
                <span className={payment.status === "BOUNCED" ? styles.bounced : styles.pending}>{payment.status === "BOUNCED" ? "Bounced" : payment.status === "REALISED" ? "Realised · close pending" : "Awaiting realisation"}</span>
              </div>
              <div className={styles.amount}>{money(payment.amountPaise)}</div>
              <div className={styles.details}>
                <span>Instrument: <strong>{payment.instrumentNumber ?? "—"}</strong></span>
                <span>Bank: <strong>{payment.instrumentBank ?? "—"}</strong></span>
                <span>Recorded by: <strong>{payment.enteredBy?.fullName ?? "Customer"}</strong></span>
                <span>Date: <strong>{payment.instrumentDate?.toLocaleDateString("en-IN") ?? payment.createdAt.toLocaleDateString("en-IN")}</strong></span>
              </div>
              {payment.status === "REALISED" && payment.offer.workflowStage !== "CLOSED_WON" && (
                <div className={styles.actions}>
                  <form action={reconcileRealisedOfferAction.bind(null, payment.offer.id)}>
                    <button className={styles.approveButton}>Recheck allotment close</button>
                  </form>
                </div>
              )}
              {payment.status === "ACKNOWLEDGED" && (
                <div className={styles.actions}>
                  <form action={markOfferPaymentBouncedAction.bind(null, payment.id)}>
                    <input name="reason" aria-label="Bounce reason" placeholder="Reason if bounced" maxLength={500} />
                    <button className={styles.rejectButton}>Mark bounced</button>
                  </form>
                  <form action={realiseOfferPaymentAction.bind(null, payment.id)}>
                    <button className={styles.approveButton}>Confirm realised</button>
                  </form>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
