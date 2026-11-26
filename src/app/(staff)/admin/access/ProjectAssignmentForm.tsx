"use client";

import { useState } from "react";

type StaffOption = {
  id: string;
  fullName: string;
  role: string;
};

type ProjectOption = {
  id: string;
  name: string;
  code: string;
};

type Props = {
  staffMembers: StaffOption[];
  projects: ProjectOption[];
  saveAction: (formData: FormData) => void | Promise<void>;
};

export default function ProjectAssignmentForm({
  staffMembers,
  projects,
  saveAction,
}: Props) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");

  const filteredProjects = projects.filter((project) => {
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return `${project.name} ${project.code}`.toLowerCase().includes(query);
  });

  const allSelected =
    projects.length > 0 && projects.every((project) => selectedIds.includes(project.id));

  function toggleProject(projectId: string) {
    setSelectedIds((prev) =>
      prev.includes(projectId)
        ? prev.filter((id) => id !== projectId)
        : [...prev, projectId],
    );
  }

  function handleAddAll() {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(projects.map((project) => project.id));
    }
  }

  return (
    <form action={saveAction} className="admin-form-card project-assign-form">
      <div className="admin-card-head">
        <div className="project-assign-head-row">
          <h2 id="project-assignment-heading">Project assignments</h2>
          <span className="badge badge-primary">
            {selectedIds.length} of {projects.length} selected
          </span>
        </div>
        <p className="field-hint">
          Map active projects to a staff member in one batch and set management access.
        </p>
      </div>

      <div className="field">
        <label className="field-label" htmlFor="assignment-staff">
          Staff member
        </label>
        <select id="assignment-staff" name="staffId" required defaultValue="">
          <option value="" disabled>
            Select staff
          </option>
          {staffMembers.map((member) => (
            <option key={member.id} value={member.id}>
              {member.fullName} — {member.role.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <div className="project-assign-toolbar">
          <span className="field-label">Projects</span>
          <div className="project-assign-toolbar-actions">
            {selectedIds.length > 0 && (
              <button
                type="button"
                className="project-assign-clear-btn"
                onClick={() => setSelectedIds([])}
              >
                Clear
              </button>
            )}
            <label className="project-assign-all-toggle">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={handleAddAll}
                disabled={projects.length === 0}
              />
              <span>Add all ({projects.length})</span>
            </label>
          </div>
        </div>

        <input
          type="search"
          placeholder="Search projects by name or code…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <div className="project-assign-list">
          {filteredProjects.length > 0 ? (
            filteredProjects.map((project) => {
              const checked = selectedIds.includes(project.id);
              return (
                <label
                  key={project.id}
                  className={`project-assign-item${checked ? " is-selected" : ""}`}
                >
                  <input
                    type="checkbox"
                    name="projectIds"
                    value={project.id}
                    checked={checked}
                    onChange={() => toggleProject(project.id)}
                  />
                  <span className="project-assign-item-copy">
                    <strong>{project.name}</strong>
                    <span className="project-assign-code">{project.code}</span>
                  </span>
                </label>
              );
            })
          ) : (
            <p className="field-hint project-assign-empty">
              No matching projects found.
            </p>
          )}
        </div>
      </div>

      <div className="project-assign-option-box">
        <label className="project-assign-manage-toggle">
          <input type="checkbox" name="canManage" />
          <span>
            <strong>Allow project management operations</strong>
            <small>Grants elevated project management privileges on selected projects</small>
          </span>
        </label>
      </div>

      <div className="field">
        <label className="field-label" htmlFor="assignment-reason">
          Business reason
        </label>
        <textarea
          id="assignment-reason"
          name="reason"
          rows={3}
          required
          minLength={5}
          maxLength={500}
          placeholder="Explain why this project assignment is required…"
        />
      </div>

      <div className="admin-card-footer project-assign-footer">
        <span className="field-hint">
          {selectedIds.length === 0
            ? "Select at least one project to enable saving."
            : `Ready to assign ${selectedIds.length} ${selectedIds.length === 1 ? "project" : "projects"}.`}
        </span>
        <button type="submit" className="btn" disabled={selectedIds.length === 0}>
          Save assignment{selectedIds.length > 1 ? ` (${selectedIds.length})` : ""}
        </button>
      </div>
    </form>
  );
}
