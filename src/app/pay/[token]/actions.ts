
"use server";

import {
  createHash,
  createHmac,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { PaymentStatus } from "../../../generated/prisma/client";
import { prisma } from "../../../lib/prisma";

const OTP_COOKIE = "eoi_customer_otp";
const SESSION_COOKIE = "eoi_customer_session";

const OTP_LIFETIME_MS = 5 * 60 * 1000;
const SESSION_LIFETIME_MS = 30 * 60 * 1000;
const MAX_ATTEMPTS = 5;

const unavailablePaymentStatuses = new Set<PaymentStatus>([
  PaymentStatus.PAID,
  PaymentStatus.FAILED,
  PaymentStatus.EXPIRED,
  PaymentStatus.REFUNDED,
]);

function getSecret() {
  const secret = process.env.CUSTOMER_OTP_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("CUSTOMER_OTP_SECRET must be configured.");
  }

  return secret;
}

function sign(value: string) {
  return createHmac("sha256", getSecret())
    .update(value)
    .digest("hex");
}

function signaturesMatch(actual: string, expected: string) {
  if (!/^[a-f0-9]{64}$/.test(actual)) {
    return false;
  }

  return timingSafeEqual(
    Buffer.from(actual, "hex"),
    Buffer.from(expected, "hex"),
  );
}

function encodeSignedPayload(payload: object) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");

  return `${encoded}.${sign(encoded)}`;
}

function decodeSignedPayload(value: string) {
  const separator = value.lastIndexOf(".");

  if (separator < 1) {
    return null;
  }

  const encoded = value.slice(0, separator);
  const signature = value.slice(separator + 1);

  if (!signaturesMatch(signature, sign(encoded))) {
    return null;
  }

  try {
    return JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function clearCustomerCookies(
  cookieStore: Awaited<ReturnType<typeof cookies>>,
  token: string,
) {
  const commonOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    maxAge: 0,
  };

  // OTP cookie is scoped to the individual payment link.
  cookieStore.set(OTP_COOKIE, "", {
    ...commonOptions,
    path: `/pay/${token}`,
  });

  // Session cookie must use "/" so it can reach /api/payments/*.
  cookieStore.set(SESSION_COOKIE, "", {
    ...commonOptions,
    path: "/",
  });
}

export async function requestCustomerOtp(
  token: string,
  formData: FormData,
) {
  if (!/^[a-f0-9]{64}$/.test(token)) {
    redirect("/pay");
  }

  const mobileValue = formData.get("mobileNumber");

  if (
    typeof mobileValue !== "string" ||
    !/^[0-9]{10,15}$/.test(mobileValue.trim())
  ) {
    redirect(`/pay/${token}?error=invalid-mobile`);
  }

  const mobileNumber = mobileValue.trim();

  const payment = await prisma.payment.findFirst({
    where: {
      paymentLink: { endsWith: `/pay/${token}` },
    },
    select: {
      id: true,
      status: true,
      instrumentType: true,
      eoi: {
        select: {
          customer: {
            select: {
              id: true,
              mobileNumber: true,
            },
          },
        },
      },
    },
  });

  if (
    !payment ||
    payment.eoi.customer.mobileNumber !== mobileNumber ||
    unavailablePaymentStatuses.has(payment.status) ||
    payment.instrumentType
  ) {
    redirect(`/pay/${token}?error=verification-failed`);
  }

  const otp = randomInt(100000, 1000000).toString();
  const expiresAt = Date.now() + OTP_LIFETIME_MS;

  const challenge = {
    paymentId: payment.id,
    customerId: payment.eoi.customer.id,
    token,
    otpHash: createHash("sha256").update(otp).digest("hex"),
    expiresAt,
    attempts: 0,
  };

  const cookieStore = await cookies();

  cookieStore.set(
    OTP_COOKIE,
    encodeSignedPayload(challenge),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: `/pay/${token}`,
      expires: new Date(expiresAt),
    },
  );

  // Remove any previous session using the same root path used when creating it.
  cookieStore.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  // Local development only. Production requires an SMS provider and rate limiting.
  if (process.env.NODE_ENV !== "production") {
    console.info(`[LOCAL CUSTOMER OTP] ${otp} (expires in 5 minutes)`);
  }

  redirect(`/pay/${token}?otp=sent`);
}

