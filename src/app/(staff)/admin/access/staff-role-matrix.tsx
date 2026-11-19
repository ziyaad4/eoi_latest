"use client";

import { useState } from "react";
import { saveStaffRoleAssignments } from "./actions";

const roleOptions = [
  ["SALES_EXECUTIVE", "Sales Executive"],
  ["SALES_MANAGER", "Sales Manager"],
  ["GRE", "GRE"],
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
  if (!staffMembers.length) return <p>No active non-admin staff members are available.</p>;

  const assigned = new Set([...(selected?.additionalRoles.map((item) => item.role) ?? []), selected?.role]);

  return (
    <section className="space-y-4">
      <label className="grid max-w-md gap-1">
        <span className="font-medium">Select staff member</span>
        <select value={staffId} onChange={(event) => setStaffId(event.target.value)}>
          {staffMembers.map((staff) => (
            <option key={staff.id} value={staff.id}>{staff.fullName} — {staff.role.replaceAll("_", " ")}</option>
          ))}
        </select>
      </label>
      {selected && (
        <form key={selected.id} action={saveStaffRoleAssignments} className="space-y-4">
          <input type="hidden" name="staffId" value={selected.id} />
          <div className="rounded-xl border bg-white p-4">
            <p className="mb-3 text-sm text-stone-600">
              Primary role: <strong>{selected.role.replaceAll("_", " ")}</strong>. It cannot be removed here.
              Tick additional workspaces to give this staff member access to those role modules.
            </p>
            <div className="divide-y">
              {roleOptions.map(([role, label]) => {
                const isPrimary = selected.role === role;
                return (
                  <label key={role} className="flex items-center gap-3 py-3">
                    <input
                      type="checkbox"
                      name="assignedRoles"
                      value={role}
                      defaultChecked={assigned.has(role)}
                      disabled={isPrimary}
                      className="h-5 w-5 accent-teal-700"
                    />
                    <span className="font-medium">{label}</span>
                    {isPrimary && <span className="ml-auto text-xs text-stone-500">Primary role</span>}
                  </label>
                );
              })}
            </div>
          </div>
          <label className="grid max-w-xl gap-1">
            <span className="font-medium">Reason for role access</span>
            <textarea name="reason" minLength={5} maxLength={500} required placeholder="Explain why this staff member needs these workspaces" />
          </label>
          <button type="submit" className="rounded-lg bg-teal-800 px-5 py-2.5 font-medium text-white hover:bg-teal-900">
            Save role access
          </button>
        </form>
      )}
    </section>
  );
}
