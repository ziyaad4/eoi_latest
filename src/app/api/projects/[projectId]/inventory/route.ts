
import { NextResponse } from "next/server";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { can } from "../../../../../lib/permissions";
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

  if (!can(staff.role, "inventory:manage")) {
    return NextResponse.json(
      { error: "You do not have permission to view this inventory." },
      { status: 403 },
    );
  }

  const { projectId } = await params;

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
