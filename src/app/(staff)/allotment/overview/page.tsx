import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { getAccessibleProjectIds, getProjectAccessMap } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";

export const instant = false;

export default async function SiteHeadOverviewPage() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!staff.roles.includes("SITE_HEAD")) redirect("/dashboard");

  const accessibleIds = await getAccessibleProjectIds(staff);
  const candidateProjectIds = accessibleIds ?? (await prisma.project.findMany({
    where: { status: "ACTIVE" },
    select: { id: true },
  })).map((project) => project.id);

  const [readMap, accessMap] = await Promise.all([
    getEffectivePermissionMap(staff.id, "allotment:read", candidateProjectIds),
    getProjectAccessMap(staff, candidateProjectIds),
  ]);
  const projectIds = candidateProjectIds.filter(
    (projectId) => readMap.get(projectId) === true && accessMap.get(projectId) === true,
  );

  const [projects, totalEois, pendingAllotment] = projectIds.length
    ? await Promise.all([
        prisma.project.count({ where: { id: { in: projectIds }, status: "ACTIVE" } }),
        prisma.eOI.count({ where: { projectId: { in: projectIds }, status: { not: "CANCELLED" } } }),
        prisma.eOI.count({
          where: {
            projectId: { in: projectIds },
            status: "ALLOTMENT_PENDING",
            payment: { is: { status: "PAID" } },
          },
        }),
      ])
    : [0, 0, 0];

  return (
    <main style={{ width: "100%", maxWidth: 1200, margin: "0 auto", padding: "32px 24px 64px" }}>
      <p style={{ color: "var(--brass-strong)", fontSize: 12, fontWeight: 700, letterSpacing: "0.08em" }}>PROPERTY OPERATIONS / SITE HEAD</p>
      <h1 style={{ marginBottom: 8 }}>Overview</h1>
      <p style={{ color: "var(--muted)", maxWidth: 760, marginBottom: 24 }}>
        Your workspace summary for assigned projects and EOI allotment activity.
      </p>
      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 14, marginBottom: 24 }}>
        {[
          { label: "Assigned active projects", value: projects },
          { label: "Total EOIs", value: totalEois },
          { label: "EOIs pending allotment", value: pendingAllotment },
        ].map((item) => (
          <article key={item.label} style={{ padding: 20, border: "1px solid var(--border)", borderRadius: 12, background: "var(--surface)" }}>
            <span style={{ color: "var(--muted)", fontSize: 13 }}>{item.label}</span>
            <strong style={{ display: "block", fontSize: 28, marginTop: 8 }}>{item.value}</strong>
          </article>
        ))}
      </section>
      <section style={{ padding: 24, border: "1px solid var(--border)", borderRadius: 12, background: "var(--surface)" }}>
        <h2 style={{ marginBottom: 8 }}>Allotment workspace</h2>
        <p style={{ color: "var(--muted)", marginBottom: 16 }}>
          Review EOI eligibility and continue with the allotment process for projects assigned to you.
        </p>
        <a href="/allotment/eoi-selection" style={{ display: "inline-flex", alignItems: "center", padding: "10px 16px", borderRadius: 8, background: "var(--foreground)", color: "var(--background)", fontWeight: 600, textDecoration: "none" }}>
          Open EOI allotment selection
        </a>
      </section>
      {projectIds.length === 0 && (
        <p style={{ color: "var(--muted)", marginTop: 16 }}>No projects are assigned to your account yet. Ask an administrator to assign project access.</p>
      )}
    </main>
  );
}
