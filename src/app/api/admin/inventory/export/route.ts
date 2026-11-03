
import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { can } from "@/src/lib/permissions";
import { prisma } from "@/src/lib/prisma";

function escapeCsv(value: unknown): string {
  const text = value == null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET() {
  const currentStaff = await getCurrentStaff();

  if (!currentStaff || !can(currentStaff.role, "inventory:manage")) {
    return NextResponse.json(
      { error: "You do not have permission to export inventory." },
      { status: 403 }
    );
  }

  const units = await prisma.inventoryUnit.findMany({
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
