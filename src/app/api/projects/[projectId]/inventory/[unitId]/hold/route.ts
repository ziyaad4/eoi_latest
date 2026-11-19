
import { NextResponse } from "next/server";
import { getCurrentStaff } from "../../../../../../../lib/current-staff";
import { hasEffectivePermission } from "../../../../../../../lib/authorization/effective-permissions";
import { hasProjectAccess } from "../../../../../../../lib/allotment/policy";
import { createInventoryHold } from "../../../../../../../lib/inventory-holds";

type RouteContext = {
  params: Promise<{
    projectId: string;
    unitId: string;
  }>;
};

export async function POST(
  request: Request,
  { params }: RouteContext,
) {
  const staff = await getCurrentStaff();

  if (!staff) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 },
    );
  }

  const { projectId, unitId } = await params;
  const [allowedPermission, allowedProject] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "inventory:manage",
      projectId,
    }),
    hasProjectAccess(staff, projectId, true),
  ]);

  if (!allowedPermission || !allowedProject) {
    return NextResponse.json(
      { error: "You do not have permission to place inventory holds." },
      { status: 403 },
    );
  }

  let body: { eoiId?: unknown; holdMinutes?: unknown };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  if (
    typeof body.eoiId !== "string" ||
    !body.eoiId.trim()
  ) {
    return NextResponse.json(
      { error: "A valid EOI ID is required." },
      { status: 400 },
    );
  }

  if (
    body.holdMinutes !== undefined &&
    (typeof body.holdMinutes !== "number" ||
      !Number.isInteger(body.holdMinutes) ||
      body.holdMinutes < 1 ||
      body.holdMinutes > 60)
  ) {
    return NextResponse.json(
      { error: "Hold duration must be between 1 and 60 minutes." },
      { status: 400 },
    );
  }

  try {
    // Verify the unit belongs to the project in the URL.
    const { prisma } = await import("../../../../../../../lib/prisma");

    const unit = await prisma.inventoryUnit.findFirst({
      where: { id: unitId, projectId },
      select: { id: true },
    });

    if (!unit) {
      return NextResponse.json(
        { error: "Unit not found in this project." },
        { status: 404 },
      );
    }

    const hold = await createInventoryHold({
      eoiId: body.eoiId,
      inventoryUnitId: unitId,
      holdMinutes:
        typeof body.holdMinutes === "number"
          ? body.holdMinutes
          : 15,
    });

    return NextResponse.json(
      {
        message: "Inventory hold created successfully.",
        hold: {
          id: hold.id,
          eoiId: hold.eoiId,
          inventoryUnitId: hold.inventoryUnitId,
          status: hold.status,
          heldAt: hold.heldAt,
          expiresAt: hold.expiresAt,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to create hold.";

    if (
      message.includes("already held") ||
      message.includes("already has an active inventory hold") ||
      message.includes("not available")
    ) {
      return NextResponse.json({ error: message }, { status: 409 });
    }

    if (
      message === "EOI not found." ||
      message === "Inventory unit not found."
    ) {
      return NextResponse.json({ error: message }, { status: 404 });
    }

    console.error("Create inventory hold error:", error);

    return NextResponse.json(
      { error: "Unable to create inventory hold." },
      { status: 500 },
    );
  }
}
