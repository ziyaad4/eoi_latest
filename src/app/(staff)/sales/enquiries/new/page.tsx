import { redirect } from "next/navigation";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { can } from "../../../../../lib/permissions";
import { prisma } from "../../../../../lib/prisma";
import EnquiryForm from "./EnquiryForm";

export const instant = false;

export default async function NewEnquiryPage() {
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!can(staff.role, "enquiry:create")) redirect("/dashboard");

  const projects = await prisma.project.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, code: true, name: true },
    orderBy: { name: "asc" },
  });

  return (
    <main className="sales-dashboard new-enquiry-page">
      <a className="finance-back-link" href="/sales">← Sales workspace</a>
      <header className="new-enquiry-heading">
        <div>
          <p className="sales-eyebrow">SALES WORKSPACE / ENQUIRIES</p>
          <h1>Create a new enquiry</h1>
          <p className="sales-subtitle">Add the customer details, select a project and verify the customer before continuing.</p>
        </div>
        <div className="new-enquiry-secure-note"><span aria-hidden="true">✓</span><span>Customer details are handled securely</span></div>
      </header>
      {projects.length === 0 ? (
        <section className="new-enquiry-empty">
          <strong>No active projects available</strong>
          <p>Ask an administrator to activate a project before registering a new enquiry.</p>
        </section>
      ) : <EnquiryForm projects={projects} />}
    </main>
  );
}
