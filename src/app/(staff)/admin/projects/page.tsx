import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import FloatingAlertToast from "../../../../components/FloatingAlertToast";
import ExistingUnitsSection, {
  type SerializedUnit,
} from "./ExistingUnitsSection";
import ProjectTowerFields from "./ProjectTowerFields";

import {
  ProjectStatus,
  UnitStatus,
} from "../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { expireAllExpiredHolds } from "@/src/lib/allotment/inventory";
import { prisma } from "../../../../lib/prisma";
import {
  createProject,
  createTower,
  createInventoryUnit,
} from "./actions";

const errorMessages: Record<string, string> = {
  "missing-fields": "Property name and code are required.",
  "invalid-status": "Choose a valid property status.",
  "code-exists": "This property code already exists.",
  "tower-missing-fields": "Select a property and enter a tower name and code.",
  "property-not-found": "The selected property does not exist.",
  "tower-code-exists": "This tower code already exists in that property.",
  "unit-missing-fields": "Property, unit code, and unit type are required.",
  "unit-invalid-floor": "Floor must be a whole number.",
  "unit-invalid-area": "Enter a valid positive area.",
  "unit-invalid-price":
    "Enter a valid flat price greater than zero (up to 2 decimal places).",
  "unit-invalid-status": "Choose a valid unit status.",
  "unit-invalid-tower": "The selected tower does not belong to that property.",
  "unit-code-exists": "This unit code already exists in that property.",
  "unit-not-found": "The inventory unit no longer exists.",
  "unit-has-references": "Cannot remove this flat because it is sold, held, or linked to an EOI/offer.",
};

const successMessages: Record<string, string> = {
  "property-created": "Property added successfully.",
  "tower-created": "Tower added successfully.",
  "unit-created": "Inventory unit added successfully.",
  "unit-updated": "Inventory unit updated successfully.",
  "unit-deleted": "Inventory unit removed successfully.",
};

function unitStatusBadgeClass(status: UnitStatus) {
  switch (status) {
    case "AVAILABLE":
      return "badge badge-success";
    case "SOLD":
      return "badge badge-danger";
    case "DISCUSSION_HOLD":
    case "MANAGEMENT_HOLD":
      return "badge badge-warning";
    case "SALES_MANAGER_HOLD":
      return "badge badge-info";
    default:
      return "badge";
  }
}

