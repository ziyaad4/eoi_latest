import { redirect } from "next/navigation";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { can } from "../../../../../lib/permissions";

export default async function NewEnquiryPage() {
  const staff = await getCurrentStaff();

  if (!staff) redirect("/login");

  if (can(staff.roles, "customer:tag")) {
    redirect("/gre/tagging");
  }

  redirect("/dashboard");
}