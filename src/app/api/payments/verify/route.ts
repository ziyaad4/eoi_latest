
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import Razorpay from "razorpay";

import { PaymentStatus } from "../../../../generated/prisma/client";
import { prisma } from "../../../../lib/prisma";

const SESSION_COOKIE = "eoi_customer_session";

function decodeSession(value: string): Record<string, unknown> | null {
  const separator = value.lastIndexOf(".");
  if (separator < 1) return null;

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

  const actualBuffer = Buffer.from(signature, "hex");
  const expectedBuffer = Buffer.from(expected, "hex");

  if (
    actualBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(actualBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const payload: unknown = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    );

    if (
      typeof payload === "object" &&
      payload !== null &&
      !Array.isArray(payload)
    ) {
      return payload as Record<string, unknown>;
    }

    return null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  try {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      return NextResponse.json(
        { error: "Razorpay is not configured." },
        { status: 500 },
      );
    }

    const body: unknown = await request.json();

    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Invalid request." },
        { status: 400 },
      );
    }

    const data = body as Record<string, unknown>;
    const paymentId = data.razorpay_payment_id;
    const orderId = data.razorpay_order_id;
    const signature = data.razorpay_signature;

    if (
      typeof paymentId !== "string" ||
      typeof orderId !== "string" ||
      typeof signature !== "string" ||
      !/^pay_[A-Za-z0-9]+$/.test(paymentId) ||
      !/^order_[A-Za-z0-9]+$/.test(orderId) ||
      !/^[a-f0-9]{64}$/.test(signature)
    ) {
      return NextResponse.json(
        { error: "Invalid payment response." },
        { status: 400 },
      );
    }

    const cookieStore = await cookies();
    const rawSession = cookieStore.get(SESSION_COOKIE)?.value;
    const session = rawSession ? decodeSession(rawSession) : null;

    if (
      !session ||
      typeof session.token !== "string" ||
      typeof session.paymentId !== "string" ||
      typeof session.customerId !== "string" ||
      session.customerId.length === 0 ||
      typeof session.expiresAt !== "number" ||
      !Number.isFinite(session.expiresAt) ||
      Date.now() >= session.expiresAt
    ) {
      return NextResponse.json(
        { error: "Your payment session expired." },
        { status: 401 },
      );
    }

    // Capture the validated session values as typed strings.
    const customerId = session.customerId;
    const sessionPaymentId = session.paymentId;
    const sessionToken = session.token;

    const payment = await prisma.payment.findFirst({
      where: {
        id: sessionPaymentId,
        gatewayOrderId: orderId,
        paymentLink: { endsWith: `/pay/${sessionToken}` },
      },
      select: {
        id: true,
        amountDue: true,
        amountPaid: true,
        status: true,
        instrumentType: true,
        gatewayPaymentId: true,
        eoi: {
          select: {
            customerId: true,
          },
        },
      },
    });

    if (
      !payment ||
      payment.eoi.customerId !== customerId ||
      payment.instrumentType
    ) {
      return NextResponse.json(
        { error: "Payment does not match this session." },
        { status: 403 },
      );
    }

    // Verify the Razorpay checkout signature.
    const expectedSignature = createHmac("sha256", keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    const expectedBuffer = Buffer.from(expectedSignature, "hex");
    const receivedBuffer = Buffer.from(signature, "hex");

    if (
      expectedBuffer.length !== receivedBuffer.length ||
      !timingSafeEqual(expectedBuffer, receivedBuffer)
    ) {
      return NextResponse.json(
        { error: "Payment signature verification failed." },
        { status: 400 },
      );
    }

    // Confirm the actual payment state with Razorpay.
    const razorpay = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });

    const remotePayment = await razorpay.payments.fetch(paymentId);

    if (
      remotePayment.order_id !== orderId ||
      remotePayment.currency !== "INR" ||
      remotePayment.amount !==
        Math.round(Number(payment.amountDue) * 100) ||
      remotePayment.status !== "captured"
    ) {
      return NextResponse.json(
        {
          error:
            "Payment is not yet captured. Please refresh and check again.",
        },
        { status: 409 },
      );
    }

    if (
      payment.gatewayPaymentId &&
      payment.gatewayPaymentId !== paymentId
    ) {
      return NextResponse.json(
        { error: "A different payment is already recorded." },
        { status: 409 },
      );
    }

    // Make retries for the same successful payment safe.
    if (payment.status === PaymentStatus.PAID) {
      if (payment.gatewayPaymentId === paymentId) {
        return NextResponse.json({
          success: true,
          alreadyPaid: true,
        });
      }

      return NextResponse.json(
        { error: "Payment already recorded." },
        { status: 409 },
      );
    }

    if (
      payment.status !== PaymentStatus.LINK_CREATED &&
      payment.status !== PaymentStatus.PENDING
    ) {
      return NextResponse.json(
        { error: "Payment is no longer payable." },
        { status: 409 },
      );
    }

    const updated = await prisma.payment.updateMany({
      where: {
        id: payment.id,
        gatewayOrderId: orderId,
        gatewayPaymentId: null,
        status: {
          in: [PaymentStatus.LINK_CREATED, PaymentStatus.PENDING],
        },
        instrumentType: null,
        eoi: {
          customerId,
        },
      },
      data: {
        status: PaymentStatus.PAID,
        amountPaid: payment.amountDue,
        gatewayPaymentId: paymentId,
        paidAt: new Date(),
      },
    });

    if (updated.count !== 1) {
      const latest = await prisma.payment.findUnique({
        where: { id: payment.id },
        select: {
          status: true,
          gatewayPaymentId: true,
        },
      });

      if (
        latest?.status === PaymentStatus.PAID &&
        latest.gatewayPaymentId === paymentId
      ) {
        return NextResponse.json({
          success: true,
          alreadyPaid: true,
        });
      }

      return NextResponse.json(
        {
          error:
            "Payment state changed. Please check your payment status.",
        },
        { status: 409 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Razorpay verify-payment error:", error);

    return NextResponse.json(
      { error: "Could not verify payment." },
      { status: 500 },
    );
  }
}
``