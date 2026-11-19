import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { getCurrentStaff } from "../../../lib/current-staff";

export const instant = false;

export default async function GREDashboard() {
  await connection();

  const staff = await getCurrentStaff();

  if (!staff) {
    redirect("/login");
  }

  if (!staff.roles.includes("GRE")) {
    notFound();
  }

  return (
    <main className="workspace-content">
      <h1>GRE Workspace</h1>

      <p>
        Welcome, {staff.fullName}. Manage customer tagging and enquiries here.
      </p>

      <section>
        <h2>Customer management</h2>
        <p>Start by tagging a new customer or searching for an existing contact.</p>
      </section>
    </main>
  );
}