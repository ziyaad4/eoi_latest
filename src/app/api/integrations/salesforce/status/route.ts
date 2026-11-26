import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasStaffRole } from "@/src/lib/permissions";
import { prisma } from "@/src/lib/prisma";

export async function GET() {
  const staff = await getCurrentStaff();

  if (!staff) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 }
    );
  }

  if (!hasStaffRole(staff, "ADMIN")) {
    return NextResponse.json(
      { error: "Admin access required" },
      { status: 403 }
    );
  }

  const connection = await prisma.salesforceIntegration.findUnique({
    where: {
      connectionKey: "primary",
    },
    select: {
      organizationId: true,
      instanceUrl: true,
      status: true,
      connectedById: true,
      lastConnectedAt: true,
      lastRefreshedAt: true,
      lastError: true,
    },
  });

  if (!connection) {
    return NextResponse.json({
      connected: false,
      status: "DISCONNECTED",
      message: "Salesforce is not connected",
    });
  }

  return NextResponse.json({
    connected: connection.status === "CONNECTED",
    status: connection.status,
    organizationId: connection.organizationId,
    instanceUrl: connection.instanceUrl,
    connectedById: connection.connectedById,
    lastConnectedAt: connection.lastConnectedAt,
    lastRefreshedAt: connection.lastRefreshedAt,
    lastError: connection.lastError,
  });
}