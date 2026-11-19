
import { NextResponse } from "next/server";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { hasEffectivePermission } from "../../../../../lib/authorization/effective-permissions";
import { hasProjectAccess } from "../../../../../lib/allotment/policy";
import { getInventoryAvailability } from "../../../../../lib/inventory-availability";

type RouteContext = {
  params: Promise<{ projectId: string }>;
};

export async function GET(
  _request: Request,
  { params }: RouteContext,
) {
  const staff = await getCurrentStaff();

  if (!staff) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 },
    );
  }

  const { projectId } = await params;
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
      { error: "You do not have permission to view this inventory." },
      { status: 403 },
    );
  }

  try {
    const inventory = await getInventoryAvailability(projectId);

    return NextResponse.json({ inventory });
  } catch (error) {
    console.error("Inventory availability error:", error);

    return NextResponse.json(
      { error: "Unable to retrieve inventory." },
      { status: 500 },
    );
  }
}
