import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";
import { updateAllotmentReminderCadence, updateProjectEoiAmount, updateUnitTypeEoiAmount } from "./actions";

export const instant = false;

type SettingsPageProps = {
  searchParams: Promise<{
    error?: string;
    success?: string;
  }>;
};

export default async function AdminSettingsPage({
  searchParams,
}: SettingsPageProps) {
  await connection();

  const staff = await getCurrentStaff();

  if (!staff) {
    redirect("/");
  }

  if (!can(staff.roles, "settings:manage")) {
    notFound();
  }

  const [params, projects] = await Promise.all([
    searchParams,
    prisma.project.findMany({
      orderBy: [{ status: "asc" }, { name: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        status: true,
        eoiAmount: true,
        unitTypes: {
          where: { active: true },
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            eoiAmounts: {
              where: { status: "ACTIVE" },
              select: {
                amountPaise: true,
                version: true,
                currentForUnitTypeId: true,
              },
            },
          },
        },
        allotmentSettings: { select: { allotmentInvitationCadenceHours: true } },
      },
    }),
  ]);

  const errorMessages: Record<string, string> = {
    "invalid-amount": "Enter an amount with up to 10 whole digits and 2 decimal places.",
    "invalid-unit-type-amount": "Enter a Unit Type EOI amount greater than zero with up to 2 decimal places.",
    "unit-type-not-found": "That Unit Type is inactive or could not be found.",
    "unit-type-save-failed": "The Unit Type EOI amount could not be saved. Please try again.",
    "project-not-found": "That project could not be found. Refresh and try again.",
    "save-failed": "The EOI amount could not be saved. Please try again.",
    "invalid-cadence": "Reminder hours must be whole numbers from 1 to 2160, in descending order.",
  };

  return (
    <main>
      <p className="page-eyebrow">Administration</p>
      <h1>Business settings</h1>
      <p>Manage the EOI amount charged for each preferred Unit Type. Unit Type pricing is used by both Sales and the customer EOI portal.</p>

      {params.success === "eoi-amount" && (
        <p role="status">Legacy project EOI amount saved.</p>
      )}
      {params.success === "unit-type-eoi-amount" && (
        <p role="status">Unit Type EOI amount updated. New EOIs will use this price; existing EOIs keep their recorded amount.</p>
      )}
      {params.success === "allotment-cadence" && (
        <p role="status">Allotment invitation cadence saved.</p>
      )}
      {params.error && errorMessages[params.error] && (
        <p role="alert">{errorMessages[params.error]}</p>
      )}

      <section className="admin-actions" aria-labelledby="unit-type-eoi-settings">
        <h2 id="unit-type-eoi-settings">EOI amounts by Unit Type</h2>
        <p>
          These are the prices used by the Sales EOI form and customer EOI link.
          Saving a price creates a new version. Existing EOIs keep their original amount.
        </p>

        {projects.map((project) => (
          <div key={project.id} className="settings-project-list">
            <h3>{project.name} · {project.code}</h3>
            {project.unitTypes.length === 0 ? (
              <div className="management-card">
                <p>No active Unit Types configured for this project.</p>
              </div>
            ) : (
              project.unitTypes.map((unitType) => {
                const current = unitType.eoiAmounts.find(
                  (price) => price.currentForUnitTypeId === unitType.id,
                );
                const currentAmount = current
                  ? `${current.amountPaise / 100n}.${(current.amountPaise % 100n).toString().padStart(2, "0")}`
                  : "";

                return (
                  <form
                    action={updateUnitTypeEoiAmount}
                    className="management-card settings-project-card"
                    key={unitType.id}
                  >
                    <input type="hidden" name="unitTypeId" value={unitType.id} />
                    <div>
                      <h4>{unitType.name}</h4>
                      <p>
                        {current
                          ? `Current EOI amount: ₹${currentAmount} · Version ${current.version}`
                          : "No EOI amount configured"}
                      </p>
                    </div>
                    <label>
                      New EOI amount (₹)
                      <input
                        name="amount"
                        type="number"
                        min="0.01"
                        max="9999999999.99"
                        step="0.01"
                        defaultValue={currentAmount}
                        required
                      />
                    </label>
                    <button type="submit">
                      {current ? "Update Unit Type amount" : "Set Unit Type amount"}
                    </button>
                  </form>
                );
              })
            )}
          </div>
        ))}
      </section>

      <section className="admin-actions" aria-labelledby="project-eoi-settings">
        <h2 id="project-eoi-settings">Legacy project-level EOI amount</h2>
        <p>This older project-wide amount is retained for compatibility with legacy records. It does not control the current Unit Type-based EOI price.</p>

        {projects.length === 0 ? (
          <div className="management-card">
            <p>No projects have been created yet.</p>
            <Link href="/admin/projects">Create a project</Link>
          </div>
        ) : (
          <div className="settings-project-list">
            {projects.map((project) => (
              <form
                action={updateProjectEoiAmount}
                className="management-card settings-project-card"
                key={project.id}
              >
                <input type="hidden" name="projectId" value={project.id} />
                <div>
                  <h3>{project.name}</h3>
                  <p>{project.code} · {project.status}</p>
                </div>

                <label htmlFor={`eoi-amount-${project.id}`}>
                  EOI amount
                  <input
                    id={`eoi-amount-${project.id}`}
                    name="eoiAmount"
                    type="number"
                    min="0"
                    max="9999999999.99"
                    step="0.01"
                    defaultValue={project.eoiAmount.toString()}
                    required
                  />
                </label>

                <button type="submit">Save amount</button>
              </form>
            ))}
          </div>
        )}
      </section>

      <section className="admin-actions" aria-labelledby="allotment-reminders">
        <h2 id="allotment-reminders">Allotment invitation reminders</h2>
        <p>Configure when email invitations are sent before each scheduled allotment. Defaults are 168, 72 and 24 hours (7 days, 3 days and 24 hours).</p>
        <div className="settings-project-list">
          {projects.map((project) => {
            const cadence = project.allotmentSettings?.allotmentInvitationCadenceHours;
            const values = cadence && typeof cadence === "object" && !Array.isArray(cadence) ? cadence as Record<string, unknown> : {};
            return (
              <form action={updateAllotmentReminderCadence} className="management-card settings-project-card" key={project.id}>
                <input type="hidden" name="projectId" value={project.id} />
                <div><h3>{project.name}</h3><p>{project.code}</p></div>
                <label>First reminder (hours before)<input name="days7" type="number" min="1" max="2160" defaultValue={typeof values.days7 === "number" ? values.days7 : 168} required /></label>
                <label>Second reminder (hours before)<input name="days3" type="number" min="1" max="2160" defaultValue={typeof values.days3 === "number" ? values.days3 : 72} required /></label>
                <label>Final reminder (hours before)<input name="hours24" type="number" min="1" max="2160" defaultValue={typeof values.hours24 === "number" ? values.hours24 : 24} required /></label>
                <button type="submit">Save reminder cadence</button>
              </form>
            );
          })}
        </div>
      </section>

      <section className="admin-actions" aria-labelledby="other-settings">
        <h2 id="other-settings">Other business rules</h2>
        <div className="settings-note-grid">
          <article className="management-card">
            <h3>Inventory hold duration</h3>
            <p>The current code uses a 15-minute default and a 60-minute maximum. These values are not editable here yet.</p>
          </article>
          <article className="management-card">
            <h3>Approval thresholds</h3>
            <p>Approval threshold rules are not configured in the current implementation.</p>
          </article>
        </div>
      </section>
    </main>
  );
}
