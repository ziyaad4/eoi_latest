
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

const badgeColors: Record<string, { bg: string; text: string }> = {
  AVAILABLE: { bg: "var(--success-bg)", text: "var(--success-text)" },
  DISCUSSION_HOLD: { bg: "var(--warning-bg)", text: "var(--warning-text)" },
  MANAGEMENT_HOLD: { bg: "var(--status-management)", text: "var(--ink)" },
  SALES_MANAGER_HOLD: { bg: "var(--status-sm-hold)", text: "var(--ink)" },
  SOLD: { bg: "var(--danger-bg)", text: "var(--danger-text)" },
};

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

  const selectStyle = {
    padding: "10px 12px",
    border: "1px solid var(--border-strong)",
    borderRadius: 8,
    background: "var(--surface)",
    color: "var(--ink)",
    minHeight: 42,
  } as const;

  if (projects.length === 0) {
    return (
      <section
        style={{
          padding: 28,
          border: "1px solid var(--border)",
          borderRadius: 12,
        }}
      >
        <h2>No active projects</h2>
        <p>Create or activate a project before viewing its inventory.</p>
      </section>
    );
  }

  return (
    <section>
      <div
        style={{
          display: "flex",
          gap: 12,
          alignItems: "center",
          flexWrap: "wrap",
          marginBottom: 24,
        }}
      >
        <label style={{ display: "grid", gap: 6, flex: "1 1 260px" }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Project</span>
          <select
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            style={selectStyle}
          >
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.code} — {project.name}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={() => void loadInventory()}
          disabled={loading}
          style={{
            ...selectStyle,
            cursor: loading ? "wait" : "pointer",
            marginTop: 22,
          }}
        >
          {loading ? "Refreshing..." : "Refresh inventory"}
        </button>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: 14,
          marginBottom: 24,
        }}
      >
        {(
          [
            ["ALL", "Total units", inventory.length],
            ["AVAILABLE", "Available", counts.AVAILABLE],
            ["DISCUSSION_HOLD", "Discussion hold", counts.DISCUSSION_HOLD],
            ["MANAGEMENT_HOLD", "Management hold", counts.MANAGEMENT_HOLD],
            ["SALES_MANAGER_HOLD", "Sales Manager hold", counts.SALES_MANAGER_HOLD],
            ["SOLD", "Sold", counts.SOLD],
          ] as const
        ).map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            style={{
              textAlign: "left",
              padding: 18,
              border: filter === key
                ? "2px solid var(--primary)"
                : "1px solid var(--border)",
              borderRadius: 12,
              background: "var(--surface)",
              cursor: "pointer",
              color: "var(--ink)",
            }}
          >
            <div style={{ fontSize: 13, color: "var(--muted)" }}>{label}</div>
            <div style={{ fontSize: 28, fontWeight: 700, marginTop: 6 }}>
              {count}
            </div>
          </button>
        ))}
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          marginBottom: 16,
        }}
      >
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search flat, tower, floor or type..."
          aria-label="Search inventory"
          style={{ ...selectStyle, flex: "1 1 280px" }}
        />

        <span style={{ color: "var(--muted)", fontSize: 13, alignSelf: "center" }}>
          {lastUpdated
            ? `Updated ${lastUpdated.toLocaleTimeString()}`
            : "Not yet loaded"}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          style={{
            padding: 14,
            marginBottom: 16,
            background: "var(--danger-bg)",
            color: "var(--danger-text)",
            borderRadius: 8,
          }}
        >
          {error}
        </div>
      )}

      <div
        className="table-scroll inventory-table-scroll"
        style={{
          display: "block",
          width: "100%",
          maxWidth: "100%",
          minWidth: 0,
          overflow: "visible",
          border: "1px solid var(--border)",
          borderRadius: 12,
        }}
      >
        <table
          className="inventory-table"
          style={{
            width: "100%",
            minWidth: 0,
            borderCollapse: "collapse",
            tableLayout: "auto",
            textAlign: "left",
          }}
        >
          <thead style={{ background: "var(--surface-muted)" }}>
            <tr>
              {[
                "Flat",
                "Tower",
                "Floor",
                "Type",
                "Area (sq ft)",
                "Availability",
                "Hold expiry",
                "Management hold",
              ].map((heading) => (
                <th
                  key={heading}
                  style={{
                    padding: "14px 16px",
                    fontSize: 12,
                    color: "var(--muted)",
                  }}
                >
                  {heading}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {filteredInventory.map((unit) => {
              const colors = badgeColors[unit.availability];

              return (
                <tr key={unit.id} style={{ borderTop: "1px solid var(--border)" }}>
                  <td data-label="Flat" style={{ padding: 16, fontWeight: 600 }}>
                    {unit.code}
                  </td>
                  <td data-label="Tower" style={{ padding: 16 }}>
                    {unit.tower?.name ?? unit.tower?.code ?? "—"}
                  </td>
                  <td data-label="Floor" style={{ padding: 16 }}>{unit.floor ?? "—"}</td>
                  <td data-label="Type" style={{ padding: 16 }}>{unit.type}</td>
                  <td data-label="Area (sq ft)" style={{ padding: 16 }}>{unit.areaSqFt ?? "—"}</td>
                  <td data-label="Availability" style={{ padding: 16 }}>
                    <span
                      style={{
                        background: colors.bg,
                        color: colors.text,
                        padding: "5px 9px",
                        borderRadius: 20,
                        fontSize: 12,
                        fontWeight: 600,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {unit.availability.replaceAll("_", " ")}
                    </span>
                  </td>
                  <td data-label="Hold expiry" style={{ padding: 16 }}>
                    {unit.hold
                      ? unit.hold.expiresAt
                        ? new Date(unit.hold.expiresAt).toLocaleString()
                        : "Manual release"
                      : "—"}
                  </td>
                  <td data-label="Management hold" style={{ padding: 12 }}>
                    {unit.status === "AVAILABLE" ? (
                      <form action={createManagementHoldAction.bind(null, projectId, unit.id)} style={{ display: "grid", gap: 6, minWidth: 160 }}>
                        <input name="reason" required maxLength={1000} placeholder="Reason for hold" aria-label={`Reason for management hold on ${unit.code}`} style={{ ...selectStyle, minHeight: 34, padding: "6px 8px" }} />
                        <button type="submit" style={{ ...selectStyle, minHeight: 34, padding: "6px 8px", cursor: "pointer" }}>Place management hold</button>
                      </form>
                    ) : unit.status === "MANAGEMENT_HOLD" && unit.hold ? (
                      <form action={releaseManagementHoldAction.bind(null, projectId, unit.hold.id)} style={{ display: "grid", gap: 6, minWidth: 160 }}>
                        <input name="reason" required maxLength={1000} placeholder="Release reason" aria-label={`Reason for releasing management hold on ${unit.code}`} style={{ ...selectStyle, minHeight: 34, padding: "6px 8px" }} />
                        <button type="submit" style={{ ...selectStyle, minHeight: 34, padding: "6px 8px", cursor: "pointer" }}>Release management hold</button>
                      </form>
                    ) : "—"}
                  </td>
                </tr>
              );
            })}

            {!loading && filteredInventory.length === 0 && (
              <tr>
                <td
                  colSpan={8}
                  style={{
                    textAlign: "center",
                    padding: 36,
                    color: "var(--muted)",
                  }}
                >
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
