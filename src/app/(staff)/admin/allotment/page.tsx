import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { prisma } from "@/src/lib/prisma";
import {
  saveAllotmentSettings,
  saveProjectStaffAccess,
  saveProjectCharge,
  saveDiscountOption,
  savePaymentPlan,
  savePromoCode,
} from "./actions";
import styles from "./AllotmentSettings.module.css";

export const instant = false;

function dateValue(value: Date | null | undefined) {
  if (!value) return "";
  const local = new Date(value.getTime() - value.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function rupees(paise: bigint | null) {
  if (paise === null) return "—";
  return `₹${(Number(paise) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export default async function AdminAllotmentSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string; settingsError?: string; settingsSaved?: string }>;
}) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (staff.role !== "ADMIN") redirect("/dashboard");

  const params = await searchParams;
  const projects = await prisma.project.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, name: true, code: true },
    orderBy: { name: "asc" },
  });
  const selectedProject = projects.find((project) => project.id === params.projectId) ?? projects[0] ?? null;

  if (!selectedProject) {
    return (
      <main className={styles.page}>
        <h1>Allotment configuration</h1>
        <p>Create an active project before configuring its allotment workflow.</p>
      </main>
    );
  }

  const [settings, team, mappings, charges, discounts, plans, promos] = await Promise.all([
    prisma.projectSettings.findUnique({ where: { projectId: selectedProject.id } }),
    prisma.staffUser.findMany({
      where: { isActive: true, role: { in: ["SALES_MANAGER", "SITE_HEAD", "RSH", "FINANCE"] } },
      select: { id: true, fullName: true, role: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.projectStaffAccess.findMany({
      where: { projectId: selectedProject.id },
      include: { staff: { select: { fullName: true, role: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.projectCharge.findMany({ where: { projectId: selectedProject.id }, orderBy: { sortOrder: "asc" } }),
    prisma.discountOption.findMany({ where: { projectId: selectedProject.id }, orderBy: { createdAt: "desc" } }),
    prisma.projectPaymentPlan.findMany({ where: { projectId: selectedProject.id }, orderBy: { createdAt: "desc" } }),
    prisma.promoCode.findMany({ where: { projectId: selectedProject.id }, orderBy: { createdAt: "desc" } }),
  ]);

  const settingsAction = saveAllotmentSettings.bind(null, selectedProject.id);
  const accessAction = saveProjectStaffAccess.bind(null, selectedProject.id);
  const chargeAction = saveProjectCharge.bind(null, selectedProject.id);
  const discountAction = saveDiscountOption.bind(null, selectedProject.id);
  const planAction = savePaymentPlan.bind(null, selectedProject.id);
  const promoAction = savePromoCode.bind(null, selectedProject.id);

  return (
    <main className={`${styles.page} admin-unified-page`}>
      <header className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>ADMIN / PROJECT CONFIGURATION</span>
          <h1>Allotment settings</h1>
          <p>Configure project inventory windows, booking thresholds, approvals, charges and customer terms.</p>
        </div>
        <form className={styles.projectPicker}>
          <label htmlFor="projectId">Project</label>
          <select id="projectId" name="projectId" defaultValue={selectedProject.id}>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name} · {project.code}
              </option>
            ))}
          </select>
          <button type="submit">Load</button>
        </form>
      </header>

      {params.settingsError && (
        <div role="alert" style={{ marginBottom: 16, padding: 12, border: "1px solid #c66", borderRadius: 10, color: "#9b2525", background: "#fff5f5" }}>
          Settings were not saved: {params.settingsError.replaceAll("_", " ")}
        </div>
      )}
      {params.settingsSaved === "1" && (
        <div role="status" style={{ marginBottom: 16, padding: 12, border: "1px solid #39845a", borderRadius: 10, color: "#176b3a", background: "#f1fbf4" }}>
          Project settings saved successfully.
        </div>
      )}

      <section id="allotment-phase-section" className={styles.section}>
        <div className={styles.sectionHeading}>
          <div>
            <h2>Allotment phase and thresholds</h2>
            <p>All amounts are calculated and stored in integer paise.</p>
          </div>
          <span className={styles.sectionCount}>{selectedProject.code}</span>
        </div>
        <form action={settingsAction} className={styles.formGrid}>
          <label>Allotment phase<select name="phase" defaultValue={settings?.phase ?? "DIRECT"}><option value="EOI">EOI phase</option><option value="DIRECT">Direct allotment</option></select></label>
          <label>Allotment starts<input type="datetime-local" name="allotmentStartAt" defaultValue={dateValue(settings?.allotmentStartAt)} /></label>
          <label>Allotment ends<input type="datetime-local" name="allotmentEndAt" defaultValue={dateValue(settings?.allotmentEndAt)} /></label>
          <label>Automatic switch to direct<input type="datetime-local" name="directSwitchAt" defaultValue={dateValue(settings?.directSwitchAt)} /></label>
          <label>Discussion hold (minutes)<input type="number" name="discussionHoldMinutes" min="1" max="1440" defaultValue={settings?.discussionHoldMinutes ?? 30} required /></label>
          <label>Maximum SM hold (minutes)<input type="number" name="salesManagerHoldMaxMinutes" min="1" max="43200" defaultValue={settings?.salesManagerHoldMaxMinutes ?? 4320} required /></label>
          <label>Default booking amount (%)<input type="number" name="defaultBookingPercent" min="0.01" max="100" step="0.01" defaultValue={(settings?.defaultBookingPercentBasisPoints ?? 1000) / 100} required /></label>
          <label>Below this (%) requires approval<input type="number" name="belowThresholdPercent" min="0" max="99.99" step="0.01" defaultValue={(settings?.belowThresholdPercentBasisPoints ?? 500) / 100} required /></label>
          <label>At this (%) auto proceeds<input type="number" name="autoProceedPercent" min="0.01" max="100" step="0.01" defaultValue={(settings?.autoProceedPercentBasisPoints ?? 1000) / 100} required /></label>
          <label>Closed Won threshold (%)<input type="number" name="closedWonPercent" min="0.01" max="100" step="0.01" defaultValue={(settings?.closedWonPercentBasisPoints ?? 500) / 100} required /></label>
          <label>Booking link validity (minutes)<input type="number" name="bookingLinkValidityMinutes" min="5" defaultValue={settings?.bookingLinkValidityMinutes ?? 4320} required /></label>
          <label>Payment link validity (minutes)<input type="number" name="paymentLinkValidityMinutes" min="1" defaultValue={settings?.paymentLinkValidityMinutes ?? 30} required /></label>
          <label>Customer OTP validity (seconds)<input type="number" name="otpValiditySeconds" min="60" defaultValue={settings?.otpValiditySeconds ?? 600} required /></label>
          <label>Customer OTP max attempts<input type="number" name="otpMaxAttempts" min="1" max="10" defaultValue={settings?.otpMaxAttempts ?? 3} required /></label>
          <label>Balance reminder cadence (hours, comma separated)<input type="text" name="reminderCadenceHours" defaultValue={Array.isArray(settings?.reminderCadenceHours) ? settings.reminderCadenceHours.join(", ") : "24, 72, 168"} /></label>
          <label className={styles.checkLabel}><input type="checkbox" name="inventoryOpen" defaultChecked={settings?.inventoryOpen ?? true} /> Inventory open for unit selection</label>
          <div id="booking-terms-section" className={styles.fullWidth}>
            <h3>Customer booking terms (Legal-approved only)</h3>
            <label>Terms version<input type="text" name="termsVersion" maxLength={64} defaultValue={settings?.termsVersion ?? ""} placeholder="e.g. BOOKING-TC-2026-01" /></label>
            <label>Terms and conditions<textarea name="termsContent" rows={7} maxLength={20000} defaultValue={settings?.termsContent ?? ""} placeholder="Paste the exact approved booking-stage terms supplied by Legal." /></label>
          </div>
          <div className={styles.fullWidth}><button className={styles.primaryButton}>Save project settings</button></div>
        </form>
      </section>

      <section id="project-staff-access-section" className={styles.section}>
        <div className={styles.sectionHeading}>
          <div>
            <h2>Project staff access</h2>
            <p>Staff must be mapped to a project before they can access allotment records.</p>
          </div>
          <span className={styles.sectionCount}>{mappings.length} assigned</span>
        </div>
        <form action={accessAction} className={styles.inlineForm}>
          <label>Staff member<select name="staffId" required defaultValue=""><option value="" disabled>Select staff</option>{team.map((person) => <option key={person.id} value={person.id}>{person.fullName} · {person.role.replaceAll("_", " ")}</option>)}</select></label>
          <label className={styles.checkLabel}><input type="checkbox" name="canManage" /> Allotment manager (Sales Manager only)</label>
          <button className={styles.secondaryButton}>Assign to project</button>
        </form>
        <div className={styles.tableWrap}><table><thead><tr><th>Staff</th><th>Role</th><th>Project access</th></tr></thead><tbody>
          {mappings.map((mapping) => <tr key={mapping.id}><td>{mapping.staff.fullName}</td><td>{mapping.staff.role.replaceAll("_", " ")}</td><td>{mapping.canManage ? "Manage" : "Assigned"}</td></tr>)}
          {mappings.length === 0 && <tr><td colSpan={3}>No staff assigned yet.</td></tr>}
        </tbody></table></div>
      </section>

      <section id="cost-sheet-section" className={styles.section}>
        <div className={styles.sectionHeading}>
          <div>
            <h2>Cost sheet configuration</h2>
            <p>Manage charges, discounts, payment schedules, and promo codes.</p>
          </div>
          <span className="badge badge-primary">
            {charges.length + discounts.length + plans.length + promos.length} active
          </span>
        </div>

        <div className={styles.configGrid}>
          {/* 1. Project Charge */}
          <form id="project-charges-section" action={chargeAction} className={`admin-form-card ${styles.configCardTint}`}>
            <div className="admin-card-head">
              <div className="admin-card-head-row">
                <h3>Project charge</h3>
                <span className="badge badge-primary">{charges.length} saved</span>
              </div>
              <p className="field-hint">Taxes, floor-rise, or clubhouse fees</p>
            </div>

            <div className="field-grid">
              <div className="field">
                <label className="field-label" htmlFor="charge-code">Code</label>
                <input id="charge-code" name="code" maxLength={64} placeholder="GST" required />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="charge-label">Label</label>
                <input id="charge-label" name="label" placeholder="GST (5%)" required />
              </div>
              <div className="field kv-wide">
                <label className="field-label" htmlFor="charge-desc">Description (optional)</label>
                <input id="charge-desc" name="description" maxLength={500} placeholder="Optional note on offer cost sheet" />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="charge-amount">Fixed amount (₹)</label>
                <input id="charge-amount" name="amount" type="number" min="0.01" step="0.01" placeholder="0.00" />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="charge-percent">Or percentage (%)</label>
                <input id="charge-percent" name="percent" type="number" min="0.01" max="100" step="0.01" placeholder="5.00" />
              </div>
            </div>

            <div className="admin-card-footer">
              <button type="submit" className="btn btn-sm">Save charge</button>
            </div>

            {charges.length > 0 && (
              <div className={styles.configRecordsBox}>
                <span className={styles.configRecordsTitle}>Saved charges</span>
                <ul className={styles.configRecordsList}>
                  {charges.map((item) => (
                    <li key={item.id} className={styles.configRecordItem}>
                      <span className={styles.configRecordName}>{item.label}</span>
                      <span className={styles.configRecordMeta}>
                        <span className="badge badge-info">
                          {item.amountPaise !== null ? rupees(item.amountPaise) : `${(item.percentBasisPoints ?? 0) / 100}%`}
                        </span>
                        <span className={item.isActive ? "badge badge-success" : "badge badge-danger"}>
                          {item.isActive ? "Active" : "Inactive"}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </form>

          {/* 2. Discount Option */}
          <form id="discount-options-section" action={discountAction} className={`admin-form-card ${styles.configCardTint}`}>
            <div className="admin-card-head">
              <div className="admin-card-head-row">
                <h3>Discount option</h3>
                <span className="badge badge-primary">{discounts.length} saved</span>
              </div>
              <p className="field-hint">Pre-approved concessions for offers</p>
            </div>

            <div className="field-grid">
              <div className="field kv-wide">
                <label className="field-label" htmlFor="discount-name">Name</label>
                <input id="discount-name" name="name" placeholder="Early Bird Rebate" required />
              </div>
              <div className="field kv-wide">
                <label className="field-label" htmlFor="discount-desc">Description (optional)</label>
                <input id="discount-desc" name="description" maxLength={500} placeholder="Optional eligibility note" />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="discount-amount">Fixed amount (₹)</label>
                <input id="discount-amount" name="amount" type="number" min="0.01" step="0.01" placeholder="0.00" />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="discount-percent">Or percentage (%)</label>
                <input id="discount-percent" name="percent" type="number" min="0.01" max="100" step="0.01" placeholder="2.50" />
              </div>
            </div>

            <div className="admin-card-footer">
              <button type="submit" className="btn btn-sm">Save discount</button>
            </div>

            {discounts.length > 0 && (
              <div className={styles.configRecordsBox}>
                <span className={styles.configRecordsTitle}>Saved discounts</span>
                <ul className={styles.configRecordsList}>
                  {discounts.map((item) => (
                    <li key={item.id} className={styles.configRecordItem}>
                      <span className={styles.configRecordName}>{item.name}</span>
                      <span className="badge badge-info">
                        {item.amountPaise !== null ? rupees(item.amountPaise) : `${(item.percentBps ?? 0) / 100}%`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </form>

          {/* 3. Payment Plan */}
          <form id="payment-plans-section" action={planAction} className={`admin-form-card ${styles.configCardTint}`}>
            <div className="admin-card-head">
              <div className="admin-card-head-row">
                <h3>Payment plan</h3>
                <span className="badge badge-primary">{plans.length} saved</span>
              </div>
              <p className="field-hint">Milestone payment schedules</p>
            </div>

            <div className="field-grid">
              <div className="field">
                <label className="field-label" htmlFor="plan-name">Plan name</label>
                <input id="plan-name" name="name" placeholder="10:20:70 Plan" required />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="plan-desc">Description (optional)</label>
                <input id="plan-desc" name="description" maxLength={1000} placeholder="Optional summary" />
              </div>
              <div className="field kv-wide">
                <label className="field-label" htmlFor="plan-milestones">Milestones JSON</label>
                <textarea
                  id="plan-milestones"
                  name="milestones"
                  rows={3}
                  style={{ fontFamily: "var(--font-mono)", fontSize: "12px" }}
                  defaultValue={'[{"label":"Booking","percent":10},{"label":"Agreement","percent":20},{"label":"Possession","percent":70}]'}
                />
              </div>
            </div>

            <div className="admin-card-footer">
              <button type="submit" className="btn btn-sm">Save payment plan</button>
            </div>

            {plans.length > 0 && (
              <div className={styles.configRecordsBox}>
                <span className={styles.configRecordsTitle}>Saved payment plans</span>
                <ul className={styles.configRecordsList}>
                  {plans.map((item) => (
                    <li key={item.id} className={styles.configRecordItem}>
                      <span className={styles.configRecordName}>{item.name}</span>
                      <span className="badge badge-success">Active</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </form>

          {/* 4. Promo Code */}
          <form id="promo-codes-section" action={promoAction} className={`admin-form-card ${styles.configCardTint}`}>
            <div className="admin-card-head">
              <div className="admin-card-head-row">
                <h3>Promo code</h3>
                <span className="badge badge-primary">{promos.length} saved</span>
              </div>
              <p className="field-hint">Campaign voucher codes</p>
            </div>

            <div className="field-grid">
              <div className="field">
                <label className="field-label" htmlFor="promo-code">Promo code</label>
                <input id="promo-code" name="code" maxLength={64} placeholder="FESTIVE2026" required />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="promo-max">Max uses (optional)</label>
                <input id="promo-max" name="maxRedemptions" type="number" min="1" placeholder="Unlimited" />
              </div>
              <div className="field kv-wide">
                <label className="field-label" htmlFor="promo-desc">Description (optional)</label>
                <input id="promo-desc" name="description" maxLength={500} placeholder="Optional campaign note" />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="promo-amount">Fixed amount (₹)</label>
                <input id="promo-amount" name="amount" type="number" min="0.01" step="0.01" placeholder="0.00" />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="promo-percent">Or percentage (%)</label>
                <input id="promo-percent" name="percent" type="number" min="0.01" max="100" step="0.01" placeholder="1.50" />
              </div>
            </div>

            <div className="admin-card-footer">
              <button type="submit" className="btn btn-sm">Save promo code</button>
            </div>

            {promos.length > 0 && (
              <div className={styles.configRecordsBox}>
                <span className={styles.configRecordsTitle}>Saved promo codes</span>
                <ul className={styles.configRecordsList}>
                  {promos.map((item) => (
                    <li key={item.id} className={styles.configRecordItem}>
                      <span className={styles.configRecordName} style={{ fontFamily: "var(--font-mono)" }}>
                        {item.code}
                      </span>
                      <span className={styles.configRecordMeta}>
                        <span className="badge badge-info">
                          {item.discountAmountPaise !== null
                            ? rupees(item.discountAmountPaise)
                            : `${(item.discountPercentBps ?? 0) / 100}%`}
                        </span>
                        <span className="badge">
                          {item.redemptionCount}/{item.maxRedemptions ?? "∞"} used
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </form>
        </div>
      </section>
    </main>
  );
}
