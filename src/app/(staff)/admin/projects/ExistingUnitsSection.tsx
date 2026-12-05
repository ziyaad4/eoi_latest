"use client";

import { useEffect, useMemo, useState } from "react";
import { deleteInventoryUnit, updateInventoryUnit } from "./actions";
import InventoryCsvActions from "./InventoryCsvActions";
import ProjectTowerFields from "./ProjectTowerFields";

export type UnitStatusValue =
  | "AVAILABLE"
  | "DISCUSSION_HOLD"
  | "MANAGEMENT_HOLD"
  | "SALES_MANAGER_HOLD"
  | "SOLD";

const UNIT_STATUS_OPTIONS: UnitStatusValue[] = [
  "AVAILABLE",
  "DISCUSSION_HOLD",
  "MANAGEMENT_HOLD",
  "SALES_MANAGER_HOLD",
  "SOLD",
];

export type SerializedProject = {
  id: string;
  code: string;
  name: string;
};

export type SerializedTower = {
  id: string;
  projectId: string;
  code: string;
  name: string;
};

export type SerializedUnit = {
  id: string;
  projectId: string;
  towerId: string | null;
  code: string;
  type: string;
  floor: number | null;
  areaSqFt: string | null;
  price: string | null;
  status: UnitStatusValue;
  project: { id: string; name: string; code: string };
  tower: { id: string; name: string; code: string } | null;
};

