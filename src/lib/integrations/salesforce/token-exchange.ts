import { salesforceConfig } from "./config";
export interface SalesforceTokenResponse {
  access_token: string;
  refresh_token: string;
  instance_url: string;
  id: string;
  token_type: string;
  issued_at: string;
  scope?: string;
}
export async function exchangeSalesforceCode(code: string, codeVerifier: string): Promise<SalesforceTokenResponse> {
  const tokenUrl = new URL("/services/oauth2/token", salesforceConfig.loginUrl);
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: salesforceConfig.clientId,
    client_secret: salesforceConfig.clientSecret,
    redirect_uri: salesforceConfig.callbackUrl,
    code_verifier: codeVerifier,
  });
  let response: Response;
  try {
    response = await fetch(tokenUrl.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error("Salesforce authorization exchange failed due to a network error or timeout.");
  }
  if (!response.ok) {
    // Never include provider body content; it may contain details not meant for logs or UI.
    throw new Error(`Salesforce token exchange failed (HTTP ${response.status}).`);
  }
  let tokens: SalesforceTokenResponse;
  try {
    tokens = (await response.json()) as SalesforceTokenResponse;
  } catch {
    throw new Error("Salesforce returned an unreadable token response.");
  }
  if (!tokens.access_token || !tokens.refresh_token || !tokens.instance_url || !tokens.id) {
    throw new Error("Salesforce returned an incomplete token response.");
  }
  return tokens;
}