export async function verifyCustomerOtp(
  token: string,
  formData: FormData,
) {
  if (!/^[a-f0-9]{64}$/.test(token)) {
    redirect("/pay");
  }

  const otpValue = formData.get("otp");

  if (typeof otpValue !== "string" || !/^\d{6}$/.test(otpValue)) {
    redirect(`/pay/${token}?otp=sent&error=invalid-otp`);
  }

  const cookieStore = await cookies();
  const rawChallenge = cookieStore.get(OTP_COOKIE)?.value;
  const challenge = rawChallenge
    ? decodeSignedPayload(rawChallenge)
    : null;

  if (
    !challenge ||
    challenge.token !== token ||
    typeof challenge.paymentId !== "string" ||
    typeof challenge.customerId !== "string" ||
    typeof challenge.otpHash !== "string" ||
    typeof challenge.expiresAt !== "number" ||
    typeof challenge.attempts !== "number"
  ) {
    clearCustomerCookies(cookieStore, token);
    redirect(`/pay/${token}?error=otp-expired`);
  }

  if (Date.now() >= challenge.expiresAt) {
    clearCustomerCookies(cookieStore, token);
    redirect(`/pay/${token}?error=otp-expired`);
  }

  if (challenge.attempts >= MAX_ATTEMPTS) {
    clearCustomerCookies(cookieStore, token);
    redirect(`/pay/${token}?error=otp-locked`);
  }

  const submittedHash = createHash("sha256")
    .update(otpValue)
    .digest("hex");

  const otpMatches =
    /^[a-f0-9]{64}$/.test(challenge.otpHash) &&
    timingSafeEqual(
      Buffer.from(submittedHash, "hex"),
      Buffer.from(challenge.otpHash, "hex"),
    );

  if (!otpMatches) {
    const attempts = challenge.attempts + 1;

    if (attempts >= MAX_ATTEMPTS) {
      clearCustomerCookies(cookieStore, token);
      redirect(`/pay/${token}?error=otp-locked`);
    }

    cookieStore.set(
      OTP_COOKIE,
      encodeSignedPayload({ ...challenge, attempts }),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: `/pay/${token}`,
        expires: new Date(challenge.expiresAt),
      },
    );

    redirect(`/pay/${token}?otp=sent&error=invalid-otp`);
  }

  const payment = await prisma.payment.findFirst({
    where: {
      id: challenge.paymentId,
      paymentLink: { endsWith: `/pay/${token}` },
    },
    select: {
      id: true,
      status: true,
      instrumentType: true,
      eoi: {
        select: {
          customerId: true,
        },
      },
    },
  });

  if (
    !payment ||
    payment.eoi.customerId !== challenge.customerId ||
    unavailablePaymentStatuses.has(payment.status) ||
    payment.instrumentType
  ) {
    clearCustomerCookies(cookieStore, token);
    redirect(`/pay/${token}?error=payment-unavailable`);
  }

  const sessionExpiresAt = Date.now() + SESSION_LIFETIME_MS;

  // Root path allows this cookie to reach both payment pages and API routes.
  cookieStore.set(
    SESSION_COOKIE,
    encodeSignedPayload({
      paymentId: payment.id,
      customerId: challenge.customerId,
      token,
      expiresAt: sessionExpiresAt,
    }),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: new Date(sessionExpiresAt),
    },
  );

  cookieStore.set(OTP_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: `/pay/${token}`,
    maxAge: 0,
  });

  redirect(`/pay/${token}?verified=1`);
}
