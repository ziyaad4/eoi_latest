import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";
import { updateProjectEoiAmount } from "./actions";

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
    redirect("/login");
  }

  if (!can(staff.role, "settings:manage")) {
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
      },
    }),
  ]);

  const errorMessages: Record<string, string> = {
    "invalid-amount": "Enter an amount with up to 10 whole digits and 2 decimal places.",
    "project-not-found": "That project could not be found. Refresh and try again.",
    "save-failed": "The EOI amount could not be saved. Please try again.",
  };

  return (
    <main>
      <p className="page-eyebrow">Administration</p>
      <h1>Business settings</h1>
      <p>Configure the EOI amount used when staff create an EOI for a project.</p>

      {params.success === "eoi-amount" && (
        <p role="status">Project EOI amount saved.</p>
      )}
      {params.error && errorMessages[params.error] && (
        <p role="alert">{errorMessages[params.error]}</p>
      )}

      <section className="admin-actions" aria-labelledby="project-eoi-settings">
        <h2 id="project-eoi-settings">Project EOI amounts</h2>
        <p>Set a non-negative amount for each project. An amount above zero is required to create an EOI.</p>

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
