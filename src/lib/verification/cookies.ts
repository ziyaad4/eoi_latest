import { cookies } from "next/headers";
import {
  decodeSignedPayload,
  encodeSignedPayload,
  type VerificationChallenge,
  type VerificationPurpose,
  type VerificationSession,
} from "./customer-verification";

const COOKIE_NAMES: Record<VerificationPurpose, { challenge: string; session: string }> = {
  eoi: { challenge: "eoi_form_otp", session: "eoi_form_session" },
  payment: { challenge: "eoi_customer_otp", session: "eoi_customer_session" },
};

function cookieOptions(path: string, expiresAt: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path,
    expires: new Date(expiresAt),
  };
}

export async function setVerificationChallenge(challenge: VerificationChallenge) {
  const store = await cookies();
  const names = COOKIE_NAMES[challenge.purpose];
  store.set(
    names.challenge,
    encodeSignedPayload(challenge),
    cookieOptions(
      `/${challenge.purpose === "eoi" ? "eoi" : "pay"}/${challenge.token}`,
      challenge.expiresAt,
    ),
  );
}

export async function getVerificationChallenge(
  purpose: VerificationPurpose,
  token: string,
): Promise<VerificationChallenge | null> {
  const store = await cookies();
  const raw = store.get(COOKIE_NAMES[purpose].challenge)?.value;
  const challenge = decodeSignedPayload(raw);
  if (
    !challenge ||
    challenge.purpose !== purpose ||
    challenge.token !== token ||
    typeof challenge.resourceId !== "string" ||
    typeof challenge.customerId !== "string" ||
    typeof challenge.otpHash !== "string" ||
    typeof challenge.expiresAt !== "number" ||
    typeof challenge.attempts !== "number"
  ) return null;
  return challenge as unknown as VerificationChallenge;
}

export async function clearVerificationChallenge(purpose: VerificationPurpose, token: string) {
  const store = await cookies();
  const name = COOKIE_NAMES[purpose].challenge;
  const path = `/${purpose === "eoi" ? "eoi" : "pay"}/${token}`;
  store.set(name, "", { ...cookieOptions(path, 0), maxAge: 0 });
}

export async function setVerificationSession(session: VerificationSession) {
  const store = await cookies();
  const name = COOKIE_NAMES[session.purpose].session;
  store.set(name, encodeSignedPayload(session), cookieOptions("/", session.expiresAt));
}

export async function getVerificationSession(
  purpose: VerificationPurpose,
): Promise<VerificationSession | null> {
  const store = await cookies();
  const raw = store.get(COOKIE_NAMES[purpose].session)?.value;
  const session = decodeSignedPayload(raw);
  if (
    !session ||
    session.purpose !== purpose ||
    typeof session.token !== "string" ||
    typeof session.resourceId !== "string" ||
    typeof session.customerId !== "string" ||
    typeof session.expiresAt !== "number" ||
    !Number.isFinite(session.expiresAt) ||
    Date.now() >= session.expiresAt
  ) return null;
  return session as unknown as VerificationSession;
}

export async function clearVerificationSession(purpose: VerificationPurpose) {
  const store = await cookies();
  store.set(COOKIE_NAMES[purpose].session, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function clearVerification(purpose: VerificationPurpose, token: string) {
  await clearVerificationChallenge(purpose, token);
  await clearVerificationSession(purpose);
}

export function makeVerificationSession(
  purpose: VerificationPurpose,
  token: string,
  resourceId: string,
  customerId: string,
  expiresAt: number,
): VerificationSession {
  return { purpose, token, resourceId, customerId, expiresAt };
}
