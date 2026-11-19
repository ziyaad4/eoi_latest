import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { getAccessibleProjectIds, getProjectAccessMap } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";
import { updateAllotmentParticipantStatus } from "./actions";

export const instant = false;
const labels: Record<string, string> = { SCHEDULED: "Scheduled", ARRIVED: "Arrived", WAITING: "Waiting", IN_PROGRESS: "In progress", COMPLETED: "Completed", NO_SHOW: "No-show" };
const nextActions: Record<string, string[]> = {
  SCHEDULED: ["ARRIVED", "NO_SHOW"], ARRIVED: ["WAITING", "IN_PROGRESS", "NO_SHOW"],
  WAITING: ["IN_PROGRESS", "NO_SHOW"], IN_PROGRESS: ["WAITING", "COMPLETED"], NO_SHOW: ["ARRIVED"], COMPLETED: [],
};

export default async function AllotmentOperationsPage() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!["ADMIN", "SITE_HEAD", "SALES_MANAGER"].includes(staff.role)) redirect("/dashboard");
  const accessibleProjectIds = await getAccessibleProjectIds(staff);
  const candidateProjects = await prisma.project.findMany({
    where: {
      status: "ACTIVE",
      ...(accessibleProjectIds !== null ? { id: { in: accessibleProjectIds } } : {}),
    },
    select: { id: true },
  });
  const candidateProjectIds = candidateProjects.map((project) => project.id);
  const [readMap, accessMap] = await Promise.all([
    getEffectivePermissionMap(staff.id, "allotment:read", candidateProjectIds),
    getProjectAccessMap(staff, candidateProjectIds, staff.role === "SALES_MANAGER"),
  ]);
  const projectIds = candidateProjectIds.filter(
    (projectId) => readMap.get(projectId) === true && accessMap.get(projectId) === true,
  );
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  const schedules = await prisma.allotmentSchedule.findMany({
    where: { status: "SCHEDULED", allotmentDate: { gte: dayStart }, ...(projectIds ? { projectId: { in: projectIds } } : {}) },
    select: {
      id: true, projectId: true, allotmentDate: true, venue: true, timeSlot: true, format: true,
      project: { select: { name: true, code: true } },
      participants: { select: {
        id: true, eoi: { select: { eoiNumber: true } },
        offer: { select: { offerNumber: true, workflowStage: true, inventoryUnit: { select: { code: true } } } },
        customer: { select: { fullName: true, mobileNumber: true, email: true } },
      } },
    },
    orderBy: [{ allotmentDate: "asc" }, { project: { name: "asc" } }], take: 100,
  });
  const ids = schedules.flatMap((s) => s.participants.map((p) => p.id));
  const logs = ids.length ? await prisma.auditLog.findMany({
    where: { entityType: "AllotmentParticipant", entityId: { in: ids }, action: "ALLOTMENT_PARTICIPANT_STATUS_CHANGED" },
    select: { entityId: true, after: true, createdAt: true }, orderBy: { createdAt: "desc" },
  }) : [];
  const latest = new Map<string, { status: string; note: string | null; at: Date }>();
  for (const log of logs) {
    if (latest.has(log.entityId) || !log.after || typeof log.after !== "object" || Array.isArray(log.after)) continue;
    const data = log.after as { status?: unknown; note?: unknown };
    if (typeof data.status === "string" && labels[data.status]) latest.set(log.entityId, { status: data.status, note: typeof data.note === "string" ? data.note : null, at: log.createdAt });
  }
  const all = schedules.flatMap((s) => s.participants.map((p) => ({ ...p, schedule: s, status: latest.get(p.id)?.status ?? "SCHEDULED" })));
  const counts = Object.fromEntries(Object.keys(labels).map((key) => [key, all.filter((p) => p.status === key).length]));

  return <main style={{ maxWidth: 1200, margin: "0 auto", padding: "32px 20px", color: "var(--color-text)" }}>
    <header style={{ marginBottom: 24 }}>
      <p style={{ color: "var(--color-accent)", fontSize: 11, fontWeight: 700, letterSpacing: ".12em" }}>PROPERTY OPERATIONS / ALLOTMENT</p>
      <h1 style={{ fontSize: 30, margin: "6px 0" }}>Allotment-day operations</h1>
      <p style={{ color: "var(--color-text-muted)" }}>Track customer arrival and move each scheduled EOI or booking through the allotment-day queue.</p>
    </header>
    <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 10, marginBottom: 22 }}>
      {Object.entries(labels).map(([key, label]) => <article key={key} style={{ border: "1px solid var(--color-border)", borderRadius: 12, padding: 14, background: "var(--color-surface)" }}><span style={{ color: "var(--color-text-muted)", fontSize: 12 }}>{label}</span><strong style={{ display: "block", fontSize: 25, marginTop: 5 }}>{counts[key] ?? 0}</strong></article>)}
    </section>
    {schedules.length === 0 ? <p style={{ padding: 20, border: "1px solid var(--color-border)", borderRadius: 12 }}>No scheduled allotment sessions from today onward for your assigned projects.</p> :
      schedules.map((s) => <section key={s.id} style={{ border: "1px solid var(--color-border)", borderRadius: 14, padding: 18, marginBottom: 18, background: "var(--color-surface)" }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, marginBottom: 14 }}>
          <div><h2 style={{ fontSize: 18, margin: 0 }}>{s.project.name} <small style={{ color: "var(--color-text-muted)", fontSize: 12 }}>{s.project.code}</small></h2><p style={{ color: "var(--color-text-muted)", fontSize: 12, margin: "5px 0 0" }}>{s.allotmentDate.toLocaleString("en-IN")} · {s.timeSlot} · {s.format.replaceAll("_", " ")} · {s.venue}</p></div>
          <span style={{ color: "var(--color-accent)", fontWeight: 700, fontSize: 12 }}>{s.participants.length} customers</span>
        </div>
        <div style={{ display: "grid", gap: 10 }}>
          {s.participants.map((p) => {
            const status = latest.get(p.id)?.status ?? "SCHEDULED";
            return <article key={p.id} style={{ border: "1px solid var(--color-border)", borderRadius: 10, padding: 12, display: "grid", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <div><strong>{p.customer.fullName}</strong><br /><small style={{ color: "var(--color-text-muted)" }}>{p.customer.mobileNumber} · {p.customer.email ?? "No email"} · {p.eoi?.eoiNumber ?? p.offer?.offerNumber ?? "Reference pending"}</small>
                  {p.offer && <div style={{ color: "var(--color-text-muted)", fontSize: 12, marginTop: 4 }}>Unit: {p.offer.inventoryUnit?.code ?? "Not selected"} · Stage: {p.offer.workflowStage.replaceAll("_", " ")}</div>}
                </div>
                <strong style={{ fontSize: 12, color: status === "COMPLETED" ? "var(--color-success, #16834a)" : status === "NO_SHOW" ? "var(--color-danger, #b42318)" : "var(--color-accent)" }}>{labels[status]}</strong>
              </div>
              {latest.get(p.id)?.note && <small style={{ color: "var(--color-text-muted)" }}>Note: {latest.get(p.id)?.note}</small>}
              {nextActions[status].length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {nextActions[status].map((next) => <form key={next} action={updateAllotmentParticipantStatus} style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                  <input type="hidden" name="participantId" value={p.id} /><input type="hidden" name="status" value={next} />
                  {next === "NO_SHOW" && <input name="note" required minLength={5} maxLength={500} placeholder="Reason for no-show" aria-label="Reason for no-show" style={fieldStyle} />}
                  <button type="submit" style={{ border: "1px solid var(--color-border)", borderRadius: 8, padding: "8px 11px", background: next === "COMPLETED" ? "var(--color-primary)" : "var(--color-surface-muted)", color: next === "COMPLETED" ? "white" : "var(--color-text)", fontWeight: 700 }}>{next === "IN_PROGRESS" ? "Start allotment" : next === "COMPLETED" ? "Mark completed" : next === "NO_SHOW" ? "Mark no-show" : next === "ARRIVED" ? "Mark arrived" : "Move to waiting"}</button>
                </form>)}
              </div>}
            </article>;
          })}
        </div>
      </section>)}
    <p style={{ color: "var(--color-text-muted)", fontSize: 12 }}>Status changes are recorded in the project audit log. No-show requires a reason; completed participants cannot be reopened.</p>
  </main>;
}

const fieldStyle = { minHeight: 36, maxWidth: 240, padding: "7px 9px", border: "1px solid var(--color-border)", borderRadius: 8, background: "var(--color-surface-muted)", color: "var(--color-text)", font: "inherit" };
