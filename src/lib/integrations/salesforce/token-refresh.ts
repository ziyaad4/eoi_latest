import { randomUUID } from "node:crypto";
import { prisma } from "@/src/lib/prisma";
import { decryptToken, encryptToken } from "./encryption";
import { salesforceConfig } from "./config";
import { classifyRefreshHttpFailure, refreshFailureMessage } from "./refresh-failure";

type SalesforceRefreshResponse = {
  access_token?: string;
  refresh_token?: string;
  instance_url?: string;
};
type RefreshResult = { accessToken: string; instanceUrl: string; refreshedAt: Date };

const refreshInFlight = new Map<string, Promise<RefreshResult>>();
const LOCK_LEASE_MS = 60_000;
const LOCK_WAIT_MS = 30_000;
const LOCK_POLL_MS = 500;
const TOKEN_REQUEST_TIMEOUT_MS = 20_000;

async function readConnection() {
  return prisma.salesforceIntegration.findUnique({
    where: { connectionKey: "primary" },
    select: {
      id: true,
      status: true,
      instanceUrl: true,
      encryptedRefreshToken: true,
      encryptedAccessToken: true,
      lastRefreshedAt: true,
    },
  });
}

export async function refreshSalesforceAccessToken(): Promise<RefreshResult> {
  const initial = await readConnection();
  if (!initial || initial.status !== "CONNECTED") {
    throw new Error("Salesforce is not connected.");
  }

  const existing = refreshInFlight.get(initial.id);
  if (existing) return existing;

  const task = performRefreshWithLease(initial.id, initial.lastRefreshedAt);
  refreshInFlight.set(initial.id, task);
  try {
    return await task;
  } finally {
    if (refreshInFlight.get(initial.id) === task) {
      refreshInFlight.delete(initial.id);
    }
  }
}

async function performRefreshWithLease(
  connectionId: string,
  baselineRefreshAt: Date | null
): Promise<RefreshResult> {
  const owner = randomUUID();
  const waitUntil = Date.now() + LOCK_WAIT_MS;
  let acquired = false;

  while (Date.now() < waitUntil) {
    const now = new Date();
    const claimed = await prisma.salesforceIntegration.updateMany({
      where: {
        id: connectionId,
        status: "CONNECTED",
        OR: [
          { refreshLockOwner: null },
          { refreshLockExpiresAt: { lte: now } },
        ],
      },
      data: {
        refreshLockOwner: owner,
        refreshLockExpiresAt: new Date(now.getTime() + LOCK_LEASE_MS),
      },
    });

    if (claimed.count === 1) {
      acquired = true;
      break;
    }

    // Reuse another instance's persisted result rather than refreshing again.
    const latest = await readConnection();
    if (!latest || latest.status !== "CONNECTED") {
      throw new Error("Salesforce connection is no longer active.");
    }
    if (
      latest.lastRefreshedAt &&
      (!baselineRefreshAt || latest.lastRefreshedAt > baselineRefreshAt)
    ) {
      return {
        accessToken: decryptToken(latest.encryptedAccessToken),
        instanceUrl: latest.instanceUrl,
        refreshedAt: latest.lastRefreshedAt,
      };
    }
    await new Promise((resolve) => setTimeout(resolve, LOCK_POLL_MS));
  }

  if (!acquired) {
    throw new Error("Salesforce token refresh is already in progress. Please retry shortly.");
  }

  try {
    // Re-read after lock acquisition to ensure we use the latest rotated token.
    const connection = await readConnection();
    if (!connection || connection.status !== "CONNECTED") {
      throw new Error("Salesforce is not connected.");
    }

    const tokenUrl = new URL("/services/oauth2/token", salesforceConfig.loginUrl);
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      client_id: salesforceConfig.clientId,
      client_secret: salesforceConfig.clientSecret,
      refresh_token: decryptToken(connection.encryptedRefreshToken),
    });

    let response: Response;
    try {
      response = await fetch(tokenUrl.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        cache: "no-store",
        signal: AbortSignal.timeout(TOKEN_REQUEST_TIMEOUT_MS),
      });
    } catch {
      await prisma.salesforceIntegration.update({
        where: { id: connectionId, status: "CONNECTED", refreshLockOwner: owner },
        data: {
          lastError: "Salesforce token refresh request could not reach the server.",
        },
      });
      throw new Error("Salesforce token refresh request failed due to a network error or timeout.");
    }

    if (!response.ok) {
      const disposition = classifyRefreshHttpFailure(response.status);
      const safeError = refreshFailureMessage(response.status);
      await prisma.salesforceIntegration.update({
        where: { id: connectionId, status: "CONNECTED", refreshLockOwner: owner },
        data: {
          ...(disposition === "reauthorize" ? { status: "ERROR" } : {}),
          lastError: safeError,
        },
      });
      throw new Error(safeError);
    }

    let tokens: SalesforceRefreshResponse;
    try {
      tokens = (await response.json()) as SalesforceRefreshResponse;
    } catch {
      const safeError = "Salesforce token refresh returned an unreadable response. Retry later.";
      await prisma.salesforceIntegration.update({
        where: { id: connectionId, status: "CONNECTED", refreshLockOwner: owner },
        data: { lastError: safeError },
      });
      throw new Error(safeError);
    }
    if (!tokens.access_token) {
      const safeError = "Salesforce token refresh returned no access token.";
      await prisma.salesforceIntegration.update({
        where: { id: connectionId, status: "CONNECTED", refreshLockOwner: owner },
        data: { status: "ERROR", lastError: safeError },
      });
      throw new Error(safeError);
    }

    let instanceUrl = tokens.instance_url ?? connection.instanceUrl;
    try {
      const parsed = new URL(instanceUrl);
      if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".salesforce.com")) {
        throw new Error("Invalid Salesforce host");
      }
      instanceUrl = parsed.origin;
    } catch {
      const safeError = "Salesforce returned an invalid instance URL during token refresh.";
      await prisma.salesforceIntegration.update({
        where: { id: connectionId, status: "CONNECTED", refreshLockOwner: owner },
        data: { status: "ERROR", lastError: safeError },
      });
      throw new Error(safeError);
    }

    const refreshedAt = new Date();
    // Persist only while this refresh still owns the lease and the connection is active.
    // Disconnect/reconnect clears the owner, preventing an older in-flight refresh from reviving it.
    const savedCount = await prisma.salesforceIntegration.updateMany({
      where: { id: connectionId, status: "CONNECTED", refreshLockOwner: owner },
      data: {
        encryptedAccessToken: encryptToken(tokens.access_token),
        ...(tokens.refresh_token
          ? { encryptedRefreshToken: encryptToken(tokens.refresh_token) }
          : {}),
        instanceUrl,
        status: "CONNECTED",
        lastRefreshedAt: refreshedAt,
        lastError: null,
      },
    });
    if (savedCount.count !== 1) {
      throw new Error("Salesforce connection changed during token refresh. Please retry.");
    }
    const saved = await prisma.salesforceIntegration.findUnique({
      where: { id: connectionId, status: "CONNECTED", refreshLockOwner: owner },
      select: { instanceUrl: true },
    });
    if (!saved) throw new Error("Salesforce connection could not be reloaded after refresh.");

    return { accessToken: tokens.access_token, instanceUrl: saved.instanceUrl, refreshedAt };
  } finally {
    // Release only our lease; expiration recovers if a process crashes.
    await prisma.salesforceIntegration.updateMany({
      where: { id: connectionId, refreshLockOwner: owner },
      data: { refreshLockOwner: null, refreshLockExpiresAt: null },
    });
  }
}
