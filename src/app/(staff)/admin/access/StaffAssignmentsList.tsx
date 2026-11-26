"use client";

import { useEffect, useState } from "react";

export type StaffAssignmentGroup = {
  staffId: string;
  staffName: string;
  staffRole: string;
  isActive: boolean;
  projects: {
    accessId: string;
    projectId: string;
    projectName: string;
    projectCode: string;
    canManage: boolean;
  }[];
};

type Props = {
  groups: StaffAssignmentGroup[];
  revokeProjectAction: (formData: FormData) => void | Promise<void>;
  revokeAllAction: (formData: FormData) => void | Promise<void>;
};

export default function StaffAssignmentsList({
  groups,
  revokeProjectAction,
  revokeAllAction,
}: Props) {
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);

  const activeGroup = groups.find((g) => g.staffId === selectedStaffId) ?? null;

  useEffect(() => {
    if (!activeGroup) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSelectedStaffId(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeGroup]);

  if (groups.length === 0) {
    return (
      <div className="empty-state">
        <strong>No project assignments yet</strong>
        <p>Use the form on the left to map staff members to projects.</p>
      </div>
    );
  }

  return (
    <>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Staff</th>
              <th>Assigned projects</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => (
              <tr key={group.staffId}>
                <td data-label="Staff">
                  <button
                    type="button"
                    onClick={() => setSelectedStaffId(group.staffId)}
                    className="staff-access-trigger"
                  >
                    {group.staffName}
                  </button>
                </td>
                <td data-label="Assigned projects">
                  <span className="badge badge-info">
                    {group.projects.length}{" "}
                    {group.projects.length === 1 ? "project" : "projects"}
                  </span>
                </td>
                <td data-label="Status">
                  {group.isActive ? (
                    <span className="badge badge-success">Active</span>
                  ) : (
                    <span className="badge badge-danger">Inactive</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {activeGroup && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-access-modal-title"
          onClick={() => setSelectedStaffId(null)}
          className="staff-access-backdrop"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="staff-access-modal"
          >
            <div className="staff-access-modal-head">
              <div>
                <p className="page-eyebrow">
                  {activeGroup.staffRole.replaceAll("_", " ")} · {activeGroup.projects.length} ASSIGNED
                </p>
                <h2 id="staff-access-modal-title">{activeGroup.staffName}</h2>
              </div>

              <div className="staff-access-modal-actions">
                <form action={revokeAllAction}>
                  <input type="hidden" name="staffId" value={activeGroup.staffId} />
                  <button type="submit" className="btn btn-danger btn-sm">
                    Revoke all
                  </button>
                </form>
                <button
                  type="button"
                  onClick={() => setSelectedStaffId(null)}
                  className="btn btn-secondary btn-sm"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="staff-access-modal-list">
              {activeGroup.projects.map((proj) => (
                <div key={proj.accessId} className="staff-access-project-row">
                  <div className="staff-access-project-meta">
                    <strong>
                      {proj.projectName} ({proj.projectCode})
                    </strong>
                    <span className="field-hint">
                      Management: {proj.canManage ? "Allowed" : "Standard"}
                    </span>
                  </div>

                  <form action={revokeProjectAction}>
                    <input type="hidden" name="accessId" value={proj.accessId} />
                    <button type="submit" className="btn btn-danger btn-sm">
                      Revoke access
                    </button>
                  </form>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
