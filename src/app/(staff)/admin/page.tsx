import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { getCurrentStaff } from "../../../lib/current-staff";
import { can } from "../../../lib/permissions";
import { prisma } from "../../../lib/prisma";

export const instant = false;

export default async function AdminPage() {
  await connection();

  const currentStaff = await getCurrentStaff();

  if (!currentStaff) {
    redirect("/");
  }

  if (!can(currentStaff.roles, "staff:manage")) {
    notFound();
  }

  const [
    totalStaff,
    activeStaff,
    totalProjects,
    totalUnits,
    availableUnits,
    heldUnits,
    soldUnits,
  ] = await Promise.all([
    prisma.staffUser.count(),
    prisma.staffUser.count({
      where: { isActive: true },
    }),
    prisma.project.count(),
    prisma.inventoryUnit.count(),
    prisma.inventoryUnit.count({
      where: { status: "AVAILABLE" },
    }),
    prisma.inventoryUnit.count({
      where: {
        status: {
          in: [
            "DISCUSSION_HOLD",
            "MANAGEMENT_HOLD",
            "SALES_MANAGER_HOLD",
          ],
        },
      },
    }),
    prisma.inventoryUnit.count({
      where: { status: "SOLD" },
    }),
  ]);

  return (
    <main className="admin-unified-page">
      <header className="staff-admin-header">
        <div>
          <p className="page-eyebrow">ADMINISTRATION</p>
          <h1>Welcome, {currentStaff.fullName}</h1>
          <p className="sales-subtitle">
            Manage staff, access controls, projects, inventory, and operational settings.
          </p>
        </div>
        <div className="staff-admin-summary">
          <span className="badge badge-primary">{activeStaff} Active Staff</span>
          <span className="badge">{totalProjects} Projects</span>
        </div>
      </header>

      <section className="dashboard-grid" aria-label="Business overview">
        <article className="stat-card">
          <p>Active staff</p>
          <strong>{activeStaff}</strong>
          <span>{totalStaff} total staff members</span>
        </article>

        <article className="stat-card">
          <p>Projects</p>
          <strong>{totalProjects}</strong>
          <span>Configured projects</span>
        </article>

        <article className="stat-card stat-card-success">
          <p>Available units</p>
          <strong>{availableUnits}</strong>
          <span>{totalUnits} total inventory units</span>
        </article>

        <article className="stat-card stat-card-warning">
          <p>Units on hold</p>
          <strong>{heldUnits}</strong>
          <span>Discussion, manager, or management holds</span>
        </article>

        <article className="stat-card stat-card-danger">
          <p>Sold units</p>
          <strong>{soldUnits}</strong>
          <span>Confirmed sold inventory</span>
        </article>
      </section>

      <section className="admin-actions">
        <h2>Management</h2>

        <div className="action-grid">
          <Link className="action-card" href="/admin/staff">
            <span>Staff</span>
            <strong>Manage staff and roles</strong>
            <p>Add staff, upload photos, assign roles, and review active access.</p>
          </Link>

          <Link className="action-card" href="/admin/access">
            <span>Access Control</span>
            <strong>Manage project and role permissions</strong>
            <p>Configure project assignments, global access, and role modules.</p>
          </Link>

          <Link className="action-card" href="/admin/projects">
            <span>Projects</span>
            <strong>Manage projects and towers</strong>
            <p>Create projects and maintain inventory structure.</p>
          </Link>

          <Link className="action-card" href="/admin/inventory">
            <span>Inventory</span>
            <strong>Upload and update units</strong>
            <p>Manage availability, holds, and sold units.</p>
          </Link>

          <Link className="action-card" href="/admin/locations">
            <span>Locations</span>
            <strong>Manage interested locations</strong>
            <p>Maintain locations available in Walk-in Forms.</p>
          </Link>

          <Link className="action-card" href="/admin/settings">
            <span>Settings</span>
            <strong>Configure business rules</strong>
            <p>Set EOI amounts by project, Salesforce sync, and reminder cadence.</p>
          </Link>
        </div>
      </section>
    </main>
  );
}
