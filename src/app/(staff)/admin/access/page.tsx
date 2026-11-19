import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { getCurrentStaff } from "@/src/lib/current-staff";
import { can } from "@/src/lib/permissions";
import StaffRoleMatrix from "./staff-role-matrix";
import { prisma } from "@/src/lib/prisma";
import {
  grantGlobalProjectAccess,
  revokeGlobalProjectAccess,
  revokeProjectStaffAccess,
  saveProjectStaffAccess,
} from "./actions";

export const instant = false;

const errorMessages: Record<string, string> = {
  "staff-not-found": "The selected staff member is not active or no longer exists.",
  "admin-target-protected": "Admin retains full system permissions and cannot receive individual overrides.",
  "project-not-found": "The selected project is not active or no longer exists.",
  "invalid-global-access": "Select an active staff member and provide a reason of at least 5 characters.",
  "invalid-project-access": "Select an active staff member and project.",
  "project-access-not-found": "The project assignment could not be found.",
  "invalid-role-assignment": "Select valid role workspaces and provide a reason of at least 5 characters.",
};

const successMessages: Record<string, string> = {
  "global-access-granted": "Global project access granted or reactivated and audited.",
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
        select: { id: true, fullName: true, role: true, additionalRoles: { select: { role: true } } },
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

  return (
    <main className="admin-access-page">
      <header>
        <h1>Staff access control</h1>
        <p>
          Manage each staff member&apos;s additional role workspaces and project access.
          Role access is separate from project data access, and every change is audited.
        </p>
      </header>

      {params.error && errorMessages[params.error] && (
        <p role="alert">{errorMessages[params.error]}</p>
      )}
      {params.success && successMessages[params.success] && (
        <p role="status">{successMessages[params.success]}</p>
      )}

      <section aria-labelledby="project-assignment-heading">
        <h2 id="project-assignment-heading">Project assignments</h2>
        <p>
          Assign staff to specific projects. Project management access is a
          separate explicit setting and is not granted by a permission override.
        </p>
        <form action={saveProjectStaffAccess}>
          <label htmlFor="assignment-staff">Staff member</label>
          <select id="assignment-staff" name="staffId" required defaultValue="">
            <option value="" disabled>Select staff</option>
            {staffMembers.filter((member) => member.role !== "ADMIN").map((member) => (
              <option key={member.id} value={member.id}>
                {member.fullName} — {member.role}
              </option>
            ))}
          </select>

          <label htmlFor="assignment-project">Project</label>
          <select id="assignment-project" name="projectId" required defaultValue="">
            <option value="" disabled>Select project</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name} ({project.code})
              </option>
            ))}
          </select>

          <label>
            <input type="checkbox" name="canManage" />
            Allow project management operations
          </label>
          <label htmlFor="assignment-reason">Business reason</label>
          <textarea id="assignment-reason" name="reason" minLength={5} maxLength={500} required />
          <button type="submit">Save project assignment</button>
        </form>

        <h3>Current assignments</h3>
        {projectAssignments.length === 0 ? (
          <p>No explicit project assignments exist.</p>
        ) : (
          <table>
            <thead>
              <tr><th>Staff</th><th>Project</th><th>Management</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              {projectAssignments.map((assignment) => (
                <tr key={assignment.id}>
                  <td>{assignment.staff.fullName} ({assignment.staff.role})</td>
                  <td>{assignment.project.name} ({assignment.project.code})</td>
                  <td>{assignment.canManage ? "Allowed" : "Not allowed"}</td>
                  <td>{assignment.staff.isActive ? "Active" : "Inactive"}</td>
                  <td>
                    <form action={revokeProjectStaffAccess}>
                      <input type="hidden" name="accessId" value={assignment.id} />
                      <button type="submit">Revoke</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="global-project-access-heading">
        <h2 id="global-project-access-heading">Broader project access</h2>
        <p>
          This grants access to every project, but does not grant project
          management authority or any additional permission. Admin already has
          system-wide project access.
        </p>
        <form action={grantGlobalProjectAccess}>
          <label htmlFor="global-staff">Staff member</label>
          <select id="global-staff" name="staffId" required defaultValue="">
            <option value="" disabled>Select staff</option>
            {staffMembers.filter((member) => member.role !== "ADMIN").map((member) => (
              <option key={member.id} value={member.id}>
                {member.fullName} — {member.role}
              </option>
            ))}
          </select>
          <label htmlFor="global-reason">Business reason</label>
          <textarea id="global-reason" name="reason" minLength={5} maxLength={500} required />
          <button type="submit">Grant / reactivate global access</button>
        </form>

        <h3>Global access records</h3>
        {globalAccess.length === 0 ? (
          <p>No global project access has been granted.</p>
        ) : (
          <table>
            <thead>
              <tr><th>Staff</th><th>Reason</th><th>Granted by</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              {globalAccess.map((access) => (
                <tr key={access.id}>
                  <td>{access.staff.fullName} ({access.staff.role})</td>
                  <td>{access.reason}</td>
                  <td>{access.createdBy.fullName}</td>
                  <td>
                    {access.revokedAt
                      ? `Revoked ${access.revokedAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}`
                      : access.staff.isActive ? "Active" : "Inactive staff"}
                  </td>
                  <td>
                    {!access.revokedAt && (
                      <form action={revokeGlobalProjectAccess}>
                        <input type="hidden" name="staffId" value={access.staffId} />
                        <button type="submit">Revoke</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="role-access-heading">
        <h2 id="role-access-heading">Additional role access</h2>
        <p>
          Give an individual staff member access to one or more complete workspaces.
          Role access is global; access to project data remains controlled separately
          by the project assignments above. All changes are audited.
        </p>
        <StaffRoleMatrix staffMembers={staffMembers.filter((member) => member.role !== "ADMIN")} />
      </section>
    </main>
  );
}
