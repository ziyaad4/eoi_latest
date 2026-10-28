
import { redirect } from "next/navigation";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { can } from "../../../../../lib/permissions";
import { prisma } from "../../../../../lib/prisma";
import EnquiryForm from "./EnquiryForm"

export const instant = false;

export default async function NewEnquiryPage() {
  const staff = await getCurrentStaff();

  if (!staff) redirect("/");

  if (!can(staff.role, "enquiry:create")) {
    redirect("/dashboard");
  }

  const projects = await prisma.project.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, code: true, name: true },
    orderBy: { name: "asc" },
  });

  return (
    <main style={{ maxWidth: 850, margin: "0 auto", padding: 32 }}>
      <p style={{ color: "#8b2635", fontWeight: 600 }}>
        SALES / ENQUIRIES
      </p>

      <h1 style={{ fontSize: 30, marginBottom: 8 }}>
        Create New Enquiry
      </h1>

      <p style={{ color: "#666", marginBottom: 28 }}>
        Register a customer enquiry for an active project.
      </p>

      <EnquiryForm projects={projects} />
    </main>
  );
}
