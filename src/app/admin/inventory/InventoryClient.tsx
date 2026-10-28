
"use client";

import { useCallback, useEffect, useState } from "react";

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
  availability: "AVAILABLE" | "HELD" | "SOLD" | "UNAVAILABLE";
  tower: {
    code: string;
    name: string;
  } | null;
  hold: {
    id: string;
    eoiId: string;
    heldAt: string;
    expiresAt: string;
  } | null;
};

type Props = {
  projects: Project[];
};

const badgeColors: Record<string, { bg: string; text: string }> = {
  AVAILABLE: { bg: "#e4f6eb", text: "#176b3a" },
  HELD: { bg: "#fff0d6", text: "#895600" },
  SOLD: { bg: "#fbe5e5", text: "#a32121" },
  UNAVAILABLE: { bg: "#eeeeee", text: "#555555" },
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
      HELD: 0,
      SOLD: 0,
      UNAVAILABLE: 0,
    },
  );

  const selectStyle = {
    padding: "10px 12px",
    border: "1px solid #ddd",
    borderRadius: 8,
    background: "#fff",
    color: "#222",
    minHeight: 42,
  } as const;

  if (projects.length === 0) {
    return (
      <section
        style={{
          padding: 28,
          border: "1px solid #e5e5e5",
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
            ["HELD", "On hold", counts.HELD],
            ["SOLD", "Sold", counts.SOLD],
            ["UNAVAILABLE", "Unavailable", counts.UNAVAILABLE],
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
                ? "2px solid #8b2635"
                : "1px solid #e5e5e5",
              borderRadius: 12,
              background: "#fff",
              cursor: "pointer",
              color: "#222",
            }}
          >
            <div style={{ fontSize: 13, color: "#666" }}>{label}</div>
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

        <span style={{ color: "#666", fontSize: 13, alignSelf: "center" }}>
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
            background: "#fbe5e5",
            color: "#a32121",
            borderRadius: 8,
          }}
        >
          {error}
        </div>
      )}

      <div
        className="table-scroll"
        style={{
          border: "1px solid #e5e5e5",
          borderRadius: 12,
        }}
      >
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            tableLayout: "fixed",
            textAlign: "left",
          }}
        >
          <thead style={{ background: "#f8f6f6" }}>
            <tr>
              {[
                "Flat",
                "Tower",
                "Floor",
                "Type",
                "Area (sq ft)",
                "Availability",
                "Hold expiry",
              ].map((heading) => (
                <th
                  key={heading}
                  style={{
                    padding: "14px 16px",
                    fontSize: 12,
                    color: "#555",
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
                <tr key={unit.id} style={{ borderTop: "1px solid #eee" }}>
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
                      {unit.availability.replace("_", " ")}
                    </span>
                  </td>
                  <td data-label="Hold expiry" style={{ padding: 16 }}>
                    {unit.hold
                      ? new Date(unit.hold.expiresAt).toLocaleString()
                      : "—"}
                  </td>
                </tr>
              );
            })}

            {!loading && filteredInventory.length === 0 && (
              <tr>
                <td
                  colSpan={7}
                  style={{
                    textAlign: "center",
                    padding: 36,
                    color: "#666",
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
