"use server";

import { redirect } from "next/navigation";
import { PaymentStatus } from "../../../generated/prisma/client";
import { prisma } from "../../../lib/prisma";
import {
  MAX_OTP_ATTEMPTS,
  OTP_LIFETIME_MS,
  SESSION_LIFETIME_MS,
  clearVerification,
  clearVerificationChallenge,
  clearVerificationSession,
  createOtp,
  getVerificationChallenge,
  hashOtp,
  isVerificationChallenge,
  mobileMatches,
  otpMatches,
  setVerificationChallenge,
  setVerificationSession,
} from "../../../lib/verification";

const unavailablePaymentStatuses = new Set<PaymentStatus>([
  PaymentStatus.PAID,
  PaymentStatus.FAILED,
  PaymentStatus.EXPIRED,
  PaymentStatus.REFUNDED,
]);

export async function requestCustomerOtp(token: string, formData: FormData) {
  if (!/^[a-f0-9]{64}$/.test(token)) redirect("/pay");

  const mobileValue = formData.get("mobileNumber");
  if (typeof mobileValue !== "string" || !/^[0-9]{10,15}$/.test(mobileValue.trim())) {
    redirect(`/pay/${token}?error=invalid-mobile`);
  }

  const payment = await prisma.payment.findFirst({
    where: { paymentLink: { endsWith: `/pay/${token}` } },
    select: {
      id: true,
      status: true,
      instrumentType: true,
      eoi: {
        select: {
          customer: {
            select: { id: true, mobileNumber: true },
          },
        },
      },
    },
  });

  if (
    !payment ||
    !mobileMatches(payment.eoi.customer.mobileNumber, mobileValue.trim()) ||
    unavailablePaymentStatuses.has(payment.status) ||
    payment.instrumentType
  ) {
    redirect(`/pay/${token}?error=verification-failed`);
  }

  const otp = createOtp();
  const expiresAt = Date.now() + OTP_LIFETIME_MS;

  await setVerificationChallenge({
    purpose: "payment",
    token,
    resourceId: payment.id,
    customerId: payment.eoi.customer.id,
    otpHash: hashOtp(otp),
    expiresAt,
    attempts: 0,
  });
  await clearVerificationSession("payment");

  // Local development only. Configure an SMS provider before production.
  if (process.env.NODE_ENV !== "production") {
    console.info(`[LOCAL CUSTOMER OTP] ${otp} (expires in 5 minutes)`);
  } else if (!process.env.CUSTOMER_OTP_PROVIDER_CONFIGURED) {
    await clearVerificationChallenge("payment", token);
    redirect(`/pay/${token}?error=otp-provider-unavailable`);
  }

  redirect(`/pay/${token}?otp=sent`);
}

export async function verifyCustomerOtp(token: string, formData: FormData) {
  if (!/^[a-f0-9]{64}$/.test(token)) redirect("/pay");

  const otpValue = formData.get("otp");
  if (typeof otpValue !== "string" || !/^\d{6}$/.test(otpValue)) {
    redirect(`/pay/${token}?otp=sent&error=invalid-otp`);
  }

  const challenge = await getVerificationChallenge("payment", token);
  if (
    !isVerificationChallenge(challenge, "payment", token) ||
    Date.now() >= challenge.expiresAt ||
    challenge.attempts >= MAX_OTP_ATTEMPTS
  ) {
    await clearVerification("payment", token);
    redirect(`/pay/${token}?error=otp-expired`);
  }

  if (!otpMatches(otpValue, challenge.otpHash)) {
    const attempts = challenge.attempts + 1;
    if (attempts >= MAX_OTP_ATTEMPTS) {
      await clearVerification("payment", token);
      redirect(`/pay/${token}?error=otp-locked`);
    }
    await setVerificationChallenge({ ...challenge, attempts });
    redirect(`/pay/${token}?otp=sent&error=invalid-otp`);
  }

  const payment = await prisma.payment.findFirst({
    where: {
      id: challenge.resourceId,
      paymentLink: { endsWith: `/pay/${token}` },
    },
    select: {
      id: true,
      status: true,
      instrumentType: true,
      eoi: { select: { customerId: true } },
    },
  });

  if (
    !payment ||
    payment.eoi.customerId !== challenge.customerId ||
    unavailablePaymentStatuses.has(payment.status) ||
    payment.instrumentType
  ) {
    await clearVerification("payment", token);
    redirect(`/pay/${token}?error=payment-unavailable`);
  }

  await setVerificationSession({
    purpose: "payment",
    token,
    resourceId: payment.id,
    customerId: challenge.customerId,
    expiresAt: Date.now() + SESSION_LIFETIME_MS,
  });
  await clearVerificationChallenge("payment", token);

  redirect(`/pay/${token}?verified=1`);
}
