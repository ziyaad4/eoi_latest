import { NextResponse } from "next/server";
import Razorpay from "razorpay";

import { PaymentStatus } from "../../../../generated/prisma/client";
import { prisma } from "../../../../lib/prisma";
import { getVerificationSession, isVerificationSession } from "../../../../lib/verification";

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

    const session = await getVerificationSession("payment");
    if (!session) {
      return NextResponse.json({ error: "Your payment session expired." }, { status: 401 });
    }

    const payment = await prisma.payment.findFirst({
      where: {
        id: session.resourceId,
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
      !isVerificationSession(session, "payment", session.token, payment.id, payment.eoi.customerId) ||
      payment.eoi.customerId !== session.customerId ||
      payment.instrumentType ||
      (payment.status !== PaymentStatus.LINK_CREATED && payment.status !== PaymentStatus.PENDING)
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
