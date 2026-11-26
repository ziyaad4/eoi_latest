import Link from "next/link";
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
    <main className="admin-unified-page">
      <header className="staff-admin-header">
        <div>
          <p className="page-eyebrow">GRE WORKSPACE</p>
          <h1>Welcome, {staff.fullName}</h1>
          <p className="sales-subtitle">
            Register walk-in customers, verify mobile OTPs, and route enquiries to Sales Executives.
          </p>
        </div>
        <Link href="/gre/tagging" className="btn">
          + Tag walk-in customer
        </Link>
      </header>

      <section className="admin-actions">
        <h2>Customer management</h2>

        <div className="action-grid">
          <Link className="action-card" href="/gre/tagging">
            <span>Customer Tagging</span>
            <strong>Register &amp; verify walk-in leads</strong>
            <p>Capture customer details, send OTP verification, and assign a Sales Executive.</p>
          </Link>

          <Link className="action-card" href="/sales/enquiries">
            <span>Enquiries</span>
            <strong>Review active customer enquiries</strong>
            <p>Look up existing customer contacts and check tagging or walk-in status.</p>
          </Link>
        </div>
      </section>
    </main>
  );
}
