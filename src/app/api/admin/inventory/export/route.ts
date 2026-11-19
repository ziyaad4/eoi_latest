
import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { getProjectAccessMap } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";

function escapeCsv(value: unknown): string {
  const text = value == null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET() {
  const currentStaff = await getCurrentStaff();

  if (!currentStaff) {
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401 }
    );
  }

  const projects = await prisma.project.findMany({
    select: { id: true },
  });
  const projectIds = projects.map((project) => project.id);
  const [permissionMap, projectAccessMap] = await Promise.all([
    getEffectivePermissionMap(currentStaff.id, "inventory:manage", projectIds),
    getProjectAccessMap(currentStaff, projectIds, true),
  ]);
  const allowedProjectIds = projectIds.filter(
    (projectId) => permissionMap.get(projectId) === true &&
      projectAccessMap.get(projectId) === true,
  );

  if (allowedProjectIds.length === 0) {
    return NextResponse.json(
      { error: "You do not have inventory management access to any project." },
      { status: 403 }
    );
  }

  const units = await prisma.inventoryUnit.findMany({
    where: { projectId: { in: allowedProjectIds } },
    include: {
      project: {
        select: { code: true },
      },
      tower: {
        select: { code: true },
      },
    },
    orderBy: [
      { project: { code: "asc" } },
      { tower: { code: "asc" } },
      { code: "asc" },
    ],
  });

  const headers = [
    "projectCode",
    "towerCode",
    "unitCode",
    "type",
    "floor",
    "areaSqFt",
    "facing",
    "price",
    "status",
  ];

  const rows = units.map((unit) =>
    [
      unit.project.code,
      unit.tower?.code ?? "",
      unit.code,
      unit.type,
      unit.floor,
      unit.areaSqFt,
      unit.facing,
      unit.price,
      unit.status,
    ]
      .map(escapeCsv)
      .join(",")
  );

  const csv = [
    headers.map(escapeCsv).join(","),
    ...rows,
  ].join("\r\n");

  return new NextResponse("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="inventory-flats.csv"',
    },
  });
}
