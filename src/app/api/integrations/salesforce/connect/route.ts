import { randomBytes, createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createSalesforceAuthorizationUrl } from "@/src/lib/integrations/salesforce/auth";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasStaffRole } from "@/src/lib/permissions";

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
      { error: "Forbidden: Admin access required" },
      { status: 403 }
    );
  }
  // Generate CSRF state
  const state = randomBytes(32).toString("hex");

  // Generate PKCE verifier
  const codeVerifier = randomBytes(32).toString("base64url");

  // Generate PKCE challenge
  const codeChallenge = createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");

  // Build Salesforce authorization URL
  const authorizationUrl = createSalesforceAuthorizationUrl(
    state,
    codeChallenge
  );

  const response = NextResponse.redirect(authorizationUrl);

  const secure = process.env.NODE_ENV === "production";

  // Store temporary OAuth security values in HTTP-only cookies
  response.cookies.set("sf_oauth_state", state, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });

  response.cookies.set("sf_code_verifier", codeVerifier, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });

  response.cookies.set("sf_oauth_staff_id", staff.id, {
  httpOnly: true,
  secure,
  sameSite: "lax",
  path: "/",
  maxAge: 600,
});

  return response;
}