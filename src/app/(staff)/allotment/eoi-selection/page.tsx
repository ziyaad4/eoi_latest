import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { getAccessibleProjectIds, getProjectAccessMap } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";
import { confirmManualKycReview, publishAllotmentOrder, saveAllotmentOrderDraft } from "./actions";

export const instant = false;

type Eligibility = { eligible: boolean; reasons: string[] };
type OrderSnapshot = {
  mode?: string;
  orderedEoiIds?: string[];
  seed?: string | null;
  reason?: string | null;
  publishedAt?: string;
  eligibleCount?: number;
  includeDeferred?: boolean;
};

function checkEoiEligibility(
  eoi: {
    status: string;
    payment: { status: string } | null;
    deferred: boolean;
    includeDeferred: boolean;
    kycCase: { status: string; verifications: { type: string; status: string }[] } | null;
    project: {
      status: string;
      allotmentSettings: { phase: string; allotmentStartAt: Date | null; allotmentEndAt: Date | null } | null;
    };
  },
  now: Date,
): Eligibility {
  const reasons: string[] = [];
  const settings = eoi.project.allotmentSettings;
  if (eoi.project.status !== "ACTIVE") reasons.push("Project is inactive.");
  if (!settings || settings.phase !== "EOI") reasons.push("Project is not in the EOI allotment phase.");
  if (settings?.allotmentStartAt && settings.allotmentStartAt > now) reasons.push("EOI allotment has not started.");
  if (settings?.allotmentEndAt && settings.allotmentEndAt < now) reasons.push("EOI allotment window has ended.");
  if (eoi.status !== "ALLOTMENT_PENDING") reasons.push("EOI has not reached the allotment-ready status.");
  if (eoi.payment?.status !== "PAID" && !(eoi.includeDeferred && eoi.payment?.status === "FAILED" && eoi.deferred)) reasons.push(eoi.payment?.status === "FAILED" && eoi.deferred ? "Failed payment is deferred; enable deferred EOIs to include it." : "EOI payment is not marked as paid.");
  const pan = eoi.kycCase?.verifications.some((v) => v.type === "PAN" && v.status === "VERIFIED") ?? false;
  const aadhaar = eoi.kycCase?.verifications.some((v) => v.type === "AADHAAR" && v.status === "VERIFIED") ?? false;
  if (!eoi.kycCase || eoi.kycCase.status !== "COMPLETED" || !pan || !aadhaar) {
    reasons.push("PAN and Aadhaar KYC must both be verified.");
  }
  return { eligible: reasons.length === 0, reasons };
}

