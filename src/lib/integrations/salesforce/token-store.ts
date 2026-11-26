
import { prisma } from "@/src/lib/prisma";
import { encryptToken } from "./encryption";
import type { SalesforceTokenResponse } from "./token-exchange";

interface SaveSalesforceConnectionInput {
  tokens: SalesforceTokenResponse;
  connectedById: string;
}

export async function saveSalesforceConnection({
  tokens,
  connectedById,
}: SaveSalesforceConnectionInput) {
  const organizationId = extractOrganizationId(tokens.id);

  const encryptedAccessToken = encryptToken(tokens.access_token);
  const encryptedRefreshToken = encryptToken(tokens.refresh_token);

  const connection = await prisma.salesforceIntegration.upsert({
    where: {
      connectionKey: "primary",
    },
    create: {
      connectionKey: "primary",
      organizationId,
      instanceUrl: tokens.instance_url,
      encryptedAccessToken,
      encryptedRefreshToken,
      scopes: tokens.scope ?? "",
      status: "CONNECTED",
      connectedById,
      lastConnectedAt: new Date(),
      lastRefreshedAt: null,
      refreshLockOwner: null,
      refreshLockExpiresAt: null,
      lastError: null,
    },
    update: {
      organizationId,
      instanceUrl: tokens.instance_url,
      encryptedAccessToken,
      encryptedRefreshToken,
      scopes: tokens.scope ?? "",
      status: "CONNECTED",
      connectedById,
      lastConnectedAt: new Date(),
      lastRefreshedAt: null,
      refreshLockOwner: null,
      refreshLockExpiresAt: null,
      lastError: null,
    },
    select: {
      id: true,
      organizationId: true,
      instanceUrl: true,
      status: true,
      connectedById: true,
      lastConnectedAt: true,
    },
  });

  return connection;
}

function extractOrganizationId(identityUrl: string): string {
  const url = new URL(identityUrl);

  const trustedHosts = [
    "login.salesforce.com",
    "test.salesforce.com",
  ];

  if (!trustedHosts.includes(url.hostname)) {
    throw new Error("Untrusted Salesforce identity URL");
  }

  const segments = url.pathname.split("/").filter(Boolean);

  if (
    segments.length !== 3 ||
    segments[0] !== "id" ||
    !/^[a-zA-Z0-9]{15,18}$/.test(segments[1]) ||
    !/^[a-zA-Z0-9]{15,18}$/.test(segments[2])
  ) {
    throw new Error("Invalid Salesforce identity URL format");
  }

  return segments[1];
}
