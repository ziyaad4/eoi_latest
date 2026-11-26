import { salesforceConfig } from "./config";

export function createSalesforceAuthorizationUrl(
  state: string,
  codeChallenge: string
): string {
  const url = new URL("/services/oauth2/authorize", salesforceConfig.loginUrl);

  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", salesforceConfig.clientId);
  url.searchParams.set("redirect_uri", salesforceConfig.callbackUrl);
  url.searchParams.set("scope", "api refresh_token");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");

  return url.toString();
}