import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { can } from "@/src/lib/permissions";
import { lookupAllotmentOffer } from "./actions";
import styles from "./AllotmentEntry.module.css";

export const instant = false;

export default async function AllotmentEntryPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!can(staff.role, "allotment:manage")) redirect("/dashboard");

  const params = await searchParams;

  return (
    <main className={styles.page}>
      <div className={styles.intro}>
        <span className={styles.eyebrow}>PROPERTY OPERATIONS / SALES MANAGER</span>
        <h1>Allotment Desk</h1>
        <p>Find an existing offer to begin the unit selection and booking process.</p>
        <p><a href="/allotment/schedule">Manage physical and video-call allotment sessions →</a></p>
      </div>

      <section className={styles.card} aria-labelledby="allotment-entry-title">
        <div className={styles.icon} aria-hidden="true">⌕</div>
        <h2 id="allotment-entry-title">Find a customer</h2>
        <p>Enter the EOI number, Offer ID or customer mobile number.</p>
        {params.error === "not-found" && (
          <p className={styles.error} role="alert">
            Offer not found. Please re-enter the EOI number or mobile number.
          </p>
        )}
        <form action={lookupAllotmentOffer} className={styles.form}>
          <label htmlFor="allotment-lookup">EOI number or mobile number</label>
          <input
            id="allotment-lookup"
            name="lookup"
            type="text"
            autoComplete="off"
            inputMode="text"
            maxLength={80}
            placeholder="Enter EOI number or mobile"
            required
          />
          <button type="submit">Find offer <span aria-hidden="true">→</span></button>
        </form>
        <div className={styles.footnote}>
          Customer records are only shown to staff assigned to the project.
        </div>
      </section>
    </main>
  );
}
