import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { StaffRole } from "../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";
import {
  createStaff,
  deactivateStaff,
  reactivateStaff,
  updateStaffRole,
} from "./actions";

export const instant = false;

const staffRoleOptions = [
  [StaffRole.SALES_EXECUTIVE, "Sales Executive"],
  [StaffRole.GRE, "Guest Relationship Executive"],
  [StaffRole.SALES_MANAGER, "Sales Manager"],
  [StaffRole.SITE_HEAD, "Site Head"],
  [StaffRole.FINANCE, "Finance"],
  [StaffRole.ADMIN, "Admin"],
] as const;

export default async function StaffManagementPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    success?: string;
  }>;
}) {
  await connection();

  const params = await searchParams;

  const currentStaff = await getCurrentStaff();

  if (!currentStaff) {
    redirect("/");
  }

  if (!can(currentStaff.roles, "staff:manage")) {
    notFound();
  }

  const staffMembers = await prisma.staffUser.findMany({
    orderBy: {
      createdAt: "desc",
    },
    select: {
      id: true,
      fullName: true,
      authEmail: true,
      phoneNumber: true,
      role: true,
      isActive: true,
    },
  });

  const errorMessages: Record<string, string> = {
    "email-exists": "A staff member already uses this email address.",
    "mobile-exists": "A staff member already uses this mobile number.",
    "invalid-mobile": "Enter a valid 10-digit Indian mobile number.",
    "missing-fields": "Name, email, and mobile number are required.",
    duplicate: "A staff member already uses this email or mobile number.",
    "invalid-role": "Choose a valid staff role.",
    "last-admin": "The last active Admin cannot be removed or changed to another role.",
    "cannot-remove-self": "You cannot remove your own staff account.",
    "staff-not-found": "That staff member could not be found.",
  };
  const successMessages: Record<string, string> = {
    "staff-created": "Staff member added successfully.",
    "role-updated": "Staff role updated successfully.",
    "staff-removed": "Staff member removed from active access.",
    "staff-restored": "Staff member reactivated successfully.",
  };

  return (
    <main>
      <h1>Staff management</h1>

      {params.error && errorMessages[params.error] && <p role="alert">{errorMessages[params.error]}</p>}
      {params.success && successMessages[params.success] && (
        <p role="status">{successMessages[params.success]}</p>
      )}

      <form action={createStaff}>
        <h2>Add staff member</h2>

        <label htmlFor="fullName">Full name</label>
        <input id="fullName" name="fullName" required />

        <label htmlFor="authEmail">Email</label>
        <input id="authEmail" name="authEmail" type="email" required />

        <label htmlFor="phoneNumber">Mobile number</label>
        <div className="staff-mobile-input">
          <span aria-hidden="true">+91</span>
          <input
            id="phoneNumber"
            name="phoneNumber"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            maxLength={10}
            pattern="[6-9][0-9]{9}"
            placeholder="9876543210"
            aria-describedby="phoneNumber-help"
            required
          />
        </div>
        <small id="phoneNumber-help">Enter the 10-digit mobile number; +91 is added automatically.</small>

        <label htmlFor="role">Role</label>
        <select id="role" name="role" defaultValue={StaffRole.SALES_EXECUTIVE}>
          {staffRoleOptions.map(([role, label]) => (
            <option key={role} value={role}>{label}</option>
          ))}
        </select>

        <button type="submit">Add staff member</button>
      </form>

      <h2>Existing staff</h2>

      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Mobile</th>
            <th>Role</th>
            <th>Active</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {staffMembers.map((staffMember) => (
            <tr key={staffMember.id}>
              <td data-label="Name">{staffMember.fullName}</td>
              <td data-label="Mobile">{staffMember.phoneNumber}</td>
              <td data-label="Role">{staffMember.role}</td>
              <td data-label="Active">{staffMember.isActive ? "Yes" : "No"}</td>
              <td data-label="Actions">
                <div className="staff-row-actions">
                  <form action={updateStaffRole}>
                    <input type="hidden" name="staffId" value={staffMember.id} />
                    <label className="visually-hidden" htmlFor={`role-${staffMember.id}`}>
                      Role for {staffMember.fullName}
                    </label>
                    <select
                      id={`role-${staffMember.id}`}
                      name="role"
                      defaultValue={staffMember.role}
                      aria-label={`Role for ${staffMember.fullName}`}
                    >
                      {staffRoleOptions.map(([role, label]) => (
                        <option key={role} value={role}>{label}</option>
                      ))}
                    </select>
                    <button type="submit">Change role</button>
                  </form>
                  {staffMember.isActive ? (
                    <form action={deactivateStaff}>
                      <input type="hidden" name="staffId" value={staffMember.id} />
                      <button type="submit" className="staff-remove-button">
                        Remove
                      </button>
                    </form>
                  ) : (
                    <form action={reactivateStaff}>
                      <input type="hidden" name="staffId" value={staffMember.id} />
                      <button type="submit" className="staff-restore-button">
                        Restore
                      </button>
                    </form>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
