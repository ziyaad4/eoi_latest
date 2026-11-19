import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { getAccessibleProjectIds, getProjectAccessMap } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";
import { createAllotmentScheduleAction, createEoiAllotmentScheduleAction } from "./actions";
import { openEoiAllotmentDesk } from "../actions";

export const instant = false;

export default async function AllotmentSchedulePage() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  const accessibleProjectIds = await getAccessibleProjectIds(staff);
  const activeProjects = await prisma.project.findMany({
    where: {
      status: "ACTIVE",
      ...(accessibleProjectIds !== null ? { id: { in: accessibleProjectIds } } : {}),
    },
    select: { id: true, name: true, code: true },
    orderBy: { name: "asc" },
  });
  const projectIds = activeProjects.map((project) => project.id);
  const [readMap, managePermissionMap, accessMap, manageAccessMap] = await Promise.all([
    getEffectivePermissionMap(staff.id, "allotment:read", projectIds),
    getEffectivePermissionMap(staff.id, "allotment:manage", projectIds),
    getProjectAccessMap(staff, projectIds),
    getProjectAccessMap(staff, projectIds, true),
  ]);

  const visibleProjectAccess = activeProjects.flatMap((project) => {
    const hasAccess = accessMap.get(project.id) === true;
    const canRead = readMap.get(project.id) === true;
    const canManagePermission = managePermissionMap.get(project.id) === true;
    const canManage = hasAccess &&
      manageAccessMap.get(project.id) === true &&
      canManagePermission;
    return hasAccess && (canRead || canManagePermission)
      ? [{ project, visible: true, canManage }]
      : [];
  });
  const projects = visibleProjectAccess.map((entry) => entry.project);
  const offers = projects.length ? await prisma.offer.findMany({
    where: { projectId: { in: projects.map((project) => project.id) }, workflowStage: "CLOSED_WON" },
    select: { id: true, offerNumber: true, projectId: true, customer: { select: { fullName: true, mobileNumber: true } }, inventoryUnit: { select: { code: true } } },
    orderBy: { closedWonAt: "asc" },
  }) : [];
  const publishedOrders = projects.length ? await prisma.auditLog.findMany({
    where: { projectId: { in: projects.map((project) => project.id) }, entityType: "ALLOTMENT_ORDER", action: "SITE_HEAD_ALLOTMENT_ORDER_PUBLISHED" },
    select: { projectId: true, after: true, createdAt: true }, orderBy: { createdAt: "desc" },
  }) : [];
  const publishedEoiByProject = new Map<string, { ids: string[]; count: number }>();
  for (const log of publishedOrders) {
    if (!log.projectId || publishedEoiByProject.has(log.projectId) || !log.after || typeof log.after !== "object" || Array.isArray(log.after)) continue;
    const ids = (log.after as { orderedEoiIds?: string[] }).orderedEoiIds;
    if (Array.isArray(ids)) publishedEoiByProject.set(log.projectId, { ids, count: ids.length });
  }
  const allPublishedEoiIds = [...new Set([...publishedEoiByProject.values()].flatMap((item) => item.ids))];
  const publishedEois = allPublishedEoiIds.length ? await prisma.eOI.findMany({
    where: { id: { in: allPublishedEoiIds } },
    select: { id: true, eoiNumber: true, projectId: true, customer: { select: { fullName: true, mobileNumber: true } } },
    orderBy: { createdAt: "asc" },
  }) : [];
  const scheduledEoiParticipants = allPublishedEoiIds.length ? await prisma.allotmentParticipant.findMany({
    where: { eoiId: { in: allPublishedEoiIds }, schedule: { status: { in: ["SCHEDULED", "DRAFT"] } } },
    select: { eoiId: true },
  }) : [];
  const scheduledEoiIds = new Set(scheduledEoiParticipants.map((item) => item.eoiId).filter((value): value is string => Boolean(value)));
  const schedules = projects.length ? await prisma.allotmentSchedule.findMany({
    where: { projectId: { in: projects.map((project) => project.id) }, status: { in: ["SCHEDULED", "DRAFT"] } },
    select: {
      id: true, projectId: true, allotmentDate: true, venue: true, timeSlot: true, format: true, status: true,
      _count: { select: { participants: true } },
      participants: {
        select: {
          id: true, eoiId: true, offerId: true,
          eoi: { select: { id: true, eoiNumber: true, status: true, customer: { select: { fullName: true, mobileNumber: true } } } },
          offer: { select: { id: true, offerNumber: true, workflowStage: true } },
        },
      },
    },
    orderBy: { allotmentDate: "asc" }, take: 100,
  }) : [];
  return (
    <main style={{ maxWidth: 1100, margin: "0 auto", padding: "32px 20px", color: "var(--color-text)" }}>
      <header style={{ marginBottom: 26 }}><p style={{ color: "var(--color-accent)", fontSize: 11, fontWeight: 700, letterSpacing: ".12em" }}>PROPERTY OPERATIONS / ALLOTMENT</p><h1 style={{ fontSize: 30, margin: "6px 0" }}>Allotment scheduling</h1><p style={{ color: "var(--color-text-muted)" }}>Create physical or video-call sessions and assign Closed Won customers. Invitation milestones are queued for 7 days, 3 days and 24 hours before the session.</p></header>
      {projects.length === 0 ? <p>No projects with allotment management access are assigned to your account.</p> : projects.map((project) => {
        const projectOffers = offers.filter((offer) => offer.projectId === project.id);
        const canManageProject = visibleProjectAccess.find((entry) => entry.project.id === project.id)?.canManage === true;
        const publishedEoi = publishedEoiByProject.get(project.id);
        const projectPublishedEois = publishedEois.filter((eoi) => eoi.projectId === project.id && !scheduledEoiIds.has(eoi.id));
        return <section key={project.id} style={{ border: "1px solid var(--color-border)", borderRadius: 16, padding: 20, marginBottom: 22, background: "var(--color-surface)" }}>
          <h2 style={{ fontSize: 19, margin: "0 0 4px" }}>{project.name} <small style={{ color: "var(--color-text-muted)", fontSize: 12 }}>{project.code}</small></h2>
          <p style={{ color: "var(--color-text-muted)", fontSize: 12, marginTop: 0 }}>{projectOffers.length} Closed Won offers available</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, margin: "12px 0" }}>
            <a href={`/api/allotment/schedule/export?projectId=${encodeURIComponent(project.id)}`} style={{ color: "var(--color-accent)", fontWeight: 700 }}>Download fixed-format Excel</a>
          </div>
          {canManageProject && <form action="/api/allotment/schedule/import" method="post" encType="multipart/form-data" style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "end", marginBottom: 18 }}>
            <input type="hidden" name="projectId" value={project.id} />
            <label style={{ display: "grid", gap: 5, fontSize: 12 }}>Upload updated Excel (date, venue, time and format only)<input type="file" name="file" accept=".xlsx" required /></label>
            <button type="submit" style={{ border: "1px solid var(--color-border)", borderRadius: 9, padding: "10px 14px", background: "var(--color-surface-muted)", color: "var(--color-text)", fontWeight: 700 }}>Upload schedule</button>
          </form>}
          {canManageProject && publishedEoi && publishedEoi.count > 0 && <form action={createEoiAllotmentScheduleAction} style={{ display: "grid", gap: 12, margin: "18px 0", padding: 14, border: "1px solid var(--color-accent)", borderRadius: 12 }}>
            <input type="hidden" name="projectId" value={project.id} />
            <strong>Schedule published EOI allotment ({projectPublishedEois.length} customers still to be scheduled)</strong>
            <fieldset style={{ border: "1px solid var(--color-border)", borderRadius: 10, padding: 12 }}>
              <legend style={{ fontSize: 12, fontWeight: 700 }}>Select customers for this time slot</legend>
              {projectPublishedEois.length === 0 ? <p style={{ color: "var(--color-text-muted)", fontSize: 12 }}>All published EOIs have already been scheduled.</p> : <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(250px,1fr))", gap: 8 }}>{projectPublishedEois.map((eoi) => <label key={eoi.id} style={{ display: "flex", alignItems: "center", gap: 9, padding: 9, borderRadius: 8, background: "var(--color-surface-muted)", fontSize: 12 }}><input type="checkbox" name="eoiId" value={eoi.id} /> <span><strong>{eoi.customer.fullName}</strong><br /><small style={{ color: "var(--color-text-muted)" }}>{eoi.eoiNumber} · {eoi.customer.mobileNumber}</small></span></label>)}</div>}
            </fieldset>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
              <label style={{ display: "grid", gap: 6, fontSize: 12 }}>Allotment date and time<input name="allotmentDate" type="datetime-local" required style={fieldStyle} /></label>
              <label style={{ display: "grid", gap: 6, fontSize: 12 }}>Venue / meeting location<input name="venue" maxLength={191} required placeholder="Site office or meeting URL" style={fieldStyle} /></label>
              <label style={{ display: "grid", gap: 6, fontSize: 12 }}>Time slot<input name="timeSlot" maxLength={100} required placeholder="e.g. 10:00 AM – 11:00 AM" style={fieldStyle} /></label>
              <label style={{ display: "grid", gap: 6, fontSize: 12 }}>Session format<select name="format" required style={fieldStyle}><option value="PHYSICAL">Physical</option><option value="VIDEO_CALL">Video call</option></select></label>
            </div>
            <p style={{ color: "var(--color-text-muted)", fontSize: 12, margin: 0 }}>This creates EOI-linked participants and queues the 7-day, 3-day and 24-hour invitation milestones. It does not modify the existing Offer booking workflow.</p>
            <button type="submit" style={{ justifySelf: "start", border: 0, borderRadius: 10, padding: "12px 18px", background: "var(--color-primary)", color: "white", fontWeight: 700 }}>Create EOI allotment schedule</button>
          </form>}
          {canManageProject && <form action={createAllotmentScheduleAction} style={{ display: "grid", gap: 14 }}>
            <input type="hidden" name="projectId" value={project.id} />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
              <label style={{ display: "grid", gap: 6, fontSize: 12 }}>Allotment date and time<input name="allotmentDate" type="datetime-local" required style={fieldStyle} /></label>
              <label style={{ display: "grid", gap: 6, fontSize: 12 }}>Venue / meeting location<input name="venue" maxLength={191} required placeholder="Site office or meeting URL" style={fieldStyle} /></label>
              <label style={{ display: "grid", gap: 6, fontSize: 12 }}>Time slot<input name="timeSlot" maxLength={100} required placeholder="e.g. 10:00 AM – 11:00 AM" style={fieldStyle} /></label>
              <label style={{ display: "grid", gap: 6, fontSize: 12 }}>Session format<select name="format" required style={fieldStyle}><option value="PHYSICAL">Physical</option><option value="VIDEO_CALL">Video call</option></select></label>
            </div>
            <fieldset style={{ border: "1px solid var(--color-border)", borderRadius: 10, padding: 12 }}><legend style={{ fontSize: 12, fontWeight: 700 }}>Select customers to invite</legend>
              {projectOffers.length === 0 ? <p style={{ color: "var(--color-text-muted)", fontSize: 12 }}>No Closed Won offers are available yet.</p> : <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(250px,1fr))", gap: 8 }}>{projectOffers.map((offer) => <label key={offer.id} style={{ display: "flex", alignItems: "center", gap: 9, padding: 9, borderRadius: 8, background: "var(--color-surface-muted)", fontSize: 12 }}><input type="checkbox" name="offerId" value={offer.id} /> <span><strong>{offer.customer.fullName}</strong><br /><small style={{ color: "var(--color-text-muted)" }}>{offer.offerNumber} · {offer.inventoryUnit?.code ?? "Unit pending"} · {offer.customer.mobileNumber}</small></span></label>)}</div>}
            </fieldset>
            <button type="submit" disabled={projectOffers.length === 0} style={{ justifySelf: "start", border: 0, borderRadius: 10, padding: "12px 18px", background: "var(--color-primary)", color: "white", fontWeight: 700, cursor: "pointer" }}>Create allotment session</button>
          </form>}
          {schedules.filter((schedule) => schedule.projectId === project.id).length > 0 && <div style={{ marginTop: 24 }}>
            <h3 style={{ fontSize: 14 }}>Upcoming sessions</h3>
            {schedules.filter((schedule) => schedule.projectId === project.id).map((schedule) => <div key={schedule.id} style={{ padding: "12px 0", borderTop: "1px solid var(--color-border)", fontSize: 12 }}>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 10 }}>
                <span><strong>{schedule.allotmentDate.toLocaleString("en-IN")}</strong><br /><small style={{ color: "var(--color-text-muted)" }}>{schedule.venue} · {schedule.timeSlot} · {schedule.format.replaceAll("_", " ")}</small></span>
                <span>{schedule._count.participants} customers · {schedule.status}</span>
              </div>
              {schedule.participants.some((participant) => participant.eoi) && <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
                {schedule.participants.filter((participant) => participant.eoi).map((participant) => <div key={participant.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, padding: 10, borderRadius: 9, background: "var(--color-surface-muted)" }}>
                  <span><strong>{participant.eoi!.customer.fullName}</strong><br /><small style={{ color: "var(--color-text-muted)" }}>{participant.eoi!.eoiNumber} · {participant.eoi!.customer.mobileNumber} · {participant.offer?.offerNumber ?? "Offer not created"}</small></span>
                  {canManageProject && participant.eoi!.status === "ALLOTMENT_PENDING" && <form action={openEoiAllotmentDesk}><input type="hidden" name="eoiId" value={participant.eoi!.id} /><button type="submit" style={{ border: 0, borderRadius: 8, padding: "8px 12px", background: "var(--color-primary)", color: "white", fontWeight: 700 }}>{participant.offer ? "Open allotment desk" : "Create allotment desk"}</button></form>}
                  {participant.offer && <a href={`/allotment/${participant.offer.id}`} style={{ color: "var(--color-accent)", fontWeight: 700 }}>View offer</a>}
                </div>)}
              </div>}
            </div>)}
          </div>}
        </section>;
      })}
    </main>
  );
}

const fieldStyle = { minHeight: 42, padding: "9px 10px", border: "1px solid var(--color-border)", borderRadius: 9, background: "var(--color-surface-muted)", color: "var(--color-text)", font: "inherit" };
