
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import Razorpay from "razorpay";

import { PaymentStatus } from "../../../../generated/prisma/client";
import { prisma } from "../../../../lib/prisma";



const SESSION_COOKIE = "eoi_customer_session";

function decodeSession(value: string) {
  const separator = value.lastIndexOf(".");
  if (separator < 1) return null;

  const encoded = value.slice(0, separator);
  const signature = value.slice(separator + 1);
  const secret = process.env.CUSTOMER_OTP_SECRET;

  if (!secret || secret.length < 32 || !/^[a-f0-9]{64}$/.test(signature)) {
    return null;
  }

  const expected = createHmac("sha256", secret).update(encoded).digest("hex");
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
    return typeof payload === "object" && payload !== null && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function POST() {
  try {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      return NextResponse.json(
        { error: "Razorpay credentials are not configured." },
        { status: 500 },
      );
    }

    const cookieStore = await cookies();
    const rawSession = cookieStore.get(SESSION_COOKIE)?.value;
    const session = rawSession ? decodeSession(rawSession) : null;

    const now = Date.now();

if (!session) {
  console.error("[create-order] Session cookie missing or signature invalid");
  return NextResponse.json(
    { error: "Session cookie missing or signature invalid." },
    { status: 401 },
  );
}

if (
  typeof session.token !== "string" ||
  typeof session.paymentId !== "string" ||
  typeof session.customerId !== "string" ||
  typeof session.expiresAt !== "number"
) {
  console.error("[create-order] Session payload has invalid fields");
  return NextResponse.json(
    { error: "Session payload invalid." },
    { status: 401 },
  );
}

if (now >= session.expiresAt) {
  console.error("[create-order] Session expired", {
    now,
    expiresAt: session.expiresAt,
  });
  return NextResponse.json(
    { error: "Your payment session expired." },
    { status: 401 },
  );
}

    const payment = await prisma.payment.findFirst({
      where: {
        id: session.paymentId,
        paymentLink: { endsWith: `/pay/${session.token}` },
      },
      select: {
        id: true,
        amountDue: true,
        status: true,
        instrumentType: true,
        gatewayOrderId: true,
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
      payment.eoi.customerId !== session.customerId ||
      payment.instrumentType ||
      !(
        payment.status === PaymentStatus.LINK_CREATED ||
        payment.status === PaymentStatus.PENDING
        )
    ) {
      return NextResponse.json({ error: "This payment is unavailable." }, { status: 409 });
    }

    const amountPaise = Math.round(Number(payment.amountDue) * 100);

    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
      return NextResponse.json({ error: "Invalid payment amount." }, { status: 400 });
    }

    const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    let orderId = payment.gatewayOrderId;

    if (!orderId) {
      const order = await razorpay.orders.create({
        amount: amountPaise,
        currency: "INR",
        receipt: payment.id.slice(0, 40),
        notes: {
          paymentId: payment.id,
          eoiNumber: payment.eoi.eoiNumber,
        },
      });

      orderId = order.id;

      // Only attach the new order if another request has not already done so.
      await prisma.payment.updateMany({
        where: {
          id: payment.id,
          gatewayOrderId: null,
          status: { in: [PaymentStatus.LINK_CREATED, PaymentStatus.PENDING] },
          instrumentType: null,
        },
        data: { gatewayOrderId: orderId },
      });

      const latest = await prisma.payment.findUnique({
        where: { id: payment.id },
        select: { gatewayOrderId: true },
      });

      if (!latest?.gatewayOrderId) {
        return NextResponse.json({ error: "Unable to prepare payment." }, { status: 409 });
      }

      orderId = latest.gatewayOrderId;
    }

    return NextResponse.json({
      keyId,
      orderId,
      amount: amountPaise,
      currency: "INR",
      name: "EOI Portal",
      description: `EOI ${payment.eoi.eoiNumber} — ${payment.eoi.project.name}`,
    });
  } catch (error) {
    console.error("Razorpay create-order error:", error);
    return NextResponse.json({ error: "Could not start checkout." }, { status: 500 });
  }
}
