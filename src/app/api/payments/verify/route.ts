import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import Razorpay from "razorpay";

import { EOIStatus, PaymentStatus } from "../../../../generated/prisma/client";
import { prisma } from "../../../../lib/prisma";
import { enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { processSalesforceSyncBatch } from "@/src/lib/integrations/salesforce/sync-processor";
import { getVerificationSession, isVerificationSession } from "../../../../lib/verification";
import { sendPaymentReceiptEmail } from "../../../../lib/payment-receipt-email";

export async function POST(request: Request) {
  try {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      return NextResponse.json({ error: "Razorpay is not configured." }, { status: 500 });
    }

    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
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
      return NextResponse.json({ error: "Invalid payment response." }, { status: 400 });
    }

    const session = await getVerificationSession("payment");
    if (!session) {
      return NextResponse.json({ error: "Your payment session expired." }, { status: 401 });
    }

    const payment = await prisma.payment.findFirst({
      where: {
        id: session.resourceId,
        gatewayOrderId: orderId,
        paymentLink: { endsWith: `/pay/${session.token}` },
      },
      select: {
        id: true,
        eoiId: true,
        amountDue: true,
        amountPaid: true,
        status: true,
        instrumentType: true,
        gatewayPaymentId: true,
        eoi: {
          select: {
            customerId: true,
            eoiNumber: true,
            customer: { select: { fullName: true, email: true } },
            project: { select: { name: true } },
          },
        },
      },
    });

    if (
      !payment ||
      !isVerificationSession(session, "payment", session.token, payment.id, payment.eoi.customerId) ||
      payment.eoi.customerId !== session.customerId ||
      payment.instrumentType
    ) {
      return NextResponse.json({ error: "Payment does not match this session." }, { status: 403 });
    }

    const expectedSignature = createHmac("sha256", keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");
    const expectedBuffer = Buffer.from(expectedSignature, "hex");
    const receivedBuffer = Buffer.from(signature, "hex");

    if (
      expectedBuffer.length !== receivedBuffer.length ||
      !timingSafeEqual(expectedBuffer, receivedBuffer)
    ) {
      return NextResponse.json({ error: "Payment signature verification failed." }, { status: 400 });
    }

    const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const remotePayment = await razorpay.payments.fetch(paymentId);

    if (
      remotePayment.order_id !== orderId ||
      remotePayment.currency !== "INR" ||
      remotePayment.amount !== Math.round(Number(payment.amountDue) * 100) ||
      remotePayment.status !== "captured"
    ) {
      return NextResponse.json(
        { error: "Payment is not yet captured. Please refresh and check again." },
        { status: 409 },
      );
    }

    if (payment.gatewayPaymentId && payment.gatewayPaymentId !== paymentId) {
      return NextResponse.json({ error: "A different payment is already recorded." }, { status: 409 });
    }

    if (payment.status === PaymentStatus.PAID) {
      if (payment.gatewayPaymentId === paymentId) {
        return NextResponse.json({ success: true, alreadyPaid: true });
      }
      return NextResponse.json({ error: "Payment already recorded." }, { status: 409 });
    }

    if (payment.status !== PaymentStatus.LINK_CREATED && payment.status !== PaymentStatus.PENDING) {
      return NextResponse.json({ error: "Payment is no longer payable." }, { status: 409 });
    }

    const now = new Date();
    const updatedCount = await prisma.$transaction(async (tx) => {
      const updated = await tx.payment.updateMany({
        where: {
          id: payment.id,
          gatewayOrderId: orderId,
          gatewayPaymentId: null,
          status: { in: [PaymentStatus.LINK_CREATED, PaymentStatus.PENDING] },
          instrumentType: null,
          eoi: { customerId: session.customerId },
        },
        data: {
          status: PaymentStatus.PAID,
          amountPaid: payment.amountDue,
          gatewayPaymentId: paymentId,
          paidAt: now,
        },
      });

      if (updated.count !== 1) {
        return 0;
      }

      await tx.eOI.updateMany({
        where: {
          id: payment.eoiId,
          status: { in: [EOIStatus.DRAFT, EOIStatus.SUBMITTED, EOIStatus.PAYMENT_PENDING] },
        },
        data: { status: EOIStatus.KYC_PENDING },
      });

      await tx.kycCase.upsert({
        where: { eoiId: payment.eoiId },
        create: {
          eoiId: payment.eoiId,
          status: "PENDING",
          startedAt: now,
          verifications: {
            create: [
              { type: "PAN", provider: "SANDBOX" },
              { type: "AADHAAR", provider: "SANDBOX_DIGILOCKER" },
            ],
          },
        },
        update: {},
      });

      await enqueueSalesforceSync(tx, "EOI", payment.eoiId);
      await enqueueSalesforceSync(tx, "PRE_PAYMENT", payment.id);
      return 1;
    });

    if (updatedCount !== 1) {
      const latest = await prisma.payment.findUnique({
        where: { id: payment.id },
        select: { status: true, gatewayPaymentId: true },
      });

      if (latest?.status === PaymentStatus.PAID && latest.gatewayPaymentId === paymentId) {
        return NextResponse.json({ success: true, alreadyPaid: true });
      }
      return NextResponse.json({ error: "Payment state changed. Please check your payment status." }, { status: 409 });
    }

    void processSalesforceSyncBatch(10).catch(() => {});

    if (payment.eoi.customer.email) {
      try {
        await sendPaymentReceiptEmail({
          to: payment.eoi.customer.email,
          customerName: payment.eoi.customer.fullName,
          projectName: payment.eoi.project.name,
          eoiNumber: payment.eoi.eoiNumber,
          receiptNumber: `RCPT-${payment.id.slice(-8).toUpperCase()}`,
          amountPaid: new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(payment.amountDue)),
          paymentMethod: "Razorpay",
          paymentReference: paymentId,
          paidAt: new Date(),
        });
      } catch (emailError) {
        // A mail failure must never reverse or misreport a verified gateway payment.
        console.error("Payment verified, but receipt email could not be sent:", emailError);
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Razorpay verify-payment error:", error);
    return NextResponse.json({ error: "Could not verify payment." }, { status: 500 });
  }
}
