import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasStaffRole } from "@/src/lib/permissions";
import { prisma } from "@/src/lib/prisma";
import { refreshSalesforceAccessToken } from "@/src/lib/integrations/salesforce/token-refresh";

export async function POST() {
  const staff = await getCurrentStaff();

  if (!staff) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasStaffRole(staff, "ADMIN")) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const before = await prisma.salesforceIntegration.findUnique({
    where: { connectionKey: "primary" },
    select: { status: true, lastRefreshedAt: true },
  });

  if (!before || before.status !== "CONNECTED") {
    return NextResponse.json(
      { success: false, message: "Salesforce is not connected." },
      { status: 409 }
    );
  }

  try {
    // Explicitly exercises the refresh-token grant and saves token rotation encrypted.
    const refreshed = await refreshSalesforceAccessToken();

    return NextResponse.json({
      success: true,
      status: "CONNECTED",
      message: "Salesforce refresh token verified successfully.",
      checkedAt: new Date().toISOString(),
      lastRefreshedAt: refreshed.refreshedAt.toISOString(),
      instanceUrl: refreshed.instanceUrl,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Salesforce refresh-token verification failed.";

    return NextResponse.json(
      {
        success: false,
        status: "ERROR",
        message,
        checkedAt: new Date().toISOString(),
      },
      { status: 502 }
    );
  }
}