export default async function SiteHeadEoiSelectionPage({ searchParams }: { searchParams: Promise<{ includeDeferred?: string }> }) {
  await connection();
  const params = await searchParams;
  const includeDeferred = params.includeDeferred === "1";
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

  if (!projectIds.length) {
    return <main style={{ maxWidth: 1200, margin: "0 auto", padding: "32px 24px 64px" }}>
      <p style={{ color: "var(--brass-strong)", fontSize: 12, fontWeight: 700 }}>PROPERTY OPERATIONS / SITE HEAD</p>
      <h1>EOI allotment selection</h1>
      <section style={{ padding: 24, border: "1px solid var(--border)", borderRadius: 12, background: "var(--surface)" }}>
        <h2>No project access assigned</h2>
        <p style={{ color: "var(--muted)" }}>Ask an administrator to assign your Site Head account to a project in Allotment configuration.</p>
      </section>
    </main>;
  }

  const projects = await prisma.project.findMany({
    where: { id: { in: projectIds }, status: "ACTIVE" },
    select: { id: true, name: true, code: true }, orderBy: { name: "asc" },
  });
  const eois = await prisma.eOI.findMany({
    where: { projectId: { in: projectIds }, status: { not: "CANCELLED" } },
    select: {
      id: true, eoiNumber: true, status: true, amount: true, createdAt: true,
      payment: { select: { status: true, paidAt: true } },
      customer: { select: { fullName: true, mobileNumber: true } },
      project: { select: { id: true, name: true, status: true, allotmentSettings: {
        select: { phase: true, allotmentStartAt: true, allotmentEndAt: true },
      } } },
      kycCase: { select: { status: true, verifications: { select: { type: true, status: true, provider: true } } } },
    },
    orderBy: { createdAt: "asc" },
  });

  const deferredLogs = await prisma.auditLog.findMany({
    where: { projectId: { in: projectIds }, entityType: "EOI", action: "FINANCE_EOI_PAYMENT_DEFERRED" },
    select: { entityId: true, after: true, createdAt: true }, orderBy: { createdAt: "desc" },
  });
  const deferredByEoi = new Map(deferredLogs.map((log) => [log.entityId, log.after]));
  const reviewLogs = await prisma.auditLog.findMany({
    where: { projectId: { in: projectIds }, entityType: "EOI", action: "SITE_HEAD_MANUAL_KYC_CONFIRMED" },
    select: { entityId: true }, orderBy: { createdAt: "desc" },
  });
  const reviewed = new Set(reviewLogs.map((x) => x.entityId));
  const now = new Date();
  const rows = eois.map((eoi) => {
    const manualKyc = eoi.kycCase?.verifications.some((v) => v.provider.toLowerCase().includes("manual")) ?? false;
    const manualKycConfirmed = reviewed.has(eoi.id);
    const deferred = deferredByEoi.has(eoi.id);
    const eligibility = checkEoiEligibility({ ...eoi, deferred, includeDeferred }, now);
    if (manualKyc && !manualKycConfirmed) {
      eligibility.reasons.push("Site Head manual KYC confirmation is pending.");
      eligibility.eligible = false;
    }
    return { eoi, eligibility, manualKyc, manualKycConfirmed };
  }).sort((a, b) => {
    const ap = a.eoi.payment?.paidAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const bp = b.eoi.payment?.paidAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
    return ap - bp || a.eoi.createdAt.getTime() - b.eoi.createdAt.getTime() || a.eoi.id.localeCompare(b.eoi.id);
  });

  const orderLogs = await prisma.auditLog.findMany({
    where: { projectId: { in: projectIds }, entityType: "ALLOTMENT_ORDER", entityId: { in: projectIds },
      action: { in: ["SITE_HEAD_ALLOTMENT_ORDER_DRAFT_SAVED", "SITE_HEAD_ALLOTMENT_ORDER_PUBLISHED"] } },
    select: { projectId: true, action: true, after: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  const latestByProject = new Map<string, { draft: OrderSnapshot | null; published: OrderSnapshot | null }>();
  for (const projectId of projectIds) latestByProject.set(projectId, { draft: null, published: null });
  for (const log of orderLogs) {
    if (!log.projectId) continue;
    const state = latestByProject.get(log.projectId);
    if (!state || !log.after || typeof log.after !== "object" || Array.isArray(log.after)) continue;
    const snapshot = log.after as OrderSnapshot;
    if (log.action === "SITE_HEAD_ALLOTMENT_ORDER_PUBLISHED" && !state.published) state.published = snapshot;
    if (log.action === "SITE_HEAD_ALLOTMENT_ORDER_DRAFT_SAVED" && !state.draft) state.draft = snapshot;
  }

  const eligibleCount = rows.filter((r) => r.eligibility.eligible).length;
  const eligibleByProject = new Map(projects.map((p) => [p.id, rows.filter((r) => r.eoi.project.id === p.id && r.eligibility.eligible)]));
  const rowById = new Map(rows.map((r) => [r.eoi.id, r]));

  return <main style={{ width: "100%", maxWidth: 1200, margin: "0 auto", padding: "32px 24px 64px" }}>
    <p style={{ color: "var(--brass-strong)", fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", marginBottom: 8 }}>PROPERTY OPERATIONS / SITE HEAD</p>
    <h1 style={{ marginBottom: 8 }}>EOI allotment selection</h1>
    <p style={{ color: "var(--muted)", maxWidth: 760, marginBottom: 24 }}>
      Verify EOI readiness, review manual KYC and prepare a project-wise allotment order. FIFO uses payment realisation time, then EOI creation time, then a stable EOI ID tie-break.
    </p>

    <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 24 }}>
      <div style={{ padding: 18, border: "1px solid var(--border)", borderRadius: 12, background: "var(--surface)" }}><span style={{ color: "var(--muted)", fontSize: 13 }}>Assigned active projects</span><strong style={{ display: "block", fontSize: 26 }}>{projects.length}</strong></div>
      <div style={{ padding: 18, border: "1px solid var(--border)", borderRadius: 12, background: "var(--surface)" }}><span style={{ color: "var(--muted)", fontSize: 13 }}>EOIs in review</span><strong style={{ display: "block", fontSize: 26 }}>{rows.length}</strong></div>
      <div style={{ padding: 18, border: "1px solid var(--border)", borderRadius: 12, background: "var(--surface)" }}><span style={{ color: "var(--muted)", fontSize: 13 }}>Eligible for selection</span><strong style={{ display: "block", fontSize: 26 }}>{eligibleCount}</strong></div>
    </section>

    <section style={{ display: "grid", gap: 18, marginBottom: 32 }}>
      <h2>Prepare and publish allotment order</h2>
      <p style={{ color: "var(--muted)", marginTop: -8 }}>Deferred payments are FAILED / bounced EOI payments explicitly marked by Finance. They remain unrealised. Enable them only when they are approved for consideration on allotment day.</p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}><a className="btn btn-secondary" href={includeDeferred ? "/allotment/eoi-selection" : "/allotment/eoi-selection?includeDeferred=1"}>{includeDeferred ? "Exclude deferred payments" : "Include Finance-deferred payments"}</a><strong style={{ fontSize: 13, color: "var(--muted)" }}>{includeDeferred ? "Deferred EOIs included in eligibility preview" : "Deferred EOIs excluded by default"}</strong></div>
      <p style={{ color: "var(--muted)", marginTop: -10 }}>Save a draft first, review it, then publish. Publishing freezes the order. A published order cannot be edited from this screen.</p>
      {projects.map((project) => {
        const eligible = eligibleByProject.get(project.id) ?? [];
        const orderState = latestByProject.get(project.id);
        const published = orderState?.published ?? null;
        const draft = orderState?.draft ?? null;
        const displayOrder = published?.orderedEoiIds ?? draft?.orderedEoiIds ?? [];
        const frozen = Boolean(published);
        return <article key={project.id} style={{ padding: 20, border: "1px solid var(--border)", borderRadius: 12, background: "var(--surface)", display: "grid", gap: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 10 }}>
            <div><h3 style={{ margin: 0 }}>{project.name}</h3><p style={{ color: "var(--muted)", fontSize: 13, margin: "4px 0 0" }}>{project.code} · {eligible.length} eligible EOIs</p></div>
            <strong style={{ fontSize: 12, color: frozen ? "var(--success, #176b3a)" : "var(--muted)" }}>{frozen ? "PUBLISHED / FROZEN" : draft ? "DRAFT SAVED" : "NOT PREPARED"}</strong>
          </div>
          {frozen ? <>
            <p style={{ margin: 0, color: "var(--muted)", fontSize: 13 }}>Published {published?.publishedAt ? new Date(published.publishedAt).toLocaleString("en-IN") : "—"} · Method: {published?.mode ?? "—"} · {published?.eligibleCount ?? displayOrder.length} EOIs</p>
            <a className="btn btn-secondary" href={`/api/allotment/eoi-selection/export?projectId=${encodeURIComponent(project.id)}`}>Export published EOI list (Excel)</a>
            <ol style={{ margin: 0, paddingLeft: 24, display: "grid", gap: 6 }}>
              {displayOrder.map((eoiId) => {
                const item = rowById.get(eoiId);
                return <li key={eoiId}>{item ? <>{item.eoi.customer.fullName} <span style={{ color: "var(--muted)" }}>({item.eoi.eoiNumber})</span></> : <span style={{ color: "var(--muted)" }}>EOI {eoiId} — no longer in current view</span>}</li>;
              })}
            </ol>
          </> : eligible.length === 0 ? <p style={{ color: "var(--muted)", margin: 0 }}>No eligible EOIs. Complete payment and KYC checks before preparing the order.</p> : <>
            <form action={saveAllotmentOrderDraft} style={{ display: "grid", gap: 12 }}>
              <input type="hidden" name="projectId" value={project.id} />
              <input type="hidden" name="includeDeferred" value={includeDeferred ? "on" : "off"} />
              {eligible.map(({ eoi }, index) => <input key={eoi.id} type="hidden" name="eoiId" value={eoi.id} />)}
              <label style={{ display: "grid", gap: 5, maxWidth: 360, fontSize: 13 }}>Order method
                <select name="mode" defaultValue={draft?.mode ?? "FIFO"} style={{ padding: 10, border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface)", color: "var(--foreground)" }}>
                  <option value="FIFO">FIFO — payment realised first</option><option value="MANUAL">Manual order — Site Head override</option><option value="RANDOM">Random draw — reproducible seed</option>
                </select>
              </label>
              <div style={{ display: "grid", gap: 8 }}>
                <strong style={{ fontSize: 14 }}>Eligible EOI list {draft ? "(current saved draft may be replaced)" : ""}</strong>
                {eligible.map(({ eoi }, index) => {
                  const currentPosition = displayOrder.indexOf(eoi.id);
                  return <div key={eoi.id} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 90px", gap: 10, alignItems: "center", padding: "9px 0", borderBottom: "1px solid var(--border)" }}>
                    <div><strong style={{ fontSize: 13 }}>{eoi.customer.fullName}</strong><p style={{ color: "var(--muted)", fontSize: 12, margin: "2px 0 0" }}>{eoi.eoiNumber} · Paid {eoi.payment?.paidAt?.toLocaleString("en-IN") ?? "date unavailable"}</p></div>
                    <label style={{ display: "grid", gap: 3, fontSize: 11, color: "var(--muted)" }}>Manual position<input name={"position_" + eoi.id} type="number" min="1" max={eligible.length} defaultValue={currentPosition >= 0 ? currentPosition + 1 : index + 1} style={{ width: "100%", padding: 7, border: "1px solid var(--border)", borderRadius: 7, background: "var(--surface)", color: "var(--foreground)" }} /></label>
                  </div>;
                })}
              </div>
              <label style={{ display: "grid", gap: 5, fontSize: 13 }}>Reason for manual override (required only when Manual order is selected)
                <textarea name="reason" rows={2} maxLength={1000} placeholder="Explain why FIFO order is being changed." style={{ padding: 10, border: "1px solid var(--border)", borderRadius: 8, background: "var(--surface)", color: "var(--foreground)" }} />
              </label>
              <button type="submit" style={{ justifySelf: "start", border: 0, borderRadius: 8, padding: "11px 18px", background: "#0f5b5c", color: "#ffffff", fontWeight: 700, cursor: "pointer", boxShadow: "0 2px 6px rgba(15, 91, 92, 0.2)" }}>Save order draft</button>
            </form>
            {draft && <form action={publishAllotmentOrder}><input type="hidden" name="projectId" value={project.id} /><button type="submit" style={{ border: "1px solid var(--success, #176b3a)", borderRadius: 8, padding: "10px 16px", background: "transparent", color: "var(--success, #176b3a)", fontWeight: 700 }}>Publish and freeze this order</button></form>}
          </>}
        </article>;
      })}
    </section>

    <section style={{ display: "grid", gap: 14 }}>
      <h2>EOI verification queue</h2>
      {rows.length === 0 ? <p style={{ color: "var(--muted)" }}>EOIs for your assigned projects will appear here.</p> : rows.map(({ eoi, eligibility, manualKyc, manualKycConfirmed }) => <article key={eoi.id} style={{ padding: 20, border: "1px solid var(--border)", borderRadius: 12, background: "var(--surface)", display: "grid", gap: 12 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "start", justifyContent: "space-between", gap: 12 }}>
          <div><h3 style={{ fontSize: 18, margin: "0 0 4px" }}>{eoi.customer.fullName}</h3><p style={{ color: "var(--muted)", fontSize: 13, margin: 0 }}>{eoi.eoiNumber} · {eoi.project.name} · {eoi.customer.mobileNumber}</p></div>
          <strong style={{ fontSize: 12, color: eligibility.eligible ? "var(--success, #176b3a)" : "var(--muted)" }}>{eligibility.eligible ? "Eligible for selection" : "Not eligible yet"}</strong>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 18, color: "var(--muted)", fontSize: 13 }}>
          <span>EOI status: <strong style={{ color: "var(--foreground)" }}>{eoi.status.replaceAll("_", " ")}</strong></span>
          <span>Payment: <strong style={{ color: "var(--foreground)" }}>{eoi.payment?.status ?? "Not recorded"}</strong></span>
          {deferredByEoi.has(eoi.id) && <span style={{ color: "var(--warning, #9a6700)" }}>Finance deferred for allotment day</span>}
          <span>EOI amount: <strong style={{ color: "var(--foreground)" }}>{eoi.amount ? `₹${eoi.amount.toString()}` : "—"}</strong></span>
          <span>Created: <strong style={{ color: "var(--foreground)" }}>{eoi.createdAt.toLocaleDateString("en-IN")}</strong></span>
          <span>Payment realised: <strong style={{ color: "var(--foreground)" }}>{eoi.payment?.paidAt?.toLocaleString("en-IN") ?? "Not recorded"}</strong></span>
        </div>
        {manualKyc && <div style={{ padding: 14, borderRadius: 10, border: "1px solid var(--border)", display: "grid", gap: 8 }}>
          <strong>Manual KYC review</strong>
          <p style={{ color: "var(--muted)", fontSize: 13, margin: 0 }}>{manualKycConfirmed ? "Site Head review has been recorded." : "Manual KYC requires Site Head confirmation before the EOI can be prepared for allotment."}</p>
          {!manualKycConfirmed && eoi.status === "ALLOTMENT_PENDING" && eoi.kycCase?.status === "COMPLETED" && <form action={confirmManualKycReview} style={{ display: "grid", gap: 8 }}>
            <input type="hidden" name="eoiId" value={eoi.id} />
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Confirmation note (required)<textarea name="note" required minLength={5} maxLength={1000} rows={2} placeholder="Record the manual document check performed with the Sales Manager." style={{ border: "1px solid var(--border)", borderRadius: 8, padding: 10, background: "var(--surface)", color: "var(--foreground)" }} /></label>
            <button type="submit" style={{ justifySelf: "start", border: 0, borderRadius: 8, padding: "9px 14px", background: "#0f5b5c", color: "#ffffff", fontWeight: 600, cursor: "pointer" }}>Confirm manual KYC</button>
          </form>}
        </div>}
        {!eligibility.eligible && <ul style={{ margin: 0, paddingLeft: 20, color: "var(--muted)", fontSize: 13 }}>{eligibility.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
      </article>)}
    </section>
  </main>;
}
