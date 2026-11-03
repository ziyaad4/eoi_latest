
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import InventoryCsvActions from "./InventoryCsvActions";

import {
  ProjectStatus,
  UnitStatus,
} from "../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";
import {
  createProject,
  createTower,
  createInventoryUnit,
  updateInventoryUnit,
} from "./actions";

export const instant = false;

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

  if (!can(currentStaff.role, "inventory:manage")) {
    notFound();
  }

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

  return (
    <main className="property-management-page">
      <p className="page-eyebrow">Administration</p>
      <h1>Property management</h1>
      <p>Manage properties, towers, and inventory units.</p>

      {params.error === "missing-fields" && (
        <p role="alert">Property name and code are required.</p>
      )}
      {params.error === "invalid-status" && (
        <p role="alert">Choose a valid property status.</p>
      )}
      {params.error === "code-exists" && (
        <p role="alert">This property code already exists.</p>
      )}
      {params.error === "tower-missing-fields" && (
        <p role="alert">Select a property and enter a tower name and code.</p>
      )}
      {params.error === "property-not-found" && (
        <p role="alert">The selected property does not exist.</p>
      )}
      {params.error === "tower-code-exists" && (
        <p role="alert">This tower code already exists in that property.</p>
      )}
      {params.error === "unit-missing-fields" && (
        <p role="alert">Property, unit code, and unit type are required.</p>
      )}
      {params.error === "unit-invalid-floor" && (
        <p role="alert">Floor must be a whole number.</p>
      )}
      {params.error === "unit-invalid-area" && (
        <p role="alert">Enter a valid positive area.</p>
      )}
      {params.error === "unit-invalid-price" && (
        <p role="alert">Enter a valid flat price greater than zero (up to 2 decimal places).</p>
      )}
      {params.error === "unit-invalid-status" && (
        <p role="alert">Choose a valid unit status.</p>
      )}
      {params.error === "unit-invalid-tower" && (
        <p role="alert">The selected tower does not belong to that property.</p>
      )}
      {params.error === "unit-code-exists" && (
        <p role="alert">This unit code already exists in that property.</p>
      )}
      {params.error === "unit-not-found" && (
        <p role="alert">The inventory unit no longer exists.</p>
      )}

      {params.success === "property-created" && (
        <p role="status">Property added successfully.</p>
      )}
      {params.success === "tower-created" && (
        <p role="status">Tower added successfully.</p>
      )}
      {params.success === "unit-created" && (
        <p role="status">Inventory unit added successfully.</p>
      )}
      {params.success === "unit-updated" && (
        <p role="status">Inventory unit updated successfully.</p>
      )}

      <div className="property-management-grid">
        <section className="management-card">
          <h2>Add property</h2>

          <form action={createProject}>
            <label htmlFor="property-name">Property name</label>
            <input
              id="property-name"
              name="name"
              placeholder="Example: Arvind SmartSpaces"
              required
            />

            <label htmlFor="property-code">Property code</label>
            <input
              id="property-code"
              name="code"
              placeholder="Example: ARVIND-2026"
              required
            />

            <label htmlFor="property-status">Status</label>
            <select
              id="property-status"
              name="status"
              defaultValue={ProjectStatus.ACTIVE}
            >
              <option value={ProjectStatus.ACTIVE}>Active</option>
              <option value={ProjectStatus.INACTIVE}>Inactive</option>
            </select>

            <button type="submit">Add property</button>
          </form>
        </section>

        <section className="management-card">
          <h2>Add tower</h2>

          <form action={createTower}>
            <label htmlFor="tower-project">Property</label>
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

            <label htmlFor="tower-name">Tower name</label>
            <input
              id="tower-name"
              name="name"
              placeholder="Example: Tower A"
              required
            />

            <label htmlFor="tower-code">Tower code</label>
            <input
              id="tower-code"
              name="code"
              placeholder="Example: A"
              required
            />

            <button type="submit" disabled={properties.length === 0}>
              Add tower
            </button>
          </form>
        </section>

        <section className="management-card">
          <h2>Add inventory unit</h2>

          <form action={createInventoryUnit}>
            <label htmlFor="unit-project">Property</label>
            <select
              id="unit-project"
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

            <label htmlFor="unit-tower">Tower</label>
            <select id="unit-tower" name="towerId" defaultValue="">
              <option value="">No tower / not applicable</option>
              {towers.map((tower) => (
                <option key={tower.id} value={tower.id}>
                  {tower.project.name} — {tower.name} ({tower.code})
                </option>
              ))}
            </select>

            <label htmlFor="unit-code">Unit number</label>
            <input
              id="unit-code"
              name="code"
              placeholder="Example: A-101"
              required
            />

            <label htmlFor="unit-type">Unit type</label>
            <input
              id="unit-type"
              name="type"
              placeholder="Example: 2 BHK"
              required
            />

            <label htmlFor="unit-floor">Floor</label>
            <input id="unit-floor" name="floor" type="number" step="1" />

            <label htmlFor="unit-area">Area (sq. ft.)</label>
            <input
              id="unit-area"
              name="areaSqFt"
              type="number"
              min="0.01"
              step="0.01"
            />

            <label htmlFor="unit-price">Flat price (₹)</label>
            <input id="unit-price" name="price" type="number" min="0.01" max="9999999999.99" step="0.01" required />

            <label htmlFor="unit-status">Status</label>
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

            <button type="submit" disabled={properties.length === 0}>
              Add inventory unit
            </button>
          </form>
        </section>
      </div>

      <section className="management-card data-section">
        <h2>Existing properties</h2>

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
                  <td data-label="Property">{property.name}</td>
                  <td data-label="Code">{property.code}</td>
                  <td data-label="Status">{property.status}</td>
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

      <section className="management-card data-section">
        <h2>Existing towers</h2>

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
                  <td data-label="Property">{tower.project.name}</td>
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

      <section className="management-card data-section">
        <h2>Existing inventory units</h2>
        <InventoryCsvActions />

        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Unit</th>
                <th>Property</th>
                <th>Tower</th>
                <th>Type</th>
                <th>Floor</th>
                <th>Area (sq. ft.)</th>
                <th>Flat price</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {units.map((unit) => (
                <tr key={unit.id}>
                  <td data-label="Unit">{unit.code}</td>
                  <td data-label="Property">{unit.project.name}</td>
                  <td data-label="Tower">{unit.tower?.name ?? "—"}</td>
                  <td data-label="Type">{unit.type}</td>
                  <td data-label="Floor">{unit.floor ?? "—"}</td>
                  <td data-label="Area (sq. ft.)">{unit.areaSqFt?.toString() ?? "—"}</td>
                  <td data-label="Flat price">{unit.price ? `₹${unit.price.toString()}` : "Not set"}</td>
                  <td data-label="Status">{unit.status.replaceAll("_", " ")}</td>
                  <td data-label="Action">
                    <details>
                      <summary className="edit-unit-button">Edit</summary>

                      <form
                        action={updateInventoryUnit}
                        className="edit-unit-form"
                      >
                        <input
                          type="hidden"
                          name="id"
                          value={unit.id}
                        />

                        <label htmlFor={`edit-project-${unit.id}`}>
                          Property
                        </label>
                        <select
                          id={`edit-project-${unit.id}`}
                          name="projectId"
                          defaultValue={unit.projectId}
                          required
                        >
                          {properties.map((property) => (
                            <option key={property.id} value={property.id}>
                              {property.name} ({property.code})
                            </option>
                          ))}
                        </select>

                        <label htmlFor={`edit-tower-${unit.id}`}>
                          Tower
                        </label>
                        <select
                          id={`edit-tower-${unit.id}`}
                          name="towerId"
                          defaultValue={unit.towerId ?? ""}
                        >
                          <option value="">No tower / not applicable</option>
                          {towers.map((tower) => (
                            <option key={tower.id} value={tower.id}>
                              {tower.project.name} — {tower.name} ({tower.code})
                            </option>
                          ))}
                        </select>

                        <label htmlFor={`edit-code-${unit.id}`}>
                          Unit number
                        </label>
                        <input
                          id={`edit-code-${unit.id}`}
                          name="code"
                          defaultValue={unit.code}
                          required
                        />

                        <label htmlFor={`edit-type-${unit.id}`}>
                          Unit type
                        </label>
                        <input
                          id={`edit-type-${unit.id}`}
                          name="type"
                          defaultValue={unit.type}
                          required
                        />

                        <label htmlFor={`edit-floor-${unit.id}`}>
                          Floor
                        </label>
                        <input
                          id={`edit-floor-${unit.id}`}
                          name="floor"
                          type="number"
                          step="1"
                          defaultValue={unit.floor ?? ""}
                        />

                        <label htmlFor={`edit-area-${unit.id}`}>
                          Area (sq. ft.)
                        </label>
                        <input
                          id={`edit-area-${unit.id}`}
                          name="areaSqFt"
                          type="number"
                          min="0.01"
                          step="0.01"
                          defaultValue={unit.areaSqFt?.toString() ?? ""}
                        />

                        <label htmlFor={`edit-price-${unit.id}`}>
                          Flat price (₹)
                        </label>
                        <input
                          id={`edit-price-${unit.id}`}
                          name="price"
                          type="number"
                          min="0.01"
                          max="9999999999.99"
                          step="0.01"
                          defaultValue={unit.price?.toString() ?? ""}
                          required
                        />

                        <label htmlFor={`edit-status-${unit.id}`}>
                          Status
                        </label>
                        <select
                          id={`edit-status-${unit.id}`}
                          name="status"
                          defaultValue={unit.status}
                          required
                        >
                          {Object.values(UnitStatus).map((status) => (
                            <option key={status} value={status}>
                              {status.replaceAll("_", " ")}
                            </option>
                          ))}
                        </select>

                        <button type="submit">Save changes</button>
                      </form>
                    </details>
                  </td>
                </tr>
              ))}

              {units.length === 0 && (
                <tr>
                  <td colSpan={9}>No inventory units added yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
