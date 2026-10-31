"use server";

import { redirect } from "next/navigation";

import { PaymentStatus } from "../../../generated/prisma/client";
import { prisma } from "../../../lib/prisma";
import { getVerificationSession, isVerificationSession } from "../../../lib/verification";

export async function simulateDemoPayment(token: string, formData: FormData) {
  if (!/^[a-f0-9]{64}$/.test(token)) redirect("/pay");
  if (process.env.NODE_ENV !== "development") {
    redirect(`/pay/${token}?error=demo-disabled`);
  }

  const outcome = formData.get("outcome");
  const method = formData.get("method");

  if (outcome !== "SUCCESS" && outcome !== "FAILED" && outcome !== "PENDING") {
    redirect(`/pay/${token}/checkout?error=invalid-outcome`);
  }
  if (method !== "UPI" && method !== "Card" && method !== "Net Banking") {
    redirect(`/pay/${token}/checkout?error=invalid-method`);
  }

  const session = await getVerificationSession("payment");
  if (!session || session.token !== token) {
    redirect(`/pay/${token}?error=otp-expired`);
  }

  const payment = await prisma.payment.findFirst({
    where: {
      id: session.resourceId,
      paymentLink: { endsWith: `/pay/${token}` },
    },
    select: {
      id: true,
      status: true,
      amountDue: true,
      instrumentType: true,
      eoi: { select: { customerId: true } },
    },
  });

  if (
    !payment ||
    !isVerificationSession(session, "payment", token, payment.id, payment.eoi.customerId) ||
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

  const update = await prisma.payment.updateMany({
    where: {
      id: payment.id,
      status: { in: [PaymentStatus.LINK_CREATED, PaymentStatus.PENDING] },
      instrumentType: null,
      paymentLink: { endsWith: `/pay/${token}` },
      eoi: { customerId: session.customerId },
    },
    data: {
      status: statusByOutcome[outcome],
      ...(outcome === "SUCCESS" ? { amountPaid: payment.amountDue } : {}),
    },
  });

  if (update.count !== 1) redirect(`/pay/${token}?error=payment-unavailable`);
  redirect(`/pay/${token}/result?outcome=${outcome}&method=${encodeURIComponent(method)}`);
}
