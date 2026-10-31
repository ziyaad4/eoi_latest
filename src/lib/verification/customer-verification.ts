import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";

export type VerificationPurpose = "eoi" | "payment";

export type VerificationChallenge = {
  purpose: VerificationPurpose;
  token: string;
  resourceId: string;
  customerId: string;
  otpHash: string;
  expiresAt: number;
  attempts: number;
};

export type VerificationSession = {
  purpose: VerificationPurpose;
  token: string;
  resourceId: string;
  customerId: string;
  expiresAt: number;
};

export const OTP_LIFETIME_MS = 5 * 60 * 1000;
export const SESSION_LIFETIME_MS = 30 * 60 * 1000;
export const MAX_OTP_ATTEMPTS = 5;

function getSecret(): string {
  const value = process.env.CUSTOMER_OTP_SECRET;
  if (!value || value.length < 32) {
    throw new Error("CUSTOMER_OTP_SECRET must be configured (at least 32 characters).");
  }
  return value;
}

export function normalizeMobile(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Matches a user-entered national number to the stored international number.
 * A national 10-digit input is only matched to a 10-digit stored value or
 * an Indian +91/91-prefixed 12-digit value. Other country codes are not stripped.
 */
export function mobileMatches(stored: string, submitted: string): boolean {
  const storedDigits = normalizeMobile(stored);
  const submittedDigits = normalizeMobile(submitted);

  if (!storedDigits || !submittedDigits) return false;
  if (storedDigits === submittedDigits) return true;

  const storedIndianNational =
    storedDigits.length === 12 && storedDigits.startsWith("91")
      ? storedDigits.slice(2)
      : null;
  const submittedIndianNational =
    submittedDigits.length === 12 && submittedDigits.startsWith("91")
      ? submittedDigits.slice(2)
      : null;

  if (storedDigits.length === 10 && submittedIndianNational) {
    return storedDigits === submittedIndianNational;
  }
  if (submittedDigits.length === 10 && storedIndianNational) {
    return submittedDigits === storedIndianNational;
  }

  return false;
}

function signature(value: string): string {
  return createHmac("sha256", getSecret()).update(value).digest("hex");
}

export function encodeSignedPayload(payload: object): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return body + "." + signature(body);
}

export function decodeSignedPayload<T extends Record<string, unknown> = Record<string, unknown>>(
  raw: string | undefined,
): T | null {
  if (!raw) return null;
  const separator = raw.lastIndexOf(".");
  if (separator < 1) return null;

  const body = raw.slice(0, separator);
  const suppliedSignature = raw.slice(separator + 1);
  if (!/^[a-f0-9]{64}$/.test(suppliedSignature)) return null;

  const expectedSignature = signature(body);
  const actualBuffer = Buffer.from(suppliedSignature, "hex");
  const expectedBuffer = Buffer.from(expectedSignature, "hex");

  if (actualBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(actualBuffer, expectedBuffer)) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

export function createOtp(): string {
  return randomInt(100000, 1000000).toString();
}

export function hashOtp(otp: string): string {
  return createHash("sha256").update(otp).digest("hex");
}

export function otpMatches(otp: string, expectedHash: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(expectedHash)) return false;
  const actual = Buffer.from(hashOtp(otp), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function isVerificationChallenge(
  value: Record<string, unknown> | null,
  purpose: VerificationPurpose,
  token: string,
): value is VerificationChallenge {
  return !!value &&
    value.purpose === purpose &&
    value.token === token &&
    typeof value.resourceId === "string" &&
    typeof value.customerId === "string" &&
    typeof value.otpHash === "string" &&
    typeof value.expiresAt === "number" &&
    Number.isFinite(value.expiresAt) &&
    typeof value.attempts === "number" &&
    Number.isInteger(value.attempts);
}

export function isVerificationSession(
  value: Record<string, unknown> | null,
  purpose: VerificationPurpose,
  token: string,
  resourceId: string,
  customerId: string,
): value is VerificationSession {
  return !!value &&
    value.purpose === purpose &&
    value.token === token &&
    value.resourceId === resourceId &&
    value.customerId === customerId &&
    typeof value.expiresAt === "number" &&
    Number.isFinite(value.expiresAt) &&
    Date.now() < value.expiresAt;
}
