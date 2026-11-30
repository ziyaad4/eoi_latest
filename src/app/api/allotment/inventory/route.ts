import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { hasProjectAccess } from "@/src/lib/allotment/policy";
import { getInventoryAvailability } from "@/src/lib/inventory-availability";

export async function GET(request: Request) {
  const staff = await getCurrentStaff();
  if (!staff) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const projectId = searchParams.get("projectId")?.trim() ?? "";
  if (!projectId) {
    return NextResponse.json({ error: "Project ID is required." }, { status: 400 });
  }

  const [allowedPermission, allowedProject] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "allotment:read",
      projectId,
    }),
    hasProjectAccess(staff, projectId),
  ]);

  if (!allowedPermission || !allowedProject) {
    return NextResponse.json(
      { error: "You do not have permission to view this project's live inventory." },
      { status: 403 },
    );
  }

  try {
    const inventory = await getInventoryAvailability(projectId);
    return NextResponse.json({
      inventory,
      fetchedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Live allotment inventory error:", error);
    return NextResponse.json(
      { error: "Unable to load live inventory." },
      { status: 500 },
    );
  }
}
