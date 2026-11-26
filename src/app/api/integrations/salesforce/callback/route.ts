import { NextRequest, NextResponse } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasStaffRole } from "@/src/lib/permissions";
import { saveSalesforceConnection } from "@/src/lib/integrations/salesforce/token-store";

function clearOAuthCookies(response: NextResponse) {
  response.cookies.delete("sf_oauth_state");
  response.cookies.delete("sf_code_verifier");
  response.cookies.delete("sf_oauth_staff_id");
  return response;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const staff = await getCurrentStaff();
  const initiatingStaffId = request.cookies.get("sf_oauth_staff_id")?.value;
  if (!staff || !initiatingStaffId || staff.id !== initiatingStaffId) {
    return clearOAuthCookies(NextResponse.json({ error: "Unauthorized OAuth callback" }, { status: 401 }));
  }
  if (!hasStaffRole(staff, "ADMIN")) {
    return clearOAuthCookies(NextResponse.json({ error: "Admin access required" }, { status: 403 }));
  }

  const code = searchParams.get("code");
  const returnedState = searchParams.get("state");
  const storedState = request.cookies.get("sf_oauth_state")?.value;
  const codeVerifier = request.cookies.get("sf_code_verifier")?.value;
  if (!returnedState || !storedState || !codeVerifier) {
    return clearOAuthCookies(NextResponse.json({ error: "Missing OAuth parameters or session cookies" }, { status: 400 }));
  }
  if (returnedState !== storedState) {
    return clearOAuthCookies(NextResponse.json({ error: "OAuth state validation failed" }, { status: 403 }));
  }

  // OAuth provider errors are surfaced generically after state validation; no raw description to browser.
  if (searchParams.has("error")) {
    return clearOAuthCookies(NextResponse.json({ error: "Salesforce authorization failed. Please try connecting again." }, { status: 400 }));
  }
  if (!code) {
    return clearOAuthCookies(NextResponse.json({ error: "Missing authorization code" }, { status: 400 }));
  }

  try {
    const { exchangeSalesforceCode } = await import("@/src/lib/integrations/salesforce/token-exchange");
    const tokens = await exchangeSalesforceCode(code, codeVerifier);
    const connection = await saveSalesforceConnection({ tokens, connectedById: staff.id });
    const response = NextResponse.json({
      success: true,
      message: "Salesforce connected successfully",
      organizationConnected: true,
      connection: {
        id: connection.id,
        organizationId: connection.organizationId,
        instanceUrl: connection.instanceUrl,
        status: connection.status,
        connectedById: connection.connectedById,
        lastConnectedAt: connection.lastConnectedAt,
      },
    });
    return clearOAuthCookies(response);
  } catch {
    // Avoid logging OAuth/token exchange exceptions that may contain sensitive provider data.
    return clearOAuthCookies(NextResponse.json({ error: "Failed to exchange Salesforce authorization code" }, { status: 502 }));
  }
}
