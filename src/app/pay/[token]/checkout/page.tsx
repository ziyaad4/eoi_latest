
import { connection } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { PaymentStatus } from "../../../../generated/prisma/client";
import { prisma } from "../../../../lib/prisma";

import CheckoutClient from "./CheckoutClient";

export const instant = false;

const SESSION_COOKIE = "eoi_customer_session";

const unavailablePaymentStatuses = new Set<PaymentStatus>([
  PaymentStatus.PAID,
  PaymentStatus.FAILED,
  PaymentStatus.EXPIRED,
  PaymentStatus.REFUNDED,
]);

type SignedPayload = Record<string, unknown>;

function decodeSession(value: string): SignedPayload | null {
  const separator = value.lastIndexOf(".");

  if (separator < 1) {
    return null;
  }

  const encoded = value.slice(0, separator);
  const signature = value.slice(separator + 1);
  const secret = process.env.CUSTOMER_OTP_SECRET;

  if (
    !secret ||
    secret.length < 32 ||
    !/^[a-f0-9]{64}$/.test(signature)
  ) {
    return null;
  }

  const expected = createHmac("sha256", secret)
    .update(encoded)
    .digest("hex");

  if (
    !timingSafeEqual(
      Buffer.from(signature, "hex"),
      Buffer.from(expected, "hex"),
    )
  ) {
    return null;
  }

  try {
    const payload: unknown = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    );

    if (
      typeof payload !== "object" ||
      payload === null ||
      Array.isArray(payload)
    ) {
      return null;
    }

    return payload as SignedPayload;
  } catch {
    return null;
  }
}

function formatAmount(amount: unknown) {
  const value = Number(amount);

  if (!Number.isFinite(value)) {
    return "Amount unavailable";
  }

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

export default async function CheckoutRoute({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  // Force request-time rendering before accessing time-sensitive data.
  await connection();

  const { token } = await params;
  const query = await searchParams;

  if (!/^[a-f0-9]{64}$/.test(token)) {
    redirect("/pay");
  }

  const cookieStore = await cookies();
  const rawSession = cookieStore.get(SESSION_COOKIE)?.value;
  const session = rawSession ? decodeSession(rawSession) : null;

  if (
    !session ||
    session.token !== token ||
    typeof session.paymentId !== "string" ||
    typeof session.customerId !== "string" ||
    typeof session.expiresAt !== "number" ||
    Date.now() >= session.expiresAt
  ) {
    redirect(`/pay/${token}?error=otp-expired`);
  }

  const payment = await prisma.payment.findFirst({
    where: {
      id: session.paymentId,
      paymentLink: {
        endsWith: `/pay/${token}`,
      },
    },
    select: {
      id: true,
      amountDue: true,
      status: true,
      instrumentType: true,
      eoi: {
        select: {
          eoiNumber: true,
          customerId: true,
          project: {
            select: {
              name: true,
            },
          },
        },
      },
    },
  });

  if (
    !payment ||
    payment.eoi.customerId !== session.customerId ||
    payment.instrumentType ||
    unavailablePaymentStatuses.has(payment.status)
  ) {
    redirect(`/pay/${token}?error=payment-unavailable`);
  }

  return (
    <CheckoutClient
      token={token}
      amountDue={formatAmount(payment.amountDue)}
      eoiNumber={payment.eoi.eoiNumber}
      projectName={payment.eoi.project.name}
      error={query.error}
    />
  );
}
