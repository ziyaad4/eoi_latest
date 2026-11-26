import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { getCurrentStaff } from "../../../../lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../lib/prisma";

import {
  createLocation,
  updateLocation,
  deactivateLocation,
} from "./actions";

export const instant = false;

type LocationsPageProps = {
  searchParams: Promise<{
    error?: string;
    success?: string;
  }>;
};

const errorMessages: Record<string, string> = {
  "missing-fields": "All location fields are required.",
  "invalid-length": "One or more fields exceed the allowed length.",
  duplicate:
    "This location already exists for the selected city and state.",
  "not-found": "The selected location could not be found.",
  "already-inactive": "This location is already inactive.",
};

const successMessages: Record<string, string> = {
  created: "Location added successfully.",
  updated: "Location updated successfully.",
  deactivated: "Location deactivated successfully.",
};

export default async function LocationsPage({
  searchParams,
}: LocationsPageProps) {
  await connection();

  const staff = await getCurrentStaff();

  if (!staff) {
    redirect("/");
  }

  if (!(await hasEffectivePermission({
    staffId: staff.id,
    permission: "locations:manage",
  }))) {
    notFound();
  }

  const [params, locations] = await Promise.all([
    searchParams,
    prisma.interestedLocation.findMany({
      orderBy: [
        { state: "asc" },
        { city: "asc" },
        { name: "asc" },
      ],
    }),
  ]);

  const activeCount = locations.filter((l) => l.isActive).length;

  return (
    <main className="admin-unified-page">
      <header className="staff-admin-header">
        <div>
          <p className="page-eyebrow">ADMINISTRATION</p>
          <h1>Location management</h1>
          <p className="sales-subtitle">
            Manage preferred customer locations available in the Walk-in and Enquiry forms.
          </p>
        </div>
        <div className="staff-admin-summary">
          <span className="badge badge-primary">{activeCount} Active</span>
          <span className="badge">{locations.length} Total</span>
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

      <form action={createLocation} className="staff-create-card">
        <div className="admin-card-head">
          <h2>Add new location</h2>
          <p className="field-hint">
            Add a locality, city, and state option for walk-in lead capture.
          </p>
        </div>

        <div className="field-grid">
          <div className="field">
            <label className="field-label" htmlFor="location-name">Location name</label>
            <input
              id="location-name"
              name="name"
              placeholder="Example: Bandra"
              maxLength={191}
              required
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="location-city">City</label>
            <input
              id="location-city"
              name="city"
              placeholder="Example: Mumbai"
              maxLength={100}
              required
            />
          </div>

          <div className="field kv-wide">
            <label className="field-label" htmlFor="location-state">State</label>
            <input
              id="location-state"
              name="state"
              placeholder="Example: Maharashtra"
              maxLength={100}
              required
            />
          </div>
        </div>

        <div className="admin-card-footer">
          <button type="submit" className="btn">Add location</button>
        </div>
      </form>

      <section className="data-section">
        <div className="staff-section-header">
          <h2>Existing locations</h2>
          <span className="field-hint">{locations.length} configured</span>
        </div>

        {locations.length === 0 ? (
          <div className="empty-state">
            <strong>No locations added yet</strong>
            <p>Add your first locality above to populate Walk-in Form options.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Location</th>
                  <th>City</th>
                  <th>State</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {locations.map((location) => {
                  const formId = `loc-form-${location.id}`;
                  return (
                    <tr key={location.id}>
                      <td data-label="Location">
                        <input
                          form={formId}
                          name="name"
                          defaultValue={location.name}
                          aria-label={`Location name for ${location.name}`}
                          maxLength={191}
                          className="admin-table-input"
                          required
                        />
                      </td>
                      <td data-label="City">
                        <input
                          form={formId}
                          name="city"
                          defaultValue={location.city}
                          aria-label={`City for ${location.name}`}
                          maxLength={100}
                          className="admin-table-input"
                          required
                        />
                      </td>
                      <td data-label="State">
                        <input
                          form={formId}
                          name="state"
                          defaultValue={location.state}
                          aria-label={`State for ${location.name}`}
                          maxLength={100}
                          className="admin-table-input"
                          required
                        />
                      </td>
                      <td data-label="Status">
                        {location.isActive ? (
                          <span className="badge badge-success">Active</span>
                        ) : (
                          <span className="badge badge-danger">Inactive</span>
                        )}
                      </td>
                      <td data-label="Actions">
                        <form id={formId} action={updateLocation} className="staff-row-actions">
                          <input type="hidden" name="id" value={location.id} />
                          <button type="submit" className="btn btn-secondary btn-sm">
                            Save
                          </button>
                          {location.isActive && (
                            <button
                              type="submit"
                              formAction={deactivateLocation}
                              formNoValidate
                              className="btn btn-danger btn-sm"
                            >
                              Deactivate
                            </button>
                          )}
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
