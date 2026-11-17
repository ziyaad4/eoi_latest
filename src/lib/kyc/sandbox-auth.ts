import "server-only";

const SANDBOX_BASE_URL =
  process.env.SANDBOX_ENV === "production"
    ? "https://api.sandbox.co.in"
    : "https://test-api.sandbox.co.in";

let cachedToken: { value: string; expiresAt: number } | null = null;

export async function getSandboxAccessToken(): Promise<string> {
  const apiKey = process.env.SANDBOX_API_KEY;
  const apiSecret = process.env.SANDBOX_API_SECRET;

  if (!apiKey || !apiSecret) {
    throw new Error("SANDBOX_CREDENTIALS_MISSING");
  }

  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value;
  }

  const response = await fetch(`${SANDBOX_BASE_URL}/authenticate`, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "x-api-secret": apiSecret,
      "x-api-version": "1.0.0",
      "Content-Type": "application/json",
    },
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => null)) as {
    code?: number;
    data?: { access_token?: string };
  } | null;

  if (!response.ok || !payload?.data?.access_token) {
    console.error("Sandbox authentication failed", {
      httpStatus: response.status,
      code: payload?.code,
    });
    throw new Error("SANDBOX_AUTH_FAILED");
  }

  cachedToken = {
    value: payload.data.access_token,
    expiresAt: Date.now() + 23 * 60 * 60 * 1000,
  };

  return cachedToken.value;
}

export function getSandboxApiKey(): string {
  const key = process.env.SANDBOX_API_KEY;
  if (!key) throw new Error("SANDBOX_CREDENTIALS_MISSING");
  return key;
}

export function getSandboxDigilockerLogoUrl(): string {
  const value = process.env.SANDBOX_DIGILOCKER_LOGO_URL?.trim();
  if (!value) throw new Error("SANDBOX_DIGILOCKER_LOGO_URL_MISSING");

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("SANDBOX_DIGILOCKER_LOGO_URL_INVALID");
  }

  if (parsed.protocol !== "https:" || !parsed.hostname) {
    throw new Error("SANDBOX_DIGILOCKER_LOGO_URL_INVALID");
  }

  return parsed.toString();
}

export function getSandboxBaseUrl(): string {
  return SANDBOX_BASE_URL;
}
