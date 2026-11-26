"use client";

import { useState } from "react";
import { saveStaffRoleAssignments } from "./actions";

const roleOptions = [
  ["SALES_EXECUTIVE", "Sales Executive"],
  ["SALES_MANAGER", "Sales Manager"],
  ["GRE", "Guest Relationship Executive"],
  ["SITE_HEAD", "Site Head"],
  ["RSH", "Regional Sales Head"],
  ["FINANCE", "Finance"],
] as const;

type Staff = {
  id: string;
  fullName: string;
  role: string;
  additionalRoles: { role: string }[];
};

export default function StaffRoleMatrix({ staffMembers }: { staffMembers: Staff[] }) {
  const [staffId, setStaffId] = useState(staffMembers[0]?.id ?? "");
  const selected = staffMembers.find((staff) => staff.id === staffId);
  if (!staffMembers.length) {
    return (
      <div className="empty-state">
        <strong>No active non-admin staff members</strong>
        <p>Add non-admin staff members first to assign secondary role workspaces.</p>
      </div>
    );
  }

  const assigned = new Set([...(selected?.additionalRoles.map((item) => item.role) ?? []), selected?.role]);

  return (
    <div className="admin-role-matrix-wrap">
      {selected && (
        <form key={selected.id} action={saveStaffRoleAssignments} className="admin-form-card admin-role-matrix-card">
          <div className="field-grid">
            <div className="field">
              <label className="field-label" htmlFor="matrix-staff-select">Select staff member</label>
              <select
                id="matrix-staff-select"
                value={staffId}
                onChange={(event) => setStaffId(event.target.value)}
              >
                {staffMembers.map((staff) => (
                  <option key={staff.id} value={staff.id}>
                    {staff.fullName} — {staff.role.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <span className="field-label">Primary role</span>
              <div className="admin-primary-role-pill">
                <span className="badge badge-primary">{selected.role.replaceAll("_", " ")}</span>
                <span className="field-hint">Locked as primary role</span>
              </div>
            </div>
          </div>

          <input type="hidden" name="staffId" value={selected.id} />

          <div className="admin-role-checklist">
            {roleOptions.map(([role, label]) => {
              const isPrimary = selected.role === role;
              return (
                <label key={role} className="admin-role-option">
                  <input
                    type="checkbox"
                    name="assignedRoles"
                    value={role}
                    defaultChecked={assigned.has(role)}
                    disabled={isPrimary}
                  />
                  <span>{label}</span>
                  {isPrimary && <span className="badge">Primary</span>}
                </label>
              );
            })}
          </div>

          <div className="field">
            <label className="field-label" htmlFor="role-matrix-reason">Reason for role access</label>
            <textarea
              id="role-matrix-reason"
              name="reason"
              minLength={5}
              maxLength={500}
              required
              placeholder="Explain why this staff member needs access to these role modules"
            />
          </div>

          <div className="admin-card-footer">
            <button type="submit" className="btn">
              Save role access
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
