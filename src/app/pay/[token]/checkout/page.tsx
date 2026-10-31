import { connection } from "next/server";
import { redirect } from "next/navigation";

import { PaymentStatus } from "../../../../generated/prisma/client";
import { prisma } from "../../../../lib/prisma";
import {
  getVerificationSession,
  isVerificationSession,
} from "../../../../lib/verification";
import CheckoutClient from "./CheckoutClient";

export const instant = false;

const unavailablePaymentStatuses = new Set<PaymentStatus>([
  PaymentStatus.PAID,
  PaymentStatus.FAILED,
  PaymentStatus.EXPIRED,
  PaymentStatus.REFUNDED,
]);

function formatAmount(amount: unknown) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return "Amount unavailable";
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
  await connection();

  const { token } = await params;
  const query = await searchParams;
  if (!/^[a-f0-9]{64}$/.test(token)) redirect("/pay");

  const session = await getVerificationSession("payment");
  if (
    !session ||
    session.token !== token
  ) {
    redirect(`/pay/${token}?error=otp-expired`);
  }

  const payment = await prisma.payment.findFirst({
    where: {
      id: session.resourceId,
      paymentLink: { endsWith: `/pay/${token}` },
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
          project: { select: { name: true } },
        },
      },
    },
  });

  if (
    !payment ||
    !isVerificationSession(session, "payment", token, payment.id, payment.eoi.customerId) ||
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
