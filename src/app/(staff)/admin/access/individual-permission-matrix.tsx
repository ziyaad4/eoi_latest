"use client";

import { useMemo, useState } from "react";
import { saveStaffPermissionMatrix } from "./actions";

type StaffOption = { id: string; fullName: string; role: string };
type ProjectOption = { id: string; name: string; code: string };
type OverrideOption = {
  id: string;
  staffId: string;
  permission: string;
  effect: "GRANT" | "DENY";
  projectId: string | null;
  reason: string;
  expiresAt: Date | null;
};
type Props = {
  staffMembers: StaffOption[];
  projects: ProjectOption[];
  permissions: string[];
  overrides: OverrideOption[];
  roleDefaults: Record<string, Record<string, boolean>>;
};

export default function IndividualPermissionMatrix({
  staffMembers,
  projects,
  permissions,
  overrides,
  roleDefaults,
}: Props) {
  const [staffId, setStaffId] = useState(staffMembers[0]?.id ?? "");
  const [scope, setScope] = useState<"GLOBAL" | "PROJECT">("GLOBAL");
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");

  const selectedStaff = staffMembers.find((staff) => staff.id === staffId);
  const activeOverrides = useMemo(
    () => overrides.filter((item) =>
      item.staffId === staffId && (!item.expiresAt || new Date(item.expiresAt) > new Date())
    ),
    [overrides, staffId]
  );

  function isChecked(permission: string) {
    const baseline = roleDefaults[staffId]?.[permission] ?? false;
    const relevant = activeOverrides.filter((item) =>
      item.permission === permission &&
      (scope === "GLOBAL"
        ? item.projectId === null
        : item.projectId === null || item.projectId === projectId)
    );
    if (relevant.some((item) => item.effect === "DENY")) return false;
    if (relevant.some((item) => item.effect === "GRANT")) return true;
    return baseline;
  }

  if (staffMembers.length === 0) return <p>No active non-admin staff members are available.</p>;

  return (
    <section className="space-y-5" aria-labelledby="individual-permission-matrix-heading">
      <div className="grid gap-4 md:grid-cols-3">
        <label className="grid gap-1">
          <span className="font-medium">Select staff member</span>
          <select value={staffId} onChange={(event) => setStaffId(event.target.value)}>
            {staffMembers.map((staff) => (
              <option key={staff.id} value={staff.id}>{staff.fullName} — {staff.role.replaceAll("_", " ")}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="font-medium">Permission scope</span>
          <select value={scope} onChange={(event) => setScope(event.target.value as "GLOBAL" | "PROJECT")}>
            <option value="GLOBAL">All projects (global)</option>
            <option value="PROJECT">Specific project</option>
          </select>
        </label>
        {scope === "PROJECT" && (
          <label className="grid gap-1">
            <span className="font-medium">Project</span>
            <select value={projectId} onChange={(event) => setProjectId(event.target.value)}>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.name} ({project.code})</option>)}
            </select>
          </label>
        )}
      </div>

      {selectedStaff && (
        <div className="rounded-lg border p-3">
          <strong>{selectedStaff.fullName}</strong>
          <span className="ml-2 text-sm opacity-70">{selectedStaff.role.replaceAll("_", " ")}</span>
          <p className="text-sm opacity-70">Tick a permission to allow it. Untick it to deny it. Untouched role permissions remain as the default.</p>
        </div>
      )}

      <form key={`${staffId}-${scope}-${projectId}`} action={saveStaffPermissionMatrix} className="space-y-4">
        <input type="hidden" name="staffId" value={staffId} />
        <input type="hidden" name="scope" value={scope} />
        <input type="hidden" name="projectId" value={scope === "PROJECT" ? projectId : ""} />

        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr className="border-b bg-stone-50 text-left">
                <th className="px-4 py-3 font-semibold">Permission</th>
                <th className="px-4 py-3 text-center font-semibold">{selectedStaff?.fullName ?? "Selected staff"}</th>
                <th className="px-4 py-3 font-semibold">Role default</th>
              </tr>
            </thead>
            <tbody>
              {permissions.map((permission) => (
                <tr key={permission} className="border-b last:border-0 hover:bg-stone-50/70">
                  <td className="px-4 py-3">{permission.replaceAll(":", " · ")}</td>
                  <td className="px-4 py-3 text-center">
                    <input
                      type="checkbox"
                      name="grantedPermissions"
                      value={permission}
                      defaultChecked={isChecked(permission)}
                      aria-label={`Allow ${permission} for ${selectedStaff?.fullName}`}
                      className="h-5 w-5 cursor-pointer accent-teal-700"
                    />
                  </td>
                  <td className="px-4 py-3 text-sm opacity-70">
                    {roleDefaults[staffId]?.[permission] ? "Allowed" : "Not allowed"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <label className="grid max-w-xl gap-1">
          <span className="font-medium">Reason for these permission changes</span>
          <textarea name="reason" minLength={5} maxLength={500} required placeholder="Enter the business reason for this change" />
        </label>
        <button type="submit" className="rounded-lg bg-teal-800 px-5 py-2.5 font-medium text-white hover:bg-teal-900">
          Save permissions
        </button>
      </form>
    </section>
  );
}
