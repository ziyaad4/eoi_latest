
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "../../lib/current-staff";

export const instant = false;

export default async function DashboardPage() {
  await connection();

  const staff = await getCurrentStaff();

  if (!staff) {
    redirect("/");
  }

  switch (staff.role) {
    case "ADMIN":
      redirect("/admin");

    case "SALES_EXECUTIVE":
      redirect("/sales");

    case "SALES_MANAGER":
      redirect("/sales/manager");

    case "FINANCE":
      redirect("/finance");

    case "GRE":
      redirect("/gre");

    case "SITE_HEAD":
      redirect("/allotment/eoi-selection");

    case "RSH":
      redirect("/allotment/eoi-selection");

    default:
      return (
        <main>
          <h1>Access unavailable</h1>
          <p>
            Your account does not have a recognized staff role.
            Please contact your administrator.
          </p>
        </main>
      );
  }
}
