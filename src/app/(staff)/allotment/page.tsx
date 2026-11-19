import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { getProjectAccessMap } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";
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
  const candidateProjects = await prisma.project.findMany({
    where: { status: "ACTIVE" },
    select: { id: true },
  });
  const projectIds = candidateProjects.map((project) => project.id);
  const [managePermissionMap, accessMap] = await Promise.all([
    getEffectivePermissionMap(staff.id, "allotment:manage", projectIds),
    getProjectAccessMap(staff, projectIds),
  ]);
  const hasAllotmentAccess = projectIds.some(
    (projectId) => managePermissionMap.get(projectId) === true &&
      accessMap.get(projectId) === true,
  );
  if (!hasAllotmentAccess) redirect("/dashboard");

  const params = await searchParams;

  return (
    <main className={styles.page}>
      <div className={styles.intro}>
        <span className={styles.eyebrow}>PROPERTY OPERATIONS / SALES MANAGER</span>
        <h1>Allotment Desk</h1>
        <p>Find an existing offer to begin the unit selection and booking process.</p>
        <p style={{ marginTop: 18 }}><a href="/allotment/schedule" style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "11px 16px", borderRadius: 10, background: "#0f5b5c", color: "#ffffff", fontWeight: 700, textDecoration: "none" }}> <span aria-hidden="true">◷</span> Schedule EOI / allotment appointments <span aria-hidden="true">→</span></a></p>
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
