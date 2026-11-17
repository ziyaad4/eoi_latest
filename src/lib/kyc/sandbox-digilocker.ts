import "server-only";

import { getSandboxAccessToken, getSandboxApiKey, getSandboxBaseUrl } from "./sandbox-auth";

type SandboxEnvelope<T> = {
  code?: number;
  transaction_id?: string;
  data?: T;
  message?: string;
};

export async function createDigilockerSession() {
  const token = await getSandboxAccessToken();
  const response = await fetch(`${getSandboxBaseUrl()}/kyc/digilocker-sdk/sessions/create`, {
    method: "POST",
    headers: {
      Authorization: token,
      "x-api-key": getSandboxApiKey(),
      "x-api-version": "1.0.0",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      "@entity": "in.co.sandbox.kyc.digilocker.sdk.session.request",
      flow: "signin",
      // Sandbox test mocks match the documented Aadhaar + PAN example.
      // Keep production scoped to Aadhaar because PAN is verified separately.
      doc_types: process.env.SANDBOX_ENV === "production" ? ["aadhaar"] : ["aadhaar", "pan"],
    }),
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => null)) as SandboxEnvelope<{
    id?: string;
    status?: string;
  }> | null;

  if (!response.ok || !payload?.data?.id) {
    console.error("DigiLocker session creation failed", {
      httpStatus: response.status,
      code: payload?.code,
    });
    throw new Error("DIGILOCKER_SESSION_CREATE_FAILED");
  }

  return {
    sessionId: payload.data.id,
    transactionId: payload.transaction_id ?? null,
  };
}

export async function getDigilockerSessionStatus(sessionId: string) {
  const token = await getSandboxAccessToken();
  const response = await fetch(
    `${getSandboxBaseUrl()}/kyc/digilocker-sdk/sessions/${encodeURIComponent(sessionId)}/status`,
    {
      method: "GET",
      headers: {
        Authorization: token,
        "x-api-key": getSandboxApiKey(),
        "x-api-version": "1.0.0",
      },
      cache: "no-store",
    },
  );

  const payload = (await response.json().catch(() => null)) as SandboxEnvelope<{
    id?: string;
    status?: string;
  }> | null;

  if (!response.ok || !payload?.data) {
    console.error("DigiLocker status lookup failed", {
      httpStatus: response.status,
      code: payload?.code,
    });
    throw new Error("DIGILOCKER_STATUS_FAILED");
  }

  return {
    status: payload.data.status?.toLowerCase() ?? "unknown",
    transactionId: payload.transaction_id ?? null,
  };
}

export async function hasVerifiedAadhaarDocument(sessionId: string) {
  const token = await getSandboxAccessToken();
  const response = await fetch(
    `${getSandboxBaseUrl()}/kyc/digilocker-sdk/sessions/${encodeURIComponent(sessionId)}/documents/aadhaar`,
    {
      method: "GET",
      headers: {
        Authorization: token,
        "x-api-key": getSandboxApiKey(),
        "x-api-version": "1.0.0",
      },
      cache: "no-store",
    },
  );

  const payload = (await response.json().catch(() => null)) as SandboxEnvelope<{
    files?: Array<{
      url?: string;
      metadata?: { issuer_id?: string; issuer?: string; description?: string };
    }>;
  }> | null;

  if (!response.ok || !Array.isArray(payload?.data?.files)) {
    console.error("DigiLocker Aadhaar document retrieval failed", {
      httpStatus: response.status,
      code: payload?.code,
    });
    return { verified: false, transactionId: payload?.transaction_id ?? null };
  }

  const issuerDocument = payload.data.files.some((file) =>
    file.metadata?.issuer_id === "in.gov.uidai" &&
    typeof file.url === "string" &&
    file.url.startsWith("https://"),
  );

  return {
    verified: issuerDocument,
    transactionId: payload.transaction_id ?? null,
  };
}
