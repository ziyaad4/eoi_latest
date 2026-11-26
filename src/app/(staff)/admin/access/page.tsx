import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { getCurrentStaff } from "@/src/lib/current-staff";
import { can } from "@/src/lib/permissions";
import StaffRoleMatrix from "./staff-role-matrix";
import ProjectAssignmentForm from "./ProjectAssignmentForm";
import StaffAssignmentsList, { type StaffAssignmentGroup } from "./StaffAssignmentsList";
import { prisma } from "@/src/lib/prisma";
import {
  grantGlobalProjectAccess,
  revokeAllStaffProjectAccess,
  revokeGlobalProjectAccess,
  revokeProjectStaffAccess,
  saveProjectStaffAccess,
} from "./actions";

export const instant = false;

const errorMessages: Record<string, string> = {
  "staff-not-found":
    "The selected staff member is not active or no longer exists.",
  "admin-target-protected":
    "Admin retains full system permissions and cannot receive individual overrides.",
  "project-not-found":
    "The selected project is not active or no longer exists.",
  "invalid-global-access":
    "Select an active staff member and provide a reason of at least 5 characters.",
  "invalid-project-access": "Select an active staff member and project.",
  "project-access-not-found": "The project assignment could not be found.",
  "invalid-role-assignment":
    "Select valid role workspaces and provide a reason of at least 5 characters.",
};

const successMessages: Record<string, string> = {
  "global-access-granted":
    "Global project access granted or reactivated and audited.",
  "global-access-revoked": "Global project access revoked and audited.",
  "project-access-saved": "Project assignment saved and audited.",
  "project-access-revoked": "Project assignment removed and audited.",
  "role-access-saved": "Role workspace access updated and audited.",
};

