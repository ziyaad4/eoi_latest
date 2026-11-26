import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasStaffRole } from "@/src/lib/permissions";
import {
  salesforceApiJson,
  salesforceApiPath,
} from "@/src/lib/integrations/salesforce/api-client";

type SalesforceLimitsResponse = Record<string, unknown>;

export async function GET() {
  const staff = await getCurrentStaff();

  if (!staff) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasStaffRole(staff, "ADMIN")) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    // Read-only Salesforce REST endpoint; no CRM records are created or modified.
    await salesforceApiJson<SalesforceLimitsResponse>(
      salesforceApiPath("/limits")
    );

    return NextResponse.json({
      success: true,
      status: "CONNECTED",
      message: "Salesforce API connection verified.",
      checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Salesforce API connection test failed.";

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
