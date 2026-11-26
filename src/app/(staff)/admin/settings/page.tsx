import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";
import ProjectSettingsSearchClient, {
  type SettingsProjectItem,
} from "./ProjectSettingsSearchClient";
import SalesforceIntegrationCard from "./SalesforceIntegrationCard";

export const instant = false;

type SettingsPageProps = {
  searchParams: Promise<{
    error?: string;
    success?: string;
  }>;
};

const errorMessages: Record<string, string> = {
  "invalid-amount": "Enter an amount with up to 10 whole digits and 2 decimal places.",
  "invalid-unit-type-amount": "Enter a Unit Type EOI amount greater than zero with up to 2 decimal places.",
  "unit-type-not-found": "That Unit Type is inactive or could not be found.",
  "unit-type-save-failed": "The Unit Type EOI amount could not be saved. Please try again.",
  "project-not-found": "That project could not be found. Refresh and try again.",
  "save-failed": "The EOI amount could not be saved. Please try again.",
  "invalid-cadence": "Reminder hours must be whole numbers from 1 to 2160, in descending order.",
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

  const serializedProjects: SettingsProjectItem[] = projects.map((project) => {
    const cadence = project.allotmentSettings?.allotmentInvitationCadenceHours;
    const values =
      cadence && typeof cadence === "object" && !Array.isArray(cadence)
        ? (cadence as Record<string, unknown>)
        : {};

    return {
      id: project.id,
      code: project.code,
      name: project.name,
      status: project.status,
      eoiAmount: project.eoiAmount.toString(),
      unitTypes: project.unitTypes.map((unitType) => {
        const current = unitType.eoiAmounts.find(
          (price) => price.currentForUnitTypeId === unitType.id,
        );
        return {
          id: unitType.id,
          name: unitType.name,
          currentAmount: current
            ? `${current.amountPaise / 100n}.${(current.amountPaise % 100n).toString().padStart(2, "0")}`
            : "",
          version: current?.version ?? null,
        };
      }),
      cadence: {
        days7: typeof values.days7 === "number" ? values.days7 : 168,
        days3: typeof values.days3 === "number" ? values.days3 : 72,
        hours24: typeof values.hours24 === "number" ? values.hours24 : 24,
      },
    };
  });

  return (
    <main className="admin-unified-page">
      <header className="staff-admin-header">
        <div>
          <p className="page-eyebrow">ADMINISTRATION</p>
          <h1>Business settings</h1>
          <p className="sales-subtitle">
            Manage Salesforce CRM sync, Unit Type EOI pricing, and allotment reminder schedules.
          </p>
        </div>
        <div className="staff-admin-summary">
          <span className="badge badge-primary">{projects.length} Buildings</span>
        </div>
      </header>

      {params.success === "eoi-amount" && (
        <p className="alert alert-success" role="status">Legacy project EOI amount saved.</p>
      )}
      {params.success === "unit-type-eoi-amount" && (
        <p className="alert alert-success" role="status">
          Unit Type EOI amount updated. New EOIs will use this price; existing EOIs keep their recorded amount.
        </p>
      )}
      {params.success === "allotment-cadence" && (
        <p className="alert alert-success" role="status">Allotment invitation cadence saved.</p>
      )}
      {params.error && errorMessages[params.error] && (
        <p className="alert alert-danger" role="alert">{errorMessages[params.error]}</p>
      )}

      <SalesforceIntegrationCard />

      <ProjectSettingsSearchClient projects={serializedProjects} />

      <section className="data-section" aria-labelledby="other-settings">
        <div className="staff-section-header">
          <h2 id="other-settings">Other business rules</h2>
          <span className="field-hint">System-enforced defaults</span>
        </div>

        <div className="admin-settings-grid">
          <article className="card card-body">
            <h3 className="card-title">Inventory hold duration</h3>
            <p className="field-hint" style={{ marginTop: "6px" }}>
              The current implementation uses a 15-minute default hold and a 60-minute maximum hold window.
            </p>
          </article>
          <article className="card card-body">
            <h3 className="card-title">Approval thresholds</h3>
            <p className="field-hint" style={{ marginTop: "6px" }}>
              Project-level booking and discount approval thresholds are configured under Allotment settings.
            </p>
          </article>
        </div>
      </section>
    </main>
  );
}
