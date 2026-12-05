import { redirect } from "next/navigation";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { getProjectAccessMap } from "@/src/lib/allotment/policy";
import { expireAllExpiredHolds } from "@/src/lib/allotment/inventory";
import { prisma } from "../../../../lib/prisma";
import InventoryClient from "./InventoryClient";

export default async function AdminInventoryPage() {
  const staff = await getCurrentStaff();

  if (!staff) {
    redirect("/");
  }

  await expireAllExpiredHolds();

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
  const allowedProjects = projects.filter(
    (project) =>
      inventoryManageMap.get(project.id) === true &&
      projectManageAccessMap.get(project.id) === true,
  );
  if (allowedProjects.length === 0) redirect("/dashboard");

  return (
    <main className="admin-unified-page">
      <header className="staff-admin-header">
        <div>
          <p className="page-eyebrow">ADMINISTRATION</p>
          <h1>Inventory management</h1>
        </div>
        <div className="staff-admin-summary">
          <span className="badge badge-primary">{allowedProjects.length} Active Projects</span>
        </div>
      </header>

      <InventoryClient projects={allowedProjects} />
    </main>
  );
}
