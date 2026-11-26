"use client";

import { useCallback, useEffect, useState } from "react";
import { createManagementHoldAction, releaseManagementHoldAction } from "./actions";

type Project = {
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
  status: string;
  availability: "AVAILABLE" | "SOLD" | "DISCUSSION_HOLD" | "MANAGEMENT_HOLD" | "SALES_MANAGER_HOLD";
  tower: {
    code: string;
    name: string;
  } | null;
  hold: {
    id: string;
    eoiId: string | null;
    heldAt: string;
    expiresAt: string | null;
  } | null;
};

type Props = {
  projects: Project[];
};

function availabilityBadgeClass(availability: InventoryUnit["availability"]) {
  switch (availability) {
    case "AVAILABLE":
      return "badge badge-success";
    case "SOLD":
      return "badge badge-danger";
    case "DISCUSSION_HOLD":
    case "MANAGEMENT_HOLD":
      return "badge badge-warning";
    case "SALES_MANAGER_HOLD":
      return "badge badge-info";
    default:
      return "badge";
  }
}

export default function InventoryClient({ projects }: Props) {
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [inventory, setInventory] = useState<InventoryUnit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const loadInventory = useCallback(async () => {
    if (!projectId) {
      setInventory([]);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/inventory`,
        { cache: "no-store" },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error ?? "Unable to load inventory.");
      }

      setInventory(data.inventory);
      setLastUpdated(new Date());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong.",
      );
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    const timeout = window.setTimeout(() => void loadInventory(), 0);
    return () => window.clearTimeout(timeout);
  }, [loadInventory]);

  const normalizedSearch = search.trim().toLowerCase();

  const filteredInventory = inventory.filter((unit) => {
    const matchesStatus =
      filter === "ALL" || unit.availability === filter;

    const matchesSearch = [
      unit.code,
      unit.type,
      unit.tower?.name ?? "",
      unit.tower?.code ?? "",
      unit.floor?.toString() ?? "",
    ].some((value) => value.toLowerCase().includes(normalizedSearch));

    return matchesStatus && matchesSearch;
  });

  const counts = inventory.reduce(
    (result, unit) => {
      result[unit.availability]++;
      return result;
    },
    {
      AVAILABLE: 0,
      DISCUSSION_HOLD: 0,
      MANAGEMENT_HOLD: 0,
      SALES_MANAGER_HOLD: 0,
      SOLD: 0,
    },
  );

  if (projects.length === 0) {
    return (
      <div className="empty-state">
        <strong>No active projects</strong>
        <p>Create or activate a project before viewing its inventory.</p>
      </div>
    );
  }

  return (
    <section className="data-section">
      <div className="admin-form-card" style={{ marginBottom: 20 }}>
        <div className="admin-inventory-toolbar">
          <div className="field" style={{ flex: "1 1 280px" }}>
            <label className="field-label" htmlFor="inventory-project-select">
              Select project
            </label>
            <select
              id="inventory-project-select"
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
            <label className="field-label" htmlFor="inventory-search-input">
              Search units
            </label>
            <input
              id="inventory-search-input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search flat, tower, floor or type…"
            />
          </div>

          <div className="admin-inventory-refresh">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void loadInventory()}
              disabled={loading}
              aria-busy={loading || undefined}
            >
              {loading ? "Refreshing…" : "Refresh inventory"}
            </button>
            <span className="field-hint">
              {lastUpdated
                ? `Updated ${lastUpdated.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}`
                : "Not yet loaded"}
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
              <th>Management hold</th>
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
                      ? new Date(unit.hold.expiresAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
                      : "Manual release"
                    : "—"}
                </td>
                <td data-label="Management hold">
                  {unit.status === "AVAILABLE" ? (
                    <form
                      action={createManagementHoldAction.bind(null, projectId, unit.id)}
                      className="staff-role-form"
                    >
                      <input
                        name="reason"
                        required
                        maxLength={1000}
                        placeholder="Reason for hold"
                        aria-label={`Reason for management hold on ${unit.code}`}
                        className="admin-table-input"
                      />
                      <button type="submit" className="btn btn-sm">
                        Hold
                      </button>
                    </form>
                  ) : unit.status === "MANAGEMENT_HOLD" && unit.hold ? (
                    <form
                      action={releaseManagementHoldAction.bind(null, projectId, unit.hold.id)}
                      className="staff-role-form"
                    >
                      <input
                        name="reason"
                        required
                        maxLength={1000}
                        placeholder="Release reason"
                        aria-label={`Reason for releasing management hold on ${unit.code}`}
                        className="admin-table-input"
                      />
                      <button type="submit" className="btn btn-secondary btn-sm">
                        Release
                      </button>
                    </form>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}

            {!loading && filteredInventory.length === 0 && (
              <tr>
                <td colSpan={8} style={{ textAlign: "center", padding: 36 }}>
                  {error
                    ? "Inventory could not be loaded."
                    : "No inventory units match your filters."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
