"use server";

import { headers } from "next/headers";
import { createBookingEsignSession } from "@/src/lib/allotment/esign";

export async function startBookingEsignAction(token: string, signatureNames: Record<string, string>) {
  try {
    const requestHeaders = await headers();
    const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
    const result = await createBookingEsignSession({
      token,
      signatureNames,
      ipAddress: forwarded || requestHeaders.get("x-real-ip") || "unknown",
      userAgent: requestHeaders.get("user-agent") || "unknown",
    });
    return { success: true, signingUrl: result.signingUrl, provider: result.provider };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const messages: Record<string, string> = {
      ESIGN_PROVIDER_NOT_CONFIGURED: "The e-sign provider has not been configured. Please contact your Sales Manager to arrange signing.",
      ESIGN_PROVIDER_MUST_USE_HTTPS: "The e-sign provider endpoint must use HTTPS.",
      ESIGN_PROVIDER_REQUEST_FAILED: "The e-sign provider is temporarily unavailable. Please try again later.",
      ESIGN_PROVIDER_RESPONSE_INVALID: "The e-sign provider returned an invalid response.",
      ESIGN_PROVIDER_URL_INVALID: "The e-sign provider returned an insecure signing link.",
      BOOKING_LINK_INVALID: "This booking link is invalid or expired.",
      BOOKING_DOCUMENTS_NOT_READY: "The approved cost sheet and booking terms are not available.",
      ALL_APPLICANTS_KYC_REQUIRED: "Complete PAN and Aadhaar verification for every applicant before signing.",
      SIGNATURE_NAME_MISMATCH: "Enter each applicant’s full legal name exactly as shown in the booking form.",
      APP_BASE_URL_NOT_CONFIGURED: "The application base URL is not configured.",
    };
    return { success: false, message: messages[code] ?? "Could not start e-sign. Please contact your Sales Manager." };
  }
}
