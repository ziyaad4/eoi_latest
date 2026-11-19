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

  return (
    <main>
      <p className="page-eyebrow">Administration</p>
      <h1>Location Management</h1>
      <p>Manage locations available in the Walk-in Form.</p>
      {params.error === "missing-fields" && (
  <p role="alert">All location fields are required.</p>
)}

{params.error === "invalid-length" && (
  <p role="alert">One or more fields exceed the allowed length.</p>
)}

{params.error === "duplicate" && (
  <p role="alert">
    This location already exists for the selected city and state.
  </p>
)}

{params.error === "not-found" && (
  <p role="alert">The selected location could not be found.</p>
)}

{params.error === "already-inactive" && (
  <p role="alert">This location is already inactive.</p>
)}

{params.success === "created" && (
  <p role="status">Location added successfully.</p>
)}

{params.success === "updated" && (
  <p role="status">Location updated successfully.</p>
)}

{params.success === "deactivated" && (
  <p role="status">Location deactivated successfully.</p>
)}

      <section className="management-card">
  <h2>Add new location</h2>

  <form action={createLocation}>
    <label htmlFor="location-name">Location name</label>
    <input
      id="location-name"
      name="name"
      placeholder="Example: Bandra"
      maxLength={191}
      required
    />

    <label htmlFor="location-city">City</label>
    <input
      id="location-city"
      name="city"
      placeholder="Example: Mumbai"
      maxLength={100}
      required
    />

    <label htmlFor="location-state">State</label>
    <input
      id="location-state"
      name="state"
      placeholder="Example: Maharashtra"
      maxLength={100}
      required
    />

    <button type="submit">Add location</button>
  </form>
</section>
<section className="management-card">
  <h2>Existing locations</h2>

  {locations.length === 0 ? (
    <p>No locations have been added yet.</p>
  ) : (
    <div className="table-scroll">
  {locations.map((location) => (
    <form
      key={location.id}
      action={updateLocation}
      className="management-card"
    >
      <input type="hidden" name="id" value={location.id} />

      <h3>{location.isActive ? "Active location" : "Inactive location"}</h3>

      <label>
        Location
        <input
          name="name"
          defaultValue={location.name}
          maxLength={191}
          required
        />
      </label>

      <label>
        City
        <input
          name="city"
          defaultValue={location.city}
          maxLength={100}
          required
        />
      </label>

      <label>
        State
        <input
          name="state"
          defaultValue={location.state}
          maxLength={100}
          required
        />
      </label>

      <button type="submit">Save changes</button>
      {location.isActive && (
  <button
    type="submit"
    formAction={deactivateLocation}
    formNoValidate
  >
    Deactivate location
  </button>
)}
    </form>
  ))}
</div>
  )}
</section>
    </main>
  );
}