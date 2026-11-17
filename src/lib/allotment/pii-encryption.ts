import { createCipheriv, randomBytes } from "node:crypto";

function encryptionKey() {
  const raw = process.env.BOOKING_PII_ENCRYPTION_KEY ?? "";
  if (!/^[a-f0-9]{64}$/i.test(raw)) throw new Error("BOOKING_PII_ENCRYPTION_KEY_NOT_CONFIGURED");
  return Buffer.from(raw, "hex");
}

export function encryptBookingPii(value: string | undefined) {
  const normalized = value?.trim();
  if (!normalized) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(normalized, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(":");
}
