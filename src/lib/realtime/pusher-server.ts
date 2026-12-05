import { createHash, createHmac } from "node:crypto";

/**
 * Triggers a Pusher Channels event via the signed REST API so it works
 * identically in Node.js and Cloudflare Workers without native socket deps.
 */
export async function triggerProjectInventoryUpdated(
  projectId: string,
  reason: string,
): Promise<void> {
  const appId = process.env.PUSHER_APP_ID;
  const key = process.env.PUSHER_KEY;
  const secret = process.env.PUSHER_SECRET;
  const cluster = process.env.PUSHER_CLUSTER;

  if (!appId || !key || !secret || !cluster) return;

  try {
    const body = JSON.stringify({
      name: "inventory-updated",
      channels: [`project-${projectId}`],
      data: JSON.stringify({
        projectId,
        reason,
        at: new Date().toISOString(),
      }),
    });

    const bodyMd5 = createHash("md5").update(body).digest("hex");
    const authTimestamp = Math.floor(Date.now() / 1000).toString();
    const path = `/apps/${appId}/events`;

    const queryPairs = [
      `auth_key=${encodeURIComponent(key)}`,
      `auth_timestamp=${authTimestamp}`,
      "auth_version=1.0",
      `body_md5=${bodyMd5}`,
    ].join("&");

    const stringToSign = `POST\n${path}\n${queryPairs}`;
    const authSignature = createHmac("sha256", secret)
      .update(stringToSign)
      .digest("hex");

    const url = `https://api-${cluster}.pusher.com${path}?${queryPairs}&auth_signature=${authSignature}`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });

    if (!response.ok) {
      console.warn(`Pusher trigger failed (${response.status}): ${await response.text()}`);
    }
  } catch (error) {
    console.warn("Pusher trigger error:", error);
  }
}
