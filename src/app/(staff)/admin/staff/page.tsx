import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import StaffPhotoPreview from "../../../../components/StaffPhotoPreview";
import { StaffRole } from "../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";
import {
  createStaff,
  deactivateStaff,
  reactivateStaff,
  updateStaffPhoto,
  updateStaffRole,
} from "./actions";
import { StaffPhotoDropzone, StaffRowPhotoButton } from "./StaffPhotoControls";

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
      image: true,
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
    "invalid-photo-type": "Upload a JPG, PNG, or WEBP photo.",
    "invalid-photo-size": "Staff photo must be 10 MB or smaller.",
    "missing-photo": "Choose a photo file to upload first.",
    "last-admin": "The last active Admin cannot be removed or changed to another role.",
    "cannot-remove-self": "You cannot remove your own staff account.",
    "staff-not-found": "That staff member could not be found.",
  };
  const successMessages: Record<string, string> = {
    "staff-created": "Staff member added successfully.",
    "role-updated": "Staff role updated successfully.",
    "photo-updated": "Staff photo updated successfully.",
    "staff-removed": "Staff member removed from active access.",
    "staff-restored": "Staff member reactivated successfully.",
  };

  return (
    <main className="staff-admin-page">
      <header className="staff-admin-header">
        <div>
          <p className="page-eyebrow">ADMINISTRATION</p>
          <h1>Staff management</h1>
          <p className="sales-subtitle">
            Add team members, upload profile photos, and manage workspace roles and access.
          </p>
        </div>
        <div className="staff-admin-summary">
          <span className="badge badge-primary">{staffMembers.filter((m) => m.isActive).length} Active</span>
          <span className="badge">{staffMembers.length} Total</span>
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

      <form action={createStaff} className="staff-create-card">
        <div className="staff-create-card-head">
          <h2>Add staff member</h2>
          <p className="field-hint">
            New staff members receive workspace access and sync automatically to Salesforce.
          </p>
        </div>

        <div className="field-grid">
          <div className="field">
            <label className="field-label" htmlFor="fullName">Full name</label>
            <input id="fullName" name="fullName" placeholder="e.g. Aarav Sharma" required />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="authEmail">Work email</label>
            <input
              id="authEmail"
              name="authEmail"
              type="email"
              placeholder="name@company.com"
              required
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="phoneNumber">Mobile number</label>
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
            <small id="phoneNumber-help" className="field-hint">
              10-digit Indian mobile number (+91 prefix added automatically).
            </small>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="role">Role</label>
            <select id="role" name="role" defaultValue={StaffRole.SALES_EXECUTIVE}>
              {staffRoleOptions.map(([role, label]) => (
                <option key={role} value={role}>{label}</option>
              ))}
            </select>
          </div>

          <div className="field kv-wide">
            <label className="field-label" htmlFor="photo">Profile photo (optional)</label>
            <StaffPhotoDropzone id="photo" name="photo" helpId="photo-help" />
          </div>
        </div>

        <div className="staff-create-card-footer">
          <button type="submit" className="btn">
            Add staff member
          </button>
        </div>
      </form>

      <section className="data-section">
        <div className="staff-section-header">
          <h2>Existing staff</h2>
          <span className="field-hint">Click any avatar to view full size</span>
        </div>

        <div className="table-scroll">
          <table className="staff-table">
            <thead>
              <tr>
                <th>Staff member</th>
                <th>Mobile</th>
                <th>Role</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {staffMembers.map((staffMember) => {
                const initials = staffMember.fullName
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((part) => part[0]?.toUpperCase() ?? "")
                  .join("");

                return (
                  <tr key={staffMember.id}>
                    <td data-label="Staff member">
                      <div className="staff-member-cell">
                        {staffMember.image ? (
                          <StaffPhotoPreview
                            src={staffMember.image}
                            alt={staffMember.fullName}
                            size={40}
                          />
                        ) : (
                          <span className="staff-avatar-fallback" aria-hidden="true">
                            {initials || "?"}
                          </span>
                        )}
                        <div className="staff-member-info">
                          <strong>{staffMember.fullName}</strong>
                          <span>{staffMember.authEmail}</span>
                        </div>
                      </div>
                    </td>
                    <td data-label="Mobile" className="staff-mobile-cell">
                      {staffMember.phoneNumber}
                    </td>
                    <td data-label="Role">
                      <form action={updateStaffRole} className="staff-role-form">
                        <input type="hidden" name="staffId" value={staffMember.id} />
                        <label className="visually-hidden" htmlFor={`role-${staffMember.id}`}>
                          Role for {staffMember.fullName}
                        </label>
                        <select
                          id={`role-${staffMember.id}`}
                          name="role"
                          defaultValue={staffMember.role}
                          aria-label={`Role for ${staffMember.fullName}`}
                          className="staff-role-select"
                        >
                          {staffRoleOptions.map(([role, label]) => (
                            <option key={role} value={role}>{label}</option>
                          ))}
                        </select>
                        <button type="submit" className="btn btn-secondary btn-sm">
                          Save
                        </button>
                      </form>
                    </td>
                    <td data-label="Status">
                      {staffMember.isActive ? (
                        <span className="badge badge-success">Active</span>
                      ) : (
                        <span className="badge badge-danger">Inactive</span>
                      )}
                    </td>
                    <td data-label="Actions">
                      <div className="staff-row-actions">
                        <form action={updateStaffPhoto}>
                          <StaffRowPhotoButton
                            staffId={staffMember.id}
                            staffName={staffMember.fullName}
                            hasPhoto={Boolean(staffMember.image)}
                          />
                        </form>
                        {staffMember.isActive ? (
                          <form action={deactivateStaff}>
                            <input type="hidden" name="staffId" value={staffMember.id} />
                            <button type="submit" className="btn btn-danger btn-sm">
                              Remove
                            </button>
                          </form>
                        ) : (
                          <form action={reactivateStaff}>
                            <input type="hidden" name="staffId" value={staffMember.id} />
                            <button type="submit" className="btn btn-secondary btn-sm">
                              Restore
                            </button>
                          </form>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
