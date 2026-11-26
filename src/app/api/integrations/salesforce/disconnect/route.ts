import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasStaffRole } from "@/src/lib/permissions";
import { prisma } from "@/src/lib/prisma";

export async function DELETE(request: Request) {
  const origin = request.headers.get("origin");
  const expectedOrigin = new URL(process.env.SF_CALLBACK_URL!).origin;

  if (!origin || origin !== expectedOrigin) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const staff = await getCurrentStaff();
  if (!staff) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasStaffRole(staff, "ADMIN")) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const connection = await prisma.salesforceIntegration.findUnique({
    where: { connectionKey: "primary" },
    select: { id: true, status: true },
  });
  if (!connection) {
    return NextResponse.json({ success: false, message: "No Salesforce connection found" }, { status: 404 });
  }

  // Always clear refresh leases, including when already disconnected.
  await prisma.salesforceIntegration.update({
    where: { connectionKey: "primary" },
    data: {
      status: "DISCONNECTED",
      encryptedAccessToken: "",
      encryptedRefreshToken: "",
      lastRefreshedAt: null,
      refreshLockOwner: null,
      refreshLockExpiresAt: null,
      lastError: null,
    },
  });

  return NextResponse.json({
    success: true,
    status: "DISCONNECTED",
    message: "Salesforce disconnected successfully; stale refresh locks cleared.",
  });
}
