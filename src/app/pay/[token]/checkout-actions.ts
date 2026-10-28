
"use server";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { PaymentStatus } from "../../../generated/prisma/client";
import { prisma } from "../../../lib/prisma";

const SESSION_COOKIE = "eoi_customer_session";

function getSecret() {
  const secret = process.env.CUSTOMER_OTP_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("CUSTOMER_OTP_SECRET must be configured.");
  }

  return secret;
}

function decodeSession(value: string) {
  const separator = value.lastIndexOf(".");

  if (separator < 1) return null;

  const encoded = value.slice(0, separator);
  const signature = value.slice(separator + 1);

  if (!/^[a-f0-9]{64}$/.test(signature)) return null;

  const expected = createHmac("sha256", getSecret())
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

    return payload as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function simulateDemoPayment(
  token: string,
  formData: FormData,
) {
  if (!/^[a-f0-9]{64}$/.test(token)) {
    redirect("/pay");
  }

  // Keep this feature restricted to local development.
  if (process.env.NODE_ENV !== "development") {
    redirect(`/pay/${token}?error=demo-disabled`);
  }

  const outcome = formData.get("outcome");
  const method = formData.get("method");

  if (
    outcome !== "SUCCESS" &&
    outcome !== "FAILED" &&
    outcome !== "PENDING"
  ) {
    redirect(`/pay/${token}/checkout?error=invalid-outcome`);
  }

  if (
    method !== "UPI" &&
    method !== "Card" &&
    method !== "Net Banking"
  ) {
    redirect(`/pay/${token}/checkout?error=invalid-method`);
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
      paymentLink: { endsWith: `/pay/${token}` },
    },
    select: {
      id: true,
      status: true,
      amountDue:true,
      instrumentType: true,
      eoi: {
        select: { customerId: true },
      },
    },
  });

  if (
    !payment ||
    payment.eoi.customerId !== session.customerId ||
    payment.instrumentType ||
    payment.status === PaymentStatus.PAID ||
    payment.status === PaymentStatus.FAILED ||
    payment.status === PaymentStatus.EXPIRED ||
    payment.status === PaymentStatus.REFUNDED
  ) {
    redirect(`/pay/${token}?error=payment-unavailable`);
  }

  const statusByOutcome = {
    SUCCESS: PaymentStatus.PAID,
    FAILED: PaymentStatus.FAILED,
    PENDING: PaymentStatus.PENDING,
  } as const;

  // Update only if the payment is still eligible for a demo outcome.
  const update = await prisma.payment.updateMany({
    where: {
      id: payment.id,
      status: {
        in: [PaymentStatus.LINK_CREATED, PaymentStatus.PENDING],
      },
      instrumentType: null,
      paymentLink: { endsWith: `/pay/${token}` },
      eoi: { customerId: session.customerId },
    },
    data: {
  status: statusByOutcome[outcome],
  ...(outcome === "SUCCESS"
    ? { amountPaid: payment.amountDue}
    : {}),
},
  });

  if (update.count !== 1) {
    redirect(`/pay/${token}?error=payment-unavailable`);
  }

  redirect(
    `/pay/${token}/result?outcome=${outcome}&method=${encodeURIComponent(method)}`,
  );
}
