"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  updateAllotmentReminderCadence,
  updateProjectEoiAmount,
  updateUnitTypeEoiAmount,
} from "./actions";

export type SettingsProjectItem = {
  id: string;
  code: string;
  name: string;
  status: string;
  eoiAmount: string;
  unitTypes: {
    id: string;
    name: string;
    currentAmount: string;
    version: number | null;
  }[];
  cadence: {
    days7: number;
    days3: number;
    hours24: number;
  };
};

export default function ProjectSettingsSearchClient({
  projects,
}: {
  projects: SettingsProjectItem[];
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((project) => {
      const matchesStatus =
        statusFilter === "ALL" || project.status === statusFilter;
      if (!matchesStatus) return false;
      if (!q) return true;
      return (
        project.name.toLowerCase().includes(q) ||
        project.code.toLowerCase().includes(q) ||
        project.unitTypes.some((ut) => ut.name.toLowerCase().includes(q))
      );
    });
  }, [projects, query, statusFilter]);

  return (
    <>
      <section className="data-section" aria-label="Filter buildings and projects">
        <div className="admin-form-card">
          <div className="admin-inventory-toolbar">
            <div className="field" style={{ flex: "1 1 320px" }}>
              <label className="field-label" htmlFor="settings-building-search">
                Search building or project
              </label>
              <input
                id="settings-building-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Type building name, project code (e.g. PRJ-APEX), or unit type (e.g. 2 BHK)…"
              />
            </div>

            <div className="field" style={{ minWidth: 180 }}>
              <label className="field-label" htmlFor="settings-status-filter">
                Status
              </label>
              <select
                id="settings-status-filter"
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as "ALL" | "ACTIVE" | "INACTIVE")
                }
              >
                <option value="ALL">All ({projects.length})</option>
                <option value="ACTIVE">
                  Active ({projects.filter((p) => p.status === "ACTIVE").length})
                </option>
                <option value="INACTIVE">
                  Inactive ({projects.filter((p) => p.status === "INACTIVE").length})
                </option>
              </select>
            </div>

            {(query || statusFilter !== "ALL") && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setQuery("");
                  setStatusFilter("ALL");
                }}
              >
                Clear filter
              </button>
            )}
          </div>

          <div className="staff-section-header">
            <span className="field-hint">
              Showing {filteredProjects.length} of {projects.length} building
              {projects.length === 1 ? "" : "s"} across EOI pricing and reminder schedules
            </span>
          </div>
        </div>
      </section>

      <section className="data-section" aria-labelledby="unit-type-eoi-settings">
        <div className="staff-section-header">
          <h2 id="unit-type-eoi-settings">EOI amounts by Unit Type</h2>
          <span className="field-hint">
            Used by Sales EOI capture and customer EOI links; saving creates a new price version
          </span>
        </div>

        {filteredProjects.length === 0 ? (
          <div className="empty-state" style={{ marginTop: 14 }}>
            <strong>No matching buildings found</strong>
            <p>Try a different building name, project code, or clear your search filter.</p>
          </div>
        ) : (
          <div className="admin-settings-groups">
            {filteredProjects.map((project) => (
              <div key={project.id} className="admin-project-settings-block">
                <div className="admin-project-settings-title">
                  <h3>{project.name}</h3>
                  <span className="badge">{project.code}</span>
                  <span
                    className={
                      project.status === "ACTIVE" ? "badge badge-success" : "badge"
                    }
                  >
                    {project.status}
                  </span>
                </div>

                {project.unitTypes.length === 0 ? (
                  <div className="empty-state">
                    <strong>No active Unit Types</strong>
                    <p>Configure active Unit Types for {project.name} before setting EOI pricing.</p>
                  </div>
                ) : (
                  <div className="admin-settings-grid">
                    {project.unitTypes.map((unitType) => (
                      <form
                        action={updateUnitTypeEoiAmount}
                        className="admin-form-card"
                        key={unitType.id}
                      >
                        <input type="hidden" name="unitTypeId" value={unitType.id} />
                        <div className="admin-card-head">
                          <div className="admin-card-head-row">
                            <h4>{unitType.name}</h4>
                            {unitType.version !== null ? (
                              <span className="badge badge-info">
                                v{unitType.version} · ₹{unitType.currentAmount}
                              </span>
                            ) : (
                              <span className="badge badge-warning">Not set</span>
                            )}
                          </div>
                          <p className="field-hint">
                            {unitType.version !== null
                              ? `Active EOI deposit: ₹${unitType.currentAmount}`
                              : "No EOI amount configured yet"}
                          </p>
                        </div>

                        <div className="field">
                          <label className="field-label" htmlFor={`ut-amount-${unitType.id}`}>
                            New EOI amount (₹)
                          </label>
                          <input
                            id={`ut-amount-${unitType.id}`}
                            name="amount"
                            type="number"
                            min="0.01"
                            max="9999999999.99"
                            step="0.01"
                            defaultValue={unitType.currentAmount}
                            required
                          />
                        </div>

                        <div className="admin-card-footer">
                          <button type="submit" className="btn btn-sm">
                            {unitType.version !== null ? "Update amount" : "Set amount"}
                          </button>
                        </div>
                      </form>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="data-section" aria-labelledby="project-eoi-settings">
        <div className="staff-section-header">
          <h2 id="project-eoi-settings">Legacy project-level EOI amount</h2>
          <span className="field-hint">Retained for compatibility with legacy records</span>
        </div>

        {projects.length === 0 ? (
          <div className="empty-state">
            <strong>No projects created yet</strong>
            <p>Create a project first to configure legacy EOI defaults.</p>
            <Link href="/admin/projects" className="btn btn-secondary btn-sm">
              Create a project
            </Link>
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="empty-state" style={{ marginTop: 14 }}>
            <strong>No matching buildings found</strong>
            <p>Clear the search bar above to view all buildings.</p>
          </div>
        ) : (
          <div className="admin-settings-grid">
            {filteredProjects.map((project) => (
              <form
                action={updateProjectEoiAmount}
                className="admin-form-card"
                key={project.id}
              >
                <input type="hidden" name="projectId" value={project.id} />
                <div className="admin-card-head">
                  <div className="admin-card-head-row">
                    <h3>{project.name}</h3>
                    <span
                      className={
                        project.status === "ACTIVE" ? "badge badge-success" : "badge"
                      }
                    >
                      {project.status}
                    </span>
                  </div>
                  <p className="field-hint">{project.code}</p>
                </div>

                <div className="field">
                  <label className="field-label" htmlFor={`eoi-amount-${project.id}`}>
                    EOI amount (₹)
                  </label>
                  <input
                    id={`eoi-amount-${project.id}`}
                    name="eoiAmount"
                    type="number"
                    min="0"
                    max="9999999999.99"
                    step="0.01"
                    defaultValue={project.eoiAmount}
                    required
                  />
                </div>

                <div className="admin-card-footer">
                  <button type="submit" className="btn btn-secondary btn-sm">
                    Save amount
                  </button>
                </div>
              </form>
            ))}
          </div>
        )}
      </section>

      <section className="data-section" aria-labelledby="allotment-reminders">
        <div className="staff-section-header">
          <h2 id="allotment-reminders">Allotment invitation reminders</h2>
          <span className="field-hint">
            Hours before scheduled allotment (defaults: 168, 72, and 24 hours)
          </span>
        </div>

        {filteredProjects.length === 0 ? (
          <div className="empty-state" style={{ marginTop: 14 }}>
            <strong>No matching buildings found</strong>
            <p>Clear the search bar above to view all buildings.</p>
          </div>
        ) : (
          <div className="admin-settings-grid">
            {filteredProjects.map((project) => (
              <form
                action={updateAllotmentReminderCadence}
                className="admin-form-card"
                key={project.id}
              >
                <input type="hidden" name="projectId" value={project.id} />
                <div className="admin-card-head">
                  <div className="admin-card-head-row">
                    <h3>{project.name}</h3>
                    <span className="badge">{project.code}</span>
                  </div>
                </div>

                <div className="field-grid">
                  <div className="field">
                    <label className="field-label" htmlFor={`rem-7-${project.id}`}>
                      First reminder (hrs)
                    </label>
                    <input
                      id={`rem-7-${project.id}`}
                      name="days7"
                      type="number"
                      min="1"
                      max="2160"
                      defaultValue={project.cadence.days7}
                      required
                    />
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor={`rem-3-${project.id}`}>
                      Second reminder (hrs)
                    </label>
                    <input
                      id={`rem-3-${project.id}`}
                      name="days3"
                      type="number"
                      min="1"
                      max="2160"
                      defaultValue={project.cadence.days3}
                      required
                    />
                  </div>

                  <div className="field kv-wide">
                    <label className="field-label" htmlFor={`rem-24-${project.id}`}>
                      Final reminder (hrs)
                    </label>
                    <input
                      id={`rem-24-${project.id}`}
                      name="hours24"
                      type="number"
                      min="1"
                      max="2160"
                      defaultValue={project.cadence.hours24}
                      required
                    />
                  </div>
                </div>

                <div className="admin-card-footer">
                  <button type="submit" className="btn btn-sm">
                    Save reminder cadence
                  </button>
                </div>
              </form>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
