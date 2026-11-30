"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { getActiveEoiPrice } from "../../../lib/eoi-pricing";
import { validateEoiOptionalFields } from "../../../lib/eoi-form-validation";
import { EOIStatus, PaymentStatus } from "../../../generated/prisma/client";
import { prisma } from "../../../lib/prisma";
import { enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { processSalesforceSyncBatch } from "@/src/lib/integrations/salesforce/sync-processor";
import {
  MAX_OTP_ATTEMPTS,
  OTP_LIFETIME_MS,
  SESSION_LIFETIME_MS,
  clearVerification,
  clearVerificationChallenge,
  clearVerificationSession,
  createOtp,
  getVerificationChallenge,
  getVerificationSession,
  hashOtp,
  isVerificationChallenge,
  isVerificationSession,
  mobileMatches,
  otpMatches,
  setVerificationChallenge,
  setVerificationSession,
} from "../../../lib/verification";

const TERMS_VERSION = "EOI-TERMS-DRAFT-1";
function paiseToRupeesDecimal(paise: bigint): string {
  const rupees = paise / 100n;
  const remainingPaise = (paise % 100n).toString().padStart(2, "0");

  return `${rupees}.${remainingPaise}`;
}

async function getEoi(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  return prisma.eOI.findUnique({
    where: { customerFormToken: token },
    select: {
      id: true, eoiNumber: true, status: true, amount: true, submittedAt: true,
      enquiryId: true, createdById: true, customerId: true,
      customer: { select: { fullName: true, mobileNumber: true, email: true, mobileVerified: true } },
      project: { select: { name: true, code: true, eoiAmount: true, status: true, units: { where: { status: "AVAILABLE" }, select: { type: true, areaSqFt: true }, distinct: ["type"] } } },
      payment: { select: { status: true, paymentLink: true, instrumentType: true } },
    },
  });
}

export async function requestEoiOtp(token: string, formData: FormData) {
  const mobile = formData.get("mobileNumber");
  if (!/^[a-f0-9]{64}$/.test(token)) redirect("/eoi");
  if (typeof mobile !== "string" || !/^[0-9]{10,15}$/.test(mobile.trim())) {
    redirect(`/eoi/${token}?error=invalid-mobile`);
  }

  const eoi = await getEoi(token);
  if (!eoi || eoi.project.status !== "ACTIVE" || eoi.status === EOIStatus.CANCELLED ||
      !mobileMatches(eoi.customer.mobileNumber, mobile.trim()) || eoi.payment?.instrumentType ||
      eoi.payment?.status === PaymentStatus.PAID) {
    redirect(`/eoi/${token}?error=verification-failed`);
  }

  if (process.env.NODE_ENV === "production" && !process.env.CUSTOMER_OTP_PROVIDER_CONFIGURED) {
    redirect(`/eoi/${token}?error=otp-provider-unavailable`);
  }

  const otp = createOtp();
  const expiresAt = Date.now() + OTP_LIFETIME_MS;
  await setVerificationChallenge({
    purpose: "eoi",
    token,
    resourceId: eoi.id,
    customerId: eoi.customerId,
    otpHash: hashOtp(otp),
    expiresAt,
    attempts: 0,
  });
  await clearVerificationSession("eoi");

  if (process.env.NODE_ENV !== "production") {
    console.info(`[LOCAL EOI OTP] ${otp} (expires in 5 minutes)`);
  }
  redirect(`/eoi/${token}?otp=sent`);
}

export async function verifyEoiOtp(token: string, formData: FormData) {
  const submitted = formData.get("otp");
  if (!/^[a-f0-9]{64}$/.test(token)) redirect("/eoi");
  if (typeof submitted !== "string" || !/^\d{6}$/.test(submitted)) {
    redirect(`/eoi/${token}?otp=sent&error=invalid-otp`);
  }

  const challengeValue = await getVerificationChallenge("eoi", token);
  if (!isVerificationChallenge(challengeValue, "eoi", token) ||
      Date.now() >= challengeValue.expiresAt ||
      challengeValue.attempts >= MAX_OTP_ATTEMPTS) {
    await clearVerification("eoi", token);
    redirect(`/eoi/${token}?error=otp-expired`);
  }

  if (!otpMatches(submitted, challengeValue.otpHash)) {
    const attempts = challengeValue.attempts + 1;
    if (attempts >= MAX_OTP_ATTEMPTS) {
      await clearVerification("eoi", token);
      redirect(`/eoi/${token}?error=otp-locked`);
    }
    await setVerificationChallenge({ ...challengeValue, attempts });
    redirect(`/eoi/${token}?otp=sent&error=invalid-otp`);
  }

  const eoi = await getEoi(token);
  if (!eoi || eoi.id !== challengeValue.resourceId ||
      eoi.customerId !== challengeValue.customerId ||
      eoi.customer.mobileNumber.length < 10 ||
      eoi.project.status !== "ACTIVE" ||
      eoi.status === EOIStatus.CANCELLED ||
      eoi.payment?.instrumentType ||
      eoi.payment?.status === PaymentStatus.PAID) {
    await clearVerification("eoi", token);
    redirect(`/eoi/${token}?error=link-unavailable`);
  }

  await prisma.customer.update({
    where: { id: eoi.customerId },
    data: { mobileVerified: true },
  });

  await setVerificationSession({
    purpose: "eoi",
    token,
    resourceId: eoi.id,
    customerId: eoi.customerId,
    expiresAt: Date.now() + SESSION_LIFETIME_MS,
  });
  await clearVerificationChallenge("eoi", token);
  redirect(`/eoi/${token}?verified=1`);
}

export async function submitCustomerEoi(token: string, formData: FormData) {
  if (!/^[a-f0-9]{64}$/.test(token)) redirect("/eoi");
 const consent = formData.get("consent");

const fields = validateEoiOptionalFields(
  formData.get("alternateEmail"),
  formData.get("alternateMobile"),
  formData.get("unitTypeId"),
);

if (!fields || consent !== "yes") {
  redirect(`/eoi/${token}?verified=1&error=invalid-form`);
}

const { alternateEmail, alternateMobile, unitTypeId } = fields;

  const eoi = await getEoi(token);
  if (!eoi || eoi.project.status !== "ACTIVE" || eoi.status === EOIStatus.CANCELLED) {
    redirect(`/eoi/${token}?error=link-unavailable`);
  }

  const session = await getVerificationSession("eoi");
  if (!isVerificationSession(session, "eoi", token, eoi.id, eoi.customerId)) {
    redirect(`/eoi/${token}?error=session-expired`);
  }
  if (eoi.customer.mobileVerified !== true) {
    redirect(`/eoi/${token}?error=mobile-not-verified`);
  }

  const paymentToken = randomBytes(32).toString("hex");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const paymentUrl = new URL(`/pay/${paymentToken}`, appUrl).toString();

  let redirectUrl = paymentUrl;
  try {
    await prisma.$transaction(async (tx) => {
  await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM EOI WHERE id = ${eoi.id} FOR UPDATE
  `;

  const current = await tx.eOI.findUnique({
    where: { id: eoi.id },
    select: {
      status: true,
      projectId: true,
      termsAcceptedAt: true,
      payment: {
        select: {
          status: true,
          instrumentType: true,
          gatewayOrderId: true,
          gatewayPaymentId: true,
        },
      },
    },
  });

  if (!current || current.status === EOIStatus.CANCELLED) {
    throw new Error("EOI_UNAVAILABLE");
  }

  if (
    current.payment?.instrumentType ||
    current.payment?.status === PaymentStatus.PAID ||
    current.payment?.status === PaymentStatus.PENDING ||
    current.payment?.gatewayOrderId ||
    current.payment?.gatewayPaymentId
  ) {
    throw new Error("PAYMENT_ALREADY_RECORDED");
  }

  const pricing = await getActiveEoiPrice(
    tx,
    current.projectId,
    unitTypeId,
  );

  if (!pricing) {
    throw new Error("INVALID_UNIT_TYPE");
  }

  const amount = paiseToRupeesDecimal(pricing.amountPaise);

  await tx.eOI.update({
    where: { id: eoi.id },
    data: {
      alternateEmail: alternateEmail || null,
      alternateMobile: alternateMobile || null,

      preferredUnitType: pricing.unitTypeName,
      unitTypeId: pricing.unitTypeId,
      eoiAmountId: pricing.eoiAmountId,
      amountChargedPaise: pricing.amountPaise,
      pricingVersion: pricing.pricingVersion,

      // Keep the legacy amount synchronized for existing payment flows.
      amount,

      termsAcceptedAt: new Date(),
      termsVersion: TERMS_VERSION,
      submittedAt: new Date(),
      status: EOIStatus.PAYMENT_PENDING,
    },
  });

  // Ensure a backing Offer exists against this EOI/Enquiry (BRD Step 3.4 / Step 5.5)
  const existingOffer = await tx.offer.findFirst({
    where: {
      eoiId: eoi.id,
      status: { notIn: ["EXPIRED", "REJECTED", "WITHDRAWN"] },
    },
    select: { id: true },
  });
  if (!existingOffer) {
    const latestOffer = await tx.offer.findFirst({
      where: { eoiId: eoi.id },
      orderBy: { revision: "desc" },
      select: { revision: true },
    });
    const createdOffer = await tx.offer.create({
      data: {
        offerNumber: `OFR-${Date.now()}-${randomBytes(2).toString("hex").toUpperCase()}`,
        eoiId: eoi.id,
        enquiryId: eoi.enquiryId,
        customerId: eoi.customerId,
        projectId: current.projectId,
        revision: (latestOffer?.revision ?? 0) + 1,
        status: "DRAFT",
        baseAmount: amount,
        discountAmount: "0.00",
        finalAmount: amount,
        createdById: eoi.createdById,
        workflowStage: "ENTRY",
      },
      select: { id: true },
    });
    await enqueueSalesforceSync(tx, "OFFER", createdOffer.id);
  }

  const savedPayment = await tx.payment.upsert({
    where: { eoiId: eoi.id },
    create: {
      eoiId: eoi.id,
      amountDue: amount,
      amountPaid: 0,
      status: PaymentStatus.LINK_CREATED,
      paymentLink: paymentUrl,
    },
    update: {
      amountDue: amount,
      amountPaid: 0,
      status: PaymentStatus.LINK_CREATED,
      paymentLink: paymentUrl,
      gatewayOrderId: null,
      gatewayPaymentId: null,
      paidAt: null,
    },
  });

  await enqueueSalesforceSync(tx, "EOI", eoi.id);
  await enqueueSalesforceSync(tx, "PRE_PAYMENT", savedPayment.id);
});
    void processSalesforceSyncBatch(10).catch(() => {});
  } catch (error) {
    if (error instanceof Error && error.message === "EOI_UNAVAILABLE") redirect(`/eoi/${token}?error=link-unavailable`);
    if (error instanceof Error && error.message === "PAYMENT_ALREADY_RECORDED") redirect(`/eoi/${token}?error=payment-exists`);
    if (error instanceof Error && error.message === "INVALID_AMOUNT") redirect(`/eoi/${token}?error=invalid-amount`);
    if (error instanceof Error && error.message === "INVALID_UNIT_TYPE") {
      redirect(`/eoi/${token}?verified=1&error=invalid-form`);}
    throw error;

    
  }

  await clearVerificationSession("eoi");
  redirect(redirectUrl);
}
