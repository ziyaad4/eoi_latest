import { prisma } from "@/src/lib/prisma";
import { decryptToken } from "./encryption";
import { salesforceConfig } from "./config";
import { refreshSalesforceAccessToken } from "./token-refresh";

type SalesforceConnection = {
  encryptedAccessToken: string;
  instanceUrl: string;
  status: "CONNECTED" | "DISCONNECTED" | "ERROR";
};
export class SalesforceApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "SalesforceApiError";
  }
}
async function getConnection(): Promise<SalesforceConnection> {
  const connection = await prisma.salesforceIntegration.findUnique({
    where: { connectionKey: "primary" },
    select: { encryptedAccessToken: true, instanceUrl: true, status: true },
  });
  if (!connection || connection.status !== "CONNECTED") {
    throw new Error("Salesforce connection is not active.");
  }
  return connection;
}
function validateApiPath(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new Error("Salesforce API path must be a relative path beginning with /.");
  }
  const url = new URL(path, "https://salesforce-api.invalid");
  if (url.origin !== "https://salesforce-api.invalid" || !url.pathname.startsWith("/services/data/")) {
    throw new Error("Only Salesforce REST API paths under /services/data/ are allowed.");
  }
  return url.pathname + url.search;
}
function validateInstanceUrl(instanceUrl: string): string {
  const url = new URL(instanceUrl);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".salesforce.com")) {
    throw new Error("Stored Salesforce instance URL is invalid.");
  }
  return url.origin;
}
async function executeRequest(baseUrl: string, path: string, accessToken: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(new URL(path, `${baseUrl}/`), { ...init, headers, cache: "no-store", signal: init.signal ?? AbortSignal.timeout(20_000) });
}
/** Server-side API helper. On 401 refreshes credentials and retries once. */
export async function salesforceApiRequest(path: string, init: RequestInit = {}): Promise<Response> {
  const safePath = validateApiPath(path);
  const connection = await getConnection();
  const instanceUrl = validateInstanceUrl(connection.instanceUrl);
  const firstResponse = await executeRequest(instanceUrl, safePath, decryptToken(connection.encryptedAccessToken), init);
  if (firstResponse.status !== 401) return firstResponse;
  const refreshed = await refreshSalesforceAccessToken();
  const refreshedInstanceUrl = validateInstanceUrl(refreshed.instanceUrl || instanceUrl);
  return executeRequest(refreshedInstanceUrl, safePath, refreshed.accessToken, init);
}
/** Parses successful JSON; non-2xx errors expose status only, never provider body data. */
export async function salesforceApiJson<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await salesforceApiRequest(path, init);
  if (!response.ok) {
    throw new SalesforceApiError(`Salesforce API request failed (HTTP ${response.status}).`, response.status);
  }
  return (await response.json()) as T;
}
export function salesforceApiPath(resourcePath: string): string {
  if (!resourcePath.startsWith("/") || resourcePath.startsWith("//")) {
    throw new Error("Salesforce resource path must begin with a single /.");
  }
  const version = salesforceConfig.apiVersion.replace(/^v/, "");
  return validateApiPath(`/services/data/v${version}${resourcePath}`);
}
