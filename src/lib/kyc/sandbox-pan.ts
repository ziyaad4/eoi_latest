import "server-only";

import { getSandboxAccessToken, getSandboxApiKey, getSandboxBaseUrl } from "./sandbox-auth";

type PanVerificationResponse = {
  code?: number;
  transaction_id?: string;
  data?: {
    status?: string;
    name_as_per_pan_match?: boolean;
    date_of_birth_match?: boolean;
  };
};

export async function verifyPan(input: {
  pan: string;
  name: string;
  dateOfBirth: Date;
}): Promise<{
  verified: boolean;
  transactionId: string | null;
  reason?: "PROVIDER_ERROR" | "NAME_MISMATCH" | "DOB_MISMATCH" | "NAME_AND_DOB_MISMATCH" | "PAN_INVALID";
}> {
  const token = await getSandboxAccessToken();
  const dateOfBirth = [
    String(input.dateOfBirth.getDate()).padStart(2, "0"),
    String(input.dateOfBirth.getMonth() + 1).padStart(2, "0"),
    input.dateOfBirth.getFullYear(),
  ].join("/");

  const response = await fetch(`${getSandboxBaseUrl()}/kyc/pan/verify`, {
    method: "POST",
    headers: {
      Authorization: token,
      "x-api-key": getSandboxApiKey(),
      "x-api-version": "1.0.0",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      "@entity": "in.co.sandbox.kyc.pan_verification.request",
      pan: input.pan.toUpperCase(),
      name_as_per_pan: input.name,
      date_of_birth: dateOfBirth,
      consent: "Y",
      reason: "For onboarding customers",
    }),
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => null)) as PanVerificationResponse | null;
  if (!response.ok || !payload?.data) {
    console.error("Sandbox PAN verification failed", {
      httpStatus: response.status,
      code: payload?.code,
    });
    return { verified: false, transactionId: payload?.transaction_id ?? null, reason: "PROVIDER_ERROR" };
  }

  const nameMatches = payload.data.name_as_per_pan_match === true;
  const dobMatches = payload.data.date_of_birth_match === true;
  const panIsValid = payload.data.status?.toLowerCase() === "valid";
  const verified = panIsValid && nameMatches && dobMatches;

  let reason: "NAME_MISMATCH" | "DOB_MISMATCH" | "NAME_AND_DOB_MISMATCH" | "PAN_INVALID" | undefined;
  if (!nameMatches && !dobMatches) reason = "NAME_AND_DOB_MISMATCH";
  else if (!nameMatches) reason = "NAME_MISMATCH";
  else if (!dobMatches) reason = "DOB_MISMATCH";
  else if (!panIsValid) reason = "PAN_INVALID";

  return {
    verified,
    transactionId: payload.transaction_id ?? null,
    reason,
  };
}