export default async function AccessControlPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const currentStaff = await getCurrentStaff();

  if (!currentStaff) redirect("/");
  if (!can(currentStaff.roles, "staff:manage")) notFound();

  const [staffMembers, projects, projectAssignments, globalAccess] =
    await Promise.all([
      prisma.staffUser.findMany({
        where: { isActive: true },
        orderBy: { fullName: "asc" },
        select: {
          id: true,
          fullName: true,
          role: true,
          additionalRoles: { select: { role: true } },
        },
      }),
      prisma.project.findMany({
        where: { status: "ACTIVE" },
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true },
      }),
      prisma.projectStaffAccess.findMany({
        orderBy: [{ project: { name: "asc" } }, { staff: { fullName: "asc" } }],
        include: {
          staff: { select: { fullName: true, role: true, isActive: true } },
          project: { select: { name: true, code: true } },
        },
      }),
      prisma.staffGlobalProjectAccess.findMany({
        orderBy: { updatedAt: "desc" },
        include: {
          staff: { select: { fullName: true, role: true, isActive: true } },
          createdBy: { select: { fullName: true } },
          revokedBy: { select: { fullName: true } },
        },
      }),
    ]);

  const activeGlobalCount = globalAccess.filter((a) => !a.revokedAt).length;

  const groupedByStaff = new Map<string, StaffAssignmentGroup>();
  for (const assignment of projectAssignments) {
    const existing = groupedByStaff.get(assignment.staffId);
    const projectItem = {
      accessId: assignment.id,
      projectId: assignment.projectId,
      projectName: assignment.project.name,
      projectCode: assignment.project.code,
      canManage: assignment.canManage,
    };
    if (existing) {
      existing.projects.push(projectItem);
    } else {
      groupedByStaff.set(assignment.staffId, {
        staffId: assignment.staffId,
        staffName: assignment.staff.fullName,
        staffRole: assignment.staff.role,
        isActive: assignment.staff.isActive,
        projects: [projectItem],
      });
    }
  }
  const staffAssignmentGroups = Array.from(groupedByStaff.values()).sort((a, b) =>
    a.staffName.localeCompare(b.staffName),
  );

  return (
    <main className="admin-access-page admin-unified-page">
      <header className="staff-admin-header">
        <div>
          <p className="page-eyebrow">ADMINISTRATION</p>
          <h1>Access control</h1>
          <p className="sales-subtitle">
            Assign staff to projects, grant multi-project access, and enable secondary role modules.
          </p>
        </div>
        <div className="staff-admin-summary">
          <span className="badge badge-primary">{projectAssignments.length} Project Assignments</span>
          <span className="badge">{activeGlobalCount} Global Access</span>
        </div>
      </header>

      {params.error && errorMessages[params.error] && (
        <p className="alert alert-danger" role="alert">
          {errorMessages[params.error]}
        </p>
      )}
      {params.success && successMessages[params.success] && (
        <p className="alert alert-success" role="status">
          {successMessages[params.success]}
        </p>
      )}

      <section className="data-section" aria-labelledby="project-assignment-heading">
        <div className="admin-two-col-split">
          <ProjectAssignmentForm
            staffMembers={staffMembers
              .filter((member) => member.role !== "ADMIN")
              .map((member) => ({
                id: member.id,
                fullName: member.fullName,
                role: member.role,
              }))}
            projects={projects}
            saveAction={saveProjectStaffAccess}
          />

          <div className="admin-panel-stack">
            <div className="staff-section-header">
              <h2>Current assignments</h2>
              <span className="field-hint">
                {staffAssignmentGroups.length} staff · {projectAssignments.length} total
              </span>
            </div>

            <StaffAssignmentsList
              groups={staffAssignmentGroups}
              revokeProjectAction={revokeProjectStaffAccess}
              revokeAllAction={revokeAllStaffProjectAccess}
            />
          </div>
        </div>
      </section>

      <section className="data-section" aria-labelledby="global-project-access-heading">
        <div className="admin-two-col-split">
          <form action={grantGlobalProjectAccess} className="admin-form-card">
            <div className="admin-card-head">
              <h2 id="global-project-access-heading">Broader project access</h2>
              <p className="field-hint">
                Grant all-project visibility to regional leads, finance, or operations staff.
              </p>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="global-staff">Staff member</label>
              <select id="global-staff" name="staffId" required defaultValue="">
                <option value="" disabled>
                  Select staff
                </option>
                {staffMembers
                  .filter((member) => member.role !== "ADMIN")
                  .map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.fullName} — {member.role.replaceAll("_", " ")}
                    </option>
                  ))}
              </select>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="global-reason">Business reason</label>
              <textarea
                id="global-reason"
                name="reason"
                minLength={5}
                maxLength={500}
                placeholder="Explain why global project access is required"
              />
            </div>

            <div className="admin-card-footer">
              <button type="submit" className="btn">Grant / reactivate global access</button>
            </div>
          </form>

          <div className="admin-panel-stack">
            <div className="staff-section-header">
              <h2>Global access records</h2>
              <span className="field-hint">{globalAccess.length} records</span>
            </div>

            {globalAccess.length === 0 ? (
              <div className="empty-state">
                <strong>No global project access granted</strong>
                <p>Staff with global access across all projects will appear here.</p>
              </div>
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Staff</th>
                      <th>Reason</th>
                      <th>Granted by</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {globalAccess.map((access) => (
                      <tr key={access.id}>
                        <td data-label="Staff">
                          <div className="staff-member-info">
                            <strong>{access.staff.fullName}</strong>
                            <span>{access.staff.role.replaceAll("_", " ")}</span>
                          </div>
                        </td>
                        <td data-label="Reason">{access.reason}</td>
                        <td data-label="Granted by">{access.createdBy.fullName}</td>
                        <td data-label="Status">
                          {access.revokedAt ? (
                            <span className="badge badge-danger">
                              Revoked {access.revokedAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
                            </span>
                          ) : access.staff.isActive ? (
                            <span className="badge badge-success">Active</span>
                          ) : (
                            <span className="badge badge-warning">Inactive staff</span>
                          )}
                        </td>
                        <td data-label="Action">
                          {!access.revokedAt && (
                            <form action={revokeGlobalProjectAccess} className="admin-inline-table-form">
                              <input
                                type="hidden"
                                name="staffId"
                                value={access.staffId}
                              />
                              <button type="submit" className="btn btn-danger btn-sm">
                                Revoke
                              </button>
                            </form>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="data-section" aria-labelledby="role-access-heading">
        <div className="staff-section-header">
          <h2 id="role-access-heading">Additional role access</h2>
          <span className="field-hint">Enable extra role workspaces alongside a staff member’s primary role</span>
        </div>
        <StaffRoleMatrix
          staffMembers={staffMembers.filter(
            (member) => member.role !== "ADMIN",
          )}
        />
      </section>
    </main>
  );
}
