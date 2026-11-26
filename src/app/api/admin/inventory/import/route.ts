
import { NextResponse } from "next/server";
import { parse } from "csv-parse/sync";
import { UnitStatus } from "@/src/generated/prisma/client";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { getProjectAccessMap } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";
import { enqueueSalesforceProjectSync } from "@/src/lib/integrations/salesforce/sync-queue";

const REQUIRED_HEADERS = [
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

function isValidPrice(value: string): boolean {
  return /^\d{1,10}(?:\.\d{1,2})?$/.test(value) &&
    Number.isFinite(Number(value)) &&
    Number(value) > 0;
}


export async function POST(request: Request) {
  const currentStaff = await getCurrentStaff();

  if (!currentStaff) {
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Please upload a CSV file." },
      { status: 400 }
    );
  }

  if (!file.name.toLowerCase().endsWith(".csv")) {
    return NextResponse.json(
      { error: "Only CSV files are allowed." },
      { status: 400 }
    );
  }

  if (file.size === 0 || file.size > 5 * 1024 * 1024) {
    return NextResponse.json(
      { error: "File must not be empty or larger than 5 MB." },
      { status: 400 }
    );
  }

  const csvText = await file.text();

  if (csvText.includes("\0")) {
    return NextResponse.json(
      { error: "The uploaded file is not a valid CSV." },
      { status: 400 }
    );
  }

  let records: Record<string, string>[];

  try {
    records = parse(csvText.replace(/^\uFEFF/, ""), {
      columns: true,
      skip_empty_lines: true,
      bom: true,
      trim: true,
      relax_column_count: false,
    });
  } catch {
    return NextResponse.json(
      { error: "Could not read CSV. Check its formatting and columns." },
      { status: 400 }
    );
  }

  if (records.length === 0) {
    return NextResponse.json(
      { error: "The CSV contains no inventory rows." },
      { status: 400 }
    );
  }

  if (records.length > 5000) {
    return NextResponse.json(
      { error: "A maximum of 5,000 flats can be imported at once." },
      { status: 400 }
    );
  }

  const actualHeaders = Object.keys(records[0]);

  if (
    actualHeaders.length !== REQUIRED_HEADERS.length ||
    REQUIRED_HEADERS.some((header) => !actualHeaders.includes(header))
  ) {
    return NextResponse.json(
      {
        error: "CSV headers do not match the required template.",
        requiredHeaders: REQUIRED_HEADERS,
      },
      { status: 400 }
    );
  }

 
  const projectCodes = [
    ...new Set(records.map((row) => row.projectCode?.trim().toUpperCase()).filter(Boolean)),
  ];

  const projects = await prisma.project.findMany({
    where: { code: { in: projectCodes } },
    select: { id: true, code: true },
  });

  const projectMap = new Map(projects.map((project) => [project.code, project.id]));

  const projectIds = projects.map((project) => project.id);
  const [permissionMap, projectAccessMap] = await Promise.all([
    getEffectivePermissionMap(currentStaff.id, "inventory:manage", projectIds),
    getProjectAccessMap(currentStaff, projectIds, true),
  ]);

  if (projectIds.some((projectId) =>
    permissionMap.get(projectId) !== true || projectAccessMap.get(projectId) !== true
  )) {
    return NextResponse.json(
      { error: "You do not have inventory management access to every project in this CSV." },
      { status: 403 }
    );
  }

  const towerCodes = [
    ...new Set(records.map((row) => row.towerCode?.trim().toUpperCase()).filter(Boolean)),
  ];

  const towers = await prisma.tower.findMany({
    where: { code: { in: towerCodes } },
    select: { id: true, code: true, projectId: true },
  });

  const towerMap = new Map(
    towers.map((tower) => [`${tower.projectId}:${tower.code}`, tower.id])
  );

  const seenCodes = new Set<string>();
  const skipped: { row: number; reason: string }[] = [];
  const validRows: {
    projectId: string;
    towerId: string | null;
    code: string;
    type: string;
    floor: number | null;
    areaSqFt: number | null;
    facing: string | null;
    price: string;
    status: UnitStatus;
    rowNumber: number;
  }[] = [];

  for (const [index, row] of records.entries()) {
    const rowNumber = index + 2;

    const projectCode = row.projectCode?.trim().toUpperCase();
    const towerCode = row.towerCode?.trim().toUpperCase();
    const code = row.unitCode?.trim().toUpperCase();
    const type = row.type?.trim();
    const floorValue = row.floor?.trim();
    const areaValue = row.areaSqFt?.trim();
    const facing = row.facing?.trim() || null;
    const priceValue = row.price?.trim();
    const statusValue = row.status?.trim() || "AVAILABLE";

    const projectId = projectMap.get(projectCode);

    if (!projectId) {
      skipped.push({ row: rowNumber, reason: `Project ${projectCode || "(blank)"} not found.` });
      continue;
    }

    const towerId = towerCode
      ? towerMap.get(`${projectId}:${towerCode}`) ?? null
      : null;

    if (towerCode && !towerId) {
      skipped.push({ row: rowNumber, reason: `Tower ${towerCode} not found in project ${projectCode}.` });
      continue;
    }

    if (!code || !type) {
      skipped.push({ row: rowNumber, reason: "Flat code and type are required." });
      continue;
    }

    if (!isValidPrice(priceValue || "")) {
      skipped.push({ row: rowNumber, reason: "Price must be a positive amount with up to 2 decimal places." });
      continue;
    }

    const floor = floorValue === "" ? null : Number(floorValue);
    const areaSqFt = areaValue === "" ? null : Number(areaValue);

    if (floor !== null && !Number.isInteger(floor)) {
      skipped.push({ row: rowNumber, reason: "Floor must be a whole number." });
      continue;
    }

    if (areaSqFt !== null && (!Number.isFinite(areaSqFt) || areaSqFt <= 0)) {
      skipped.push({ row: rowNumber, reason: "Area must be a positive number." });
      continue;
    }

    if (!Object.values(UnitStatus).includes(statusValue as UnitStatus)) {
      skipped.push({ row: rowNumber, reason: `Invalid status: ${statusValue}.` });
      continue;
    }

    const duplicateKey = `${projectId}:${code}`;

    if (seenCodes.has(duplicateKey)) {
      skipped.push({ row: rowNumber, reason: `Duplicate flat code ${code} in this CSV.` });
      continue;
    }

    seenCodes.add(duplicateKey);

    validRows.push({
      projectId,
      towerId,
      code,
      type,
      floor,
      areaSqFt,
      facing,
      price: priceValue!,
      rowNumber,
      
      status: statusValue as UnitStatus,
    });
  }

  
const existingUnits = await prisma.inventoryUnit.findMany({
  where: {
    OR: validRows.map((row) => ({
      projectId: row.projectId,
      code: row.code,
    })),
  },
  select: {
    projectId: true,
    code: true,
  },
});

const existingKeys = new Set(
  existingUnits.map((unit) => `${unit.projectId}:${unit.code}`)
);

const newRows = validRows.filter((row) => {
  const key = `${row.projectId}:${row.code}`;

  if (existingKeys.has(key)) {
    skipped.push({
      row: row.rowNumber,
      reason: `Flat ${row.code} already exists. Skipped.`,
    });

    return false;
  }

  return true;
});

// Remove rowNumber because it is not an InventoryUnit database field.
const rowsToInsert = newRows.map((row) => {
  return {
    projectId: row.projectId,
    towerId: row.towerId,
    code: row.code,
    type: row.type,
    floor: row.floor,
    areaSqFt: row.areaSqFt,
    facing: row.facing,
    price: row.price,
    status: row.status,
  };
});
await prisma.$transaction(async (tx) => {
  await tx.inventoryUnit.createMany({
    data: rowsToInsert,
    skipDuplicates: true,
  });
  const affectedProjectIds = [...new Set(rowsToInsert.map((row) => row.projectId))];
  for (const projectId of affectedProjectIds) {
    await enqueueSalesforceProjectSync(tx, projectId);
  }
});

return NextResponse.json({
  message: "Inventory import completed.",
  totalRows: records.length,
  imported: rowsToInsert.length,
  skipped: skipped.length,
  skippedRows: skipped,
});
}
