import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { getAccessibleProjectIds, getProjectAccessMap } from "@/src/lib/allotment/policy";
import { expireAllExpiredHolds } from "@/src/lib/allotment/inventory";
import { prisma } from "@/src/lib/prisma";
import LiveInventoryClient from "./LiveInventoryClient";

export default async function AllotmentLiveInventoryPage() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");

  await expireAllExpiredHolds();

  const accessibleProjectIds = await getAccessibleProjectIds(staff);
  const candidateProjects = await prisma.project.findMany({
    where: {
      status: "ACTIVE",
      ...(accessibleProjectIds !== null ? { id: { in: accessibleProjectIds } } : {}),
    },
    select: {
      id: true,
      code: true,
      name: true,
    },
    orderBy: { name: "asc" },
  });

  const projectIds = candidateProjects.map((project) => project.id);
  const [readMap, accessMap] = await Promise.all([
    getEffectivePermissionMap(staff.id, "allotment:read", projectIds),
    getProjectAccessMap(staff, projectIds),
  ]);

  const allowedProjects = candidateProjects.filter(
    (project) =>
      readMap.get(project.id) === true && accessMap.get(project.id) === true,
  );

  if (allowedProjects.length === 0) redirect("/dashboard");

  return (
    <main className="admin-unified-page">
      <header className="staff-admin-header">
        <div>
          <p className="page-eyebrow">ALLOTMENT / LIVE INVENTORY</p>
          <h1>Live unit inventory</h1>
          <p className="sales-subtitle">
            Real-time unit availability, active holds, and booked flats across your assigned projects.
          </p>
        </div>
        <div className="staff-admin-summary">
          <span className="badge badge-primary">
            {allowedProjects.length} Active {allowedProjects.length === 1 ? "Project" : "Projects"}
          </span>
        </div>
      </header>

      <LiveInventoryClient projects={allowedProjects} />
    </main>
  );
}
