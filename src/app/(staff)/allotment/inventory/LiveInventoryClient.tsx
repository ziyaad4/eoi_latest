"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type ProjectOption = {
  id: string;
  code: string;
  name: string;
};

type InventoryUnit = {
  id: string;
  code: string;
  floor: number | null;
  type: string;
  areaSqFt: string | null;
  tower: {
    code: string;
    name: string;
  } | null;
  status: string;
  availability: string;
  hold: {
    id: string;
    eoiId: string | null;
    heldAt: string;
    expiresAt: string | null;
  } | null;
};

const POLL_INTERVAL_MS = 5000;

function availabilityBadgeClass(status: string) {
  if (status === "AVAILABLE") return "badge badge-success";
  if (status === "SOLD") return "badge badge-danger";
  if (status === "DISCUSSION_HOLD" || status === "MANAGEMENT_HOLD") {
    return "badge badge-warning";
  }
  return "badge badge-primary";
}

export default function LiveInventoryClient({
  projects,
}: {
  projects: ProjectOption[];
}) {
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [inventory, setInventory] = useState<InventoryUnit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const loadInventory = useCallback(async (showSpinner = false) => {
    if (!projectId) return;
    if (showSpinner) setLoading(true);
    try {
      const response = await fetch(
        `/api/allotment/inventory?projectId=${encodeURIComponent(projectId)}`,
        { cache: "no-store" },
      );
      const data = (await response.json()) as {
        inventory?: InventoryUnit[];
        error?: string;
      };
      if (!response.ok || !data.inventory) {
        setError(data.error ?? "Unable to load live inventory.");
        return;
      }
      setError("");
      setInventory(data.inventory);
      setLastUpdated(new Date());
    } catch {
      setError("Unable to load live inventory.");
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    const initial = window.setTimeout(() => {
      void loadInventory(true);
    }, 0);
    return () => window.clearTimeout(initial);
  }, [loadInventory]);

  useEffect(() => {
    if (!autoRefresh || !projectId) return;

    function refreshIfVisible() {
      if (document.visibilityState === "visible") {
        void loadInventory(false);
      }
    }

    const timer = window.setInterval(refreshIfVisible, POLL_INTERVAL_MS);
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [autoRefresh, loadInventory, projectId]);

  const counts = useMemo(
    () => ({
      AVAILABLE: inventory.filter((u) => u.status === "AVAILABLE").length,
      DISCUSSION_HOLD: inventory.filter((u) => u.status === "DISCUSSION_HOLD").length,
      MANAGEMENT_HOLD: inventory.filter((u) => u.status === "MANAGEMENT_HOLD").length,
      SALES_MANAGER_HOLD: inventory.filter((u) => u.status === "SALES_MANAGER_HOLD").length,
      SOLD: inventory.filter((u) => u.status === "SOLD").length,
    }),
    [inventory],
  );

  const filteredInventory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((unit) => {
      if (filter !== "ALL" && unit.status !== filter) return false;
      if (!q) return true;
      return (
        unit.code.toLowerCase().includes(q) ||
        unit.type.toLowerCase().includes(q) ||
        (unit.tower?.name?.toLowerCase().includes(q) ?? false) ||
        (unit.tower?.code?.toLowerCase().includes(q) ?? false) ||
        (unit.floor !== null && String(unit.floor).includes(q))
      );
    });
  }, [filter, inventory, search]);

  return (
    <section>
      <div className="admin-form-card" style={{ marginBottom: 20 }}>
        <div className="admin-inventory-toolbar">
          <div className="field" style={{ flex: "1 1 280px" }}>
            <label className="field-label" htmlFor="live-inventory-project-select">
              Select project
            </label>
            <select
              id="live-inventory-project-select"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
            >
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.code} — {project.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field" style={{ flex: "1 1 280px" }}>
            <label className="field-label" htmlFor="live-inventory-search">
              Search units
            </label>
            <input
              id="live-inventory-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search flat, tower, floor or type…"
            />
          </div>

          <div className="admin-inventory-refresh">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void loadInventory(true)}
              disabled={loading}
              aria-busy={loading || undefined}
            >
              {loading ? "Refreshing…" : "Refresh now"}
            </button>
            <label className="admin-checkbox-row" style={{ minHeight: 40 }}>
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(event) => setAutoRefresh(event.target.checked)}
              />
              <span>Auto-sync (5s)</span>
            </label>
            <span className="field-hint">
              {lastUpdated
                ? `Updated ${lastUpdated.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}`
                : "Loading…"}
            </span>
          </div>
        </div>
      </div>

      <div className="admin-inventory-kpis">
        {(
          [
            ["ALL", "Total units", inventory.length, ""],
            ["AVAILABLE", "Available", counts.AVAILABLE, "stat-card-success"],
            ["DISCUSSION_HOLD", "Discussion hold", counts.DISCUSSION_HOLD, "stat-card-warning"],
            ["MANAGEMENT_HOLD", "Management hold", counts.MANAGEMENT_HOLD, "stat-card-warning"],
            ["SALES_MANAGER_HOLD", "SM hold", counts.SALES_MANAGER_HOLD, ""],
            ["SOLD", "Sold", counts.SOLD, "stat-card-danger"],
          ] as const
        ).map(([key, label, count, tone]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`stat-card admin-kpi-filter ${tone} ${filter === key ? "is-selected" : ""}`}
          >
            <p>{label}</p>
            <strong>{count}</strong>
          </button>
        ))}
      </div>

      {error && (
        <p className="alert alert-danger" role="alert">
          {error}
        </p>
      )}

      <div className="table-scroll inventory-table-scroll">
        <table className="inventory-table">
          <thead>
            <tr>
              <th>Flat</th>
              <th>Tower</th>
              <th>Floor</th>
              <th>Type</th>
              <th>Area (sq ft)</th>
              <th>Availability</th>
              <th>Hold expiry</th>
            </tr>
          </thead>

          <tbody>
            {filteredInventory.map((unit) => (
              <tr key={unit.id}>
                <td data-label="Flat">
                  <strong>{unit.code}</strong>
                </td>
                <td data-label="Tower">
                  {unit.tower?.name ?? unit.tower?.code ?? "—"}
                </td>
                <td data-label="Floor">{unit.floor ?? "—"}</td>
                <td data-label="Type">{unit.type}</td>
                <td data-label="Area (sq ft)">{unit.areaSqFt ?? "—"}</td>
                <td data-label="Availability">
                  <span className={availabilityBadgeClass(unit.availability)}>
                    {unit.availability.replaceAll("_", " ")}
                  </span>
                </td>
                <td data-label="Hold expiry">
                  {unit.hold
                    ? unit.hold.expiresAt
                      ? new Date(unit.hold.expiresAt).toLocaleString("en-IN", {
                          timeZone: "Asia/Kolkata",
                        })
                      : "Manual release"
                    : "—"}
                </td>
              </tr>
            ))}

            {filteredInventory.length === 0 && (
              <tr>
                <td colSpan={7}>
                  {loading ? "Loading live inventory…" : "No inventory units match this filter."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
