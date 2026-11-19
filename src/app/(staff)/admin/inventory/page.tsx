
import { redirect } from "next/navigation";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { getProjectAccessMap } from "@/src/lib/allotment/policy";
import { prisma } from "../../../../lib/prisma";
import InventoryClient from "./InventoryClient";

  export const instant = false

export default async function AdminInventoryPage() {



  const staff = await getCurrentStaff();

  if (!staff) {
    redirect("/");
  }

  const projects = await prisma.project.findMany({
    where: { status: "ACTIVE" },
    select: {
      id: true,
      code: true,
      name: true,
    },
    orderBy: { name: "asc" },
  });

  const projectIds = projects.map((project) => project.id);
  const [inventoryManageMap, projectManageAccessMap] = await Promise.all([
    getEffectivePermissionMap(staff.id, "inventory:manage", projectIds),
    getProjectAccessMap(staff, projectIds, true),
  ]);
  const allowedProjects = projects.filter((project) =>
    inventoryManageMap.get(project.id) === true &&
    projectManageAccessMap.get(project.id) === true
  );
  if (allowedProjects.length === 0) redirect("/dashboard");

  return (
    <main style={{ padding: "32px", maxWidth: "1400px", margin: "0 auto" }}>
      <p style={{ color: "var(--brass-strong)", fontWeight: 600, marginBottom: 8 }}>
        ADMINISTRATION / INVENTORY
      </p>

      <h1 style={{ fontSize: 30, margin: "0 0 8px" }}>
        Inventory Management
      </h1>

      <p style={{ color: "var(--muted)", marginBottom: 28 }}>
        View flat availability and monitor active reservation holds.
      </p>

      <InventoryClient projects={allowedProjects} />
    </main>
  );
}