export default async function PropertyManagementPage({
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

  if (!currentStaff) redirect("/");

  if (!can(currentStaff.roles, "inventory:manage")) {
    notFound();
  }

  await expireAllExpiredHolds();

  const [properties, towers, units] = await Promise.all([
    prisma.project.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        code: true,
        name: true,
        status: true,
        _count: {
          select: { towers: true, units: true },
        },
      },
    }),

    prisma.tower.findMany({
      orderBy: [{ projectId: "asc" }, { code: "asc" }],
      select: {
        id: true,
        projectId: true,
        code: true,
        name: true,
        project: {
          select: { id: true, name: true, code: true },
        },
      },
    }),

    prisma.inventoryUnit.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        projectId: true,
        towerId: true,
        code: true,
        type: true,
        floor: true,
        areaSqFt: true,
        price: true,
        status: true,
        project: {
          select: { id: true, name: true, code: true },
        },
        tower: {
          select: { id: true, name: true, code: true },
        },
      },
    }),
  ]);

  const serializedUnits: SerializedUnit[] = units.map((unit) => ({
    ...unit,
    areaSqFt: unit.areaSqFt?.toString() ?? null,
    price: unit.price?.toString() ?? null,
  }));

  return (
    <main className="property-management-page admin-unified-page">
      <header className="staff-admin-header">
        <div>
          <p className="page-eyebrow">ADMINISTRATION</p>
          <h1>Property management</h1>
        </div>
        <div className="staff-admin-summary">
          <span className="badge badge-primary">{properties.length} Properties</span>
          <span className="badge">{towers.length} Towers</span>
          <span className="badge">{units.length} Units</span>
        </div>
      </header>

      {params.error && errorMessages[params.error] && (
        <FloatingAlertToast
          message={errorMessages[params.error]}
          variant="error"
        />
      )}
      {params.success && successMessages[params.success] && (
        <FloatingAlertToast
          message={successMessages[params.success]}
          variant="success"
        />
      )}

      <div className="property-management-grid">
        <form id="add-property-section" action={createProject} className="admin-form-card">
          <div className="admin-card-head">
            <h2>Add property</h2>
            <p className="field-hint">Register a new residential or commercial development.</p>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="property-name">Property name</label>
            <input
              id="property-name"
              name="name"
              placeholder="Example: Arvind SmartSpaces"
              required
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="property-code">Property code</label>
            <input
              id="property-code"
              name="code"
              placeholder="Example: ARVIND-2026"
              required
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="property-status">Status</label>
            <select
              id="property-status"
              name="status"
              defaultValue={ProjectStatus.ACTIVE}
            >
              <option value={ProjectStatus.ACTIVE}>Active</option>
              <option value={ProjectStatus.INACTIVE}>Inactive</option>
            </select>
          </div>

          <div className="admin-card-footer">
            <button type="submit" className="btn">Add property</button>
          </div>
        </form>

        <form id="add-tower-section" action={createTower} className="admin-form-card">
          <div className="admin-card-head">
            <h2>Add tower</h2>
            <p className="field-hint">Define towers or wings inside an existing property.</p>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="tower-project">Property</label>
            <select
              id="tower-project"
              name="projectId"
              defaultValue=""
              required
            >
              <option value="" disabled>Select property</option>
              {properties.map((property) => (
                <option key={property.id} value={property.id}>
                  {property.name} ({property.code})
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="tower-name">Tower name</label>
            <input
              id="tower-name"
              name="name"
              placeholder="Example: Tower A"
              required
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="tower-code">Tower code</label>
            <input
              id="tower-code"
              name="code"
              placeholder="Example: A"
              required
            />
          </div>

          <div className="admin-card-footer">
            <button type="submit" className="btn" disabled={properties.length === 0}>
              Add tower
            </button>
          </div>
        </form>

        <form id="add-unit-section" action={createInventoryUnit} className="admin-form-card">
          <div className="admin-card-head">
            <h2>Add inventory unit</h2>
            <p className="field-hint">Add an individual flat or unit with pricing and status.</p>
          </div>

          <ProjectTowerFields
            projects={properties}
            towers={towers}
            idPrefix="unit"
          />

          <div className="field-grid">
            <div className="field">
              <label className="field-label" htmlFor="unit-code">Unit number</label>
              <input
                id="unit-code"
                name="code"
                placeholder="Example: A-101"
                required
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="unit-type">Unit type</label>
              <input
                id="unit-type"
                name="type"
                placeholder="Example: 2 BHK"
                required
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="unit-floor">Floor</label>
              <input id="unit-floor" name="floor" type="number" step="1" />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="unit-area">Area (sq. ft.)</label>
              <input
                id="unit-area"
                name="areaSqFt"
                type="number"
                min="0.01"
                step="0.01"
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="unit-price">Flat price (₹)</label>
              <input
                id="unit-price"
                name="price"
                type="number"
                min="0.01"
                max="9999999999.99"
                step="0.01"
                required
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="unit-status">Status</label>
              <select
                id="unit-status"
                name="status"
                defaultValue={UnitStatus.AVAILABLE}
                required
              >
                {Object.values(UnitStatus).map((status) => (
                  <option key={status} value={status}>
                    {status.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="admin-card-footer">
            <button type="submit" className="btn" disabled={properties.length === 0}>
              Add inventory unit
            </button>
          </div>
        </form>
      </div>

      <section id="existing-properties-section" className="data-section">
        <div className="staff-section-header">
          <h2>Existing properties</h2>
          <span className="field-hint">{properties.length} total</span>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Property</th>
                <th>Code</th>
                <th>Status</th>
                <th>Towers</th>
                <th>Units</th>
              </tr>
            </thead>
            <tbody>
              {properties.map((property) => (
                <tr key={property.id}>
                  <td data-label="Property"><strong>{property.name}</strong></td>
                  <td data-label="Code">{property.code}</td>
                  <td data-label="Status">
                    {property.status === ProjectStatus.ACTIVE ? (
                      <span className="badge badge-success">Active</span>
                    ) : (
                      <span className="badge badge-danger">Inactive</span>
                    )}
                  </td>
                  <td data-label="Towers">{property._count.towers}</td>
                  <td data-label="Units">{property._count.units}</td>
                </tr>
              ))}
              {properties.length === 0 && (
                <tr>
                  <td colSpan={5}>No properties added yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section id="existing-towers-section" className="data-section">
        <div className="staff-section-header">
          <h2>Existing towers</h2>
          <span className="field-hint">{towers.length} total</span>
        </div>

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Property</th>
                <th>Tower</th>
                <th>Code</th>
              </tr>
            </thead>
            <tbody>
              {towers.map((tower) => (
                <tr key={tower.id}>
                  <td data-label="Property"><strong>{tower.project.name}</strong></td>
                  <td data-label="Tower">{tower.name}</td>
                  <td data-label="Code">{tower.code}</td>
                </tr>
              ))}
              {towers.length === 0 && (
                <tr>
                  <td colSpan={3}>No towers added yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <ExistingUnitsSection
        units={serializedUnits}
        properties={properties}
        towers={towers}
      />
    </main>
  );
}
