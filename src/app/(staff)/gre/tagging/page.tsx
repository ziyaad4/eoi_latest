import { redirect } from "next/navigation";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";
import EnquiryForm from "../../sales/enquiries/new/EnquiryForm";

export const instant = false;

export default async function GRETaggingPage() {
  const staff = await getCurrentStaff();

  if (!staff) redirect("/login");

  if (!can(staff.roles, "customer:tag")) {
    redirect("/dashboard");
  }

  const [projects, salesExecutives, salesManagers] = await Promise.all([
    prisma.project.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, code: true, name: true },
      orderBy: { name: "asc" },
    }),

    prisma.staffUser.findMany({
      where: {
        role: "SALES_EXECUTIVE",
        isActive: true,
      },
      select: {
        id: true,
        fullName: true,
      },
      orderBy: { fullName: "asc" },
    }),

    prisma.staffUser.findMany({
      where: {
        role: "SALES_MANAGER",
        isActive: true,
      },
      select: {
        id: true,
        fullName: true,
      },
      orderBy: { fullName: "asc" },
    }),
  ]);

  return (
    <main className="sales-dashboard new-enquiry-page">
      <header className="new-enquiry-heading">
        <div>
          <p className="sales-eyebrow">GRE WORKSPACE / CUSTOMER MANAGEMENT</p>
          <h1>Customer tagging</h1>
          <p className="sales-subtitle">
            Register customers, verify their mobile number and assign enquiries
            to a Sales Executive.
          </p>
        </div>
      </header>

      {projects.length === 0 ? (
        <section className="new-enquiry-empty">
          <strong>No active projects available</strong>
          <p>Ask an administrator to activate a project.</p>
        </section>
      ) : salesExecutives.length === 0 ? (
        <section className="new-enquiry-empty">
          <strong>No active Sales Executives available</strong>
          <p>Ask an administrator to activate a Sales Executive account.</p>
        </section>
      ) : (
        <EnquiryForm
          projects={projects}
          salesExecutives={salesExecutives}
          salesManagers={salesManagers}
        />
      )}
    </main>
  );
}