function unitStatusBadgeClass(status: UnitStatusValue) {
  switch (status) {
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

export default function ExistingUnitsSection({
  units,
  properties,
  towers,
}: {
  units: SerializedUnit[];
  properties: SerializedProject[];
  towers: SerializedTower[];
}) {
  const [search, setSearch] = useState("");
  const [projectFilter, setProjectFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [editingUnit, setEditingUnit] = useState<SerializedUnit | null>(null);

  useEffect(() => {
    const savedScroll = sessionStorage.getItem("admin-projects-scroll-y");
    if (savedScroll !== null) {
      sessionStorage.removeItem("admin-projects-scroll-y");
      const y = Number(savedScroll);
      if (Number.isFinite(y)) {
        window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
      }
    }
  }, []);

  useEffect(() => {
    if (!editingUnit) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setEditingUnit(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingUnit]);

  const filteredUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return units.filter((unit) => {
      if (projectFilter !== "ALL" && unit.projectId !== projectFilter) {
        return false;
      }
      if (statusFilter !== "ALL" && unit.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return [
        unit.code,
        unit.type,
        unit.project.name,
        unit.project.code,
        unit.tower?.name ?? "",
        unit.tower?.code ?? "",
        unit.floor !== null ? `floor ${unit.floor}` : "",
        unit.floor?.toString() ?? "",
      ].some((val) => val.toLowerCase().includes(q));
    });
  }, [units, search, projectFilter, statusFilter]);

  const hasActiveFilters =
    search.trim() !== "" || projectFilter !== "ALL" || statusFilter !== "ALL";

  return (
    <section id="existing-units-section" className="data-section">
      <div className="staff-section-header">
        <h2>Existing inventory units</h2>
        <span className="field-hint">
          Showing {filteredUnits.length} of {units.length} total
        </span>
      </div>

      <InventoryCsvActions />

      <div className="admin-form-card" style={{ marginTop: 14, marginBottom: 16 }}>
        <div className="admin-inventory-toolbar">
          <div className="field" style={{ flex: "1 1 280px" }}>
            <label className="field-label" htmlFor="projects-units-search">
              Search inventory units
            </label>
            <input
              id="projects-units-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search unit code (e.g. U-6-2-4), property, tower, type, or floor…"
            />
          </div>

          <div className="field" style={{ minWidth: 190 }}>
            <label className="field-label" htmlFor="projects-units-property">
              Property
            </label>
            <select
              id="projects-units-property"
              value={projectFilter}
              onChange={(event) => setProjectFilter(event.target.value)}
            >
              <option value="ALL">All properties ({properties.length})</option>
              {properties.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name} ({project.code})
                </option>
              ))}
            </select>
          </div>

          <div className="field" style={{ minWidth: 175 }}>
            <label className="field-label" htmlFor="projects-units-status">
              Status
            </label>
            <select
              id="projects-units-status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="ALL">All statuses</option>
              {UNIT_STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {status.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSearch("");
                setProjectFilter("ALL");
                setStatusFilter("ALL");
              }}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="table-scroll">
        <table className="units-table">
          <thead>
            <tr>
              <th>Unit</th>
              <th>Property &amp; Tower</th>
              <th>Type</th>
              <th>Floor / Area</th>
              <th>Flat price</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {filteredUnits.map((unit) => (
              <tr key={unit.id}>
                <td data-label="Unit">
                  <strong>{unit.code}</strong>
                </td>
                <td data-label="Property & Tower">
                  <div className="staff-member-info">
                    <strong>{unit.project.name}</strong>
                    <span>{unit.tower?.name ?? "No tower"}</span>
                  </div>
                </td>
                <td data-label="Type">{unit.type}</td>
                <td data-label="Floor / Area">
                  <div className="staff-member-info">
                    <strong>{unit.floor !== null ? `Floor ${unit.floor}` : "—"}</strong>
                    <span>{unit.areaSqFt ? `${unit.areaSqFt} sq. ft.` : "—"}</span>
                  </div>
                </td>
                <td data-label="Flat price" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {unit.price
                    ? `₹${Number(unit.price).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
                    : "Not set"}
                </td>
                <td data-label="Status">
                  <span className={unitStatusBadgeClass(unit.status)}>
                    {unit.status === "MANAGEMENT_HOLD"
                      ? "Mgmt Hold"
                      : unit.status === "SALES_MANAGER_HOLD"
                        ? "SM Hold"
                        : unit.status === "DISCUSSION_HOLD"
                          ? "Discussion Hold"
                          : unit.status.replaceAll("_", " ")}
                  </span>
                </td>
                <td data-label="Action">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setEditingUnit(unit)}
                  >
                    Edit
                  </button>
                </td>
              </tr>
            ))}

            {filteredUnits.length === 0 && (
              <tr>
                <td colSpan={7} style={{ textAlign: "center", padding: 32 }}>
                  {units.length === 0
                    ? "No inventory units added yet."
                    : "No inventory units match your search or filter."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {editingUnit && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-unit-modal-title"
          onClick={() => setEditingUnit(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            backgroundColor: "rgba(15, 23, 42, 0.55)",
            backdropFilter: "blur(2px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1.25rem",
          }}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{
              width: "min(94vw, 640px)",
              maxHeight: "90vh",
              overflowY: "auto",
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: "var(--radius)",
              boxShadow: "var(--shadow-raised)",
              padding: "24px",
            }}
          >
            <div
              className="admin-card-head"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                marginBottom: 16,
              }}
            >
              <div>
                <p className="page-eyebrow" style={{ marginBottom: 2 }}>
                  EDIT INVENTORY UNIT
                </p>
                <h3 id="edit-unit-modal-title" style={{ fontSize: "1.25rem" }}>
                  {editingUnit.code} · {editingUnit.project.name}
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setEditingUnit(null)}
              >
                Close
              </button>
            </div>

            <form
              key={editingUnit.id}
              action={updateInventoryUnit}
              style={{
                display: "grid",
                gap: 16,
                maxWidth: "100%",
                margin: 0,
                padding: 0,
                border: 0,
                background: "transparent",
                boxShadow: "none",
              }}
            >
              <input type="hidden" name="id" value={editingUnit.id} />

              <ProjectTowerFields
                projects={properties}
                towers={towers}
                initialProjectId={editingUnit.projectId}
                initialTowerId={editingUnit.towerId}
                idPrefix={`modal-edit-${editingUnit.id}`}
              />

              <div className="field-grid">
                <div className="field">
                  <label className="field-label" htmlFor={`modal-edit-code-${editingUnit.id}`}>
                    Unit number
                  </label>
                  <input
                    id={`modal-edit-code-${editingUnit.id}`}
                    name="code"
                    defaultValue={editingUnit.code}
                    required
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor={`modal-edit-type-${editingUnit.id}`}>
                    Unit type
                  </label>
                  <input
                    id={`modal-edit-type-${editingUnit.id}`}
                    name="type"
                    defaultValue={editingUnit.type}
                    required
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor={`modal-edit-floor-${editingUnit.id}`}>
                    Floor
                  </label>
                  <input
                    id={`modal-edit-floor-${editingUnit.id}`}
                    name="floor"
                    type="number"
                    step="1"
                    defaultValue={editingUnit.floor ?? ""}
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor={`modal-edit-area-${editingUnit.id}`}>
                    Area (sq. ft.)
                  </label>
                  <input
                    id={`modal-edit-area-${editingUnit.id}`}
                    name="areaSqFt"
                    type="number"
                    min="0.01"
                    step="0.01"
                    defaultValue={editingUnit.areaSqFt ?? ""}
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor={`modal-edit-price-${editingUnit.id}`}>
                    Flat price (₹)
                  </label>
                  <input
                    id={`modal-edit-price-${editingUnit.id}`}
                    name="price"
                    type="number"
                    min="0.01"
                    max="9999999999.99"
                    step="0.01"
                    defaultValue={editingUnit.price ?? ""}
                    required
                  />
                </div>

              <div className="field">
                <label className="field-label" htmlFor={`modal-edit-status-${editingUnit.id}`}>
                  Status
                </label>
                <select
                  id={`modal-edit-status-${editingUnit.id}`}
                  name="status"
                  defaultValue={editingUnit.status}
                  required
                >
                  {UNIT_STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {status.replaceAll("_", " ")}
                    </option>
                  ))}
                </select>
              </div>
              </div>

              <div
                className="admin-card-footer"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  marginTop: 4,
                  flexWrap: "wrap",
                }}
              >
                <button
                  type="submit"
                  formAction={deleteInventoryUnit}
                  formNoValidate
                  className="btn btn-danger btn-sm"
                  onClick={(event) => {
                    if (
                      !window.confirm(
                        `Remove flat ${editingUnit.code}? This cannot be undone.`,
                      )
                    ) {
                      event.preventDefault();
                      return;
                    }
                    sessionStorage.setItem(
                      "admin-projects-scroll-y",
                      String(window.scrollY),
                    );
                  }}
                >
                  Remove flat
                </button>
                <div style={{ display: "flex", gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setEditingUnit(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-sm"
                    onClick={() => {
                      sessionStorage.setItem("admin-projects-scroll-y", String(window.scrollY));
                    }}
                  >
                    Save changes
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
