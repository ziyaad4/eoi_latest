import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import Razorpay from "razorpay";
import { prisma } from "@/src/lib/prisma";
import { enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { processSalesforceSyncBatch } from "@/src/lib/integrations/salesforce/sync-processor";
import { finalizeOfferAfterPayment } from "@/src/lib/allotment/offer-payments";

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: Request) {
  try {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) return jsonError("Online payments are not configured.", 503);

    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null || Array.isArray(body)) return jsonError("Invalid payment response.", 400);
    const data = body as Record<string, unknown>;
    const token = data.token;
    const paymentId = data.razorpay_payment_id;
    const orderId = data.razorpay_order_id;
    const signature = data.razorpay_signature;
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{32,100}$/.test(token) ||
        typeof paymentId !== "string" || !/^pay_[A-Za-z0-9]+$/.test(paymentId) ||
        typeof orderId !== "string" || !/^order_[A-Za-z0-9]+$/.test(orderId) ||
        typeof signature !== "string" || !/^[a-f0-9]{64}$/.test(signature)) {
      return jsonError("Invalid payment response.", 400);
    }

    const tokenHash = createHash("sha256").update(token).digest("hex");
    const now = new Date();
    const link = await prisma.customerLink.findUnique({
      where: { tokenHash },
      select: { id: true, offerId: true, costSheetId: true, purpose: true, expiresAt: true, revokedAt: true, useCount: true, maxUses: true },
    });
    if (!link || !["BOOKING", "BALANCE_PAYMENT"].includes(link.purpose) || link.revokedAt || link.expiresAt <= now || link.useCount >= link.maxUses) {
      return jsonError("This booking link is unavailable or expired.", 409);
    }

    const payment = await prisma.offerPayment.findFirst({
      where: {
        gatewayOrderId: orderId,
        offerId: link.offerId,
        costSheetId: link.costSheetId,
        paymentPurpose: link.purpose === "BOOKING" ? "BOOKING" : "BALANCE",
        method: "RAZORPAY",
      },
      select: {
        id: true, offerId: true, amountPaise: true, status: true, gatewayPaymentId: true,
        offer: { select: { offerNumber: true, customer: { select: { fullName: true, email: true } }, project: { select: { name: true } } } },
      },
    });
    if (!payment) return jsonError("Payment does not match this booking link.", 403);

    const expectedSignature = createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
    const expected = Buffer.from(expectedSignature, "hex");
    const received = Buffer.from(signature, "hex");
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
      return jsonError("Payment signature verification failed.", 400);
    }

    const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const remote = await razorpay.payments.fetch(paymentId);
    if (remote.order_id !== orderId || remote.currency !== "INR" ||
        remote.amount !== Number(payment.amountPaise) || remote.status !== "captured") {
      return jsonError("Payment is not yet captured. Please refresh and check again.", 409);
    }
    if (payment.gatewayPaymentId && payment.gatewayPaymentId !== paymentId) {
      return jsonError("A different payment is already recorded.", 409);
    }

    const alreadyRealised = payment.status === "REALISED";
    if (!alreadyRealised) {
      if (!["CREATED", "PENDING"].includes(payment.status)) return jsonError("This payment is no longer payable.", 409);
      const updated = await prisma.offerPayment.updateMany({
        where: {
          id: payment.id,
          gatewayOrderId: orderId,
          gatewayPaymentId: null,
          status: { in: ["CREATED", "PENDING"] },
        },
        data: {
          status: "REALISED",
          gatewayPaymentId: paymentId,
          gatewayEventId: `checkout:${paymentId}`,
          realisedAt: now,
        },
      });
      if (updated.count !== 1) {
        const latest = await prisma.offerPayment.findUnique({ where: { id: payment.id }, select: { status: true, gatewayPaymentId: true } });
        if (latest?.status !== "REALISED" || latest.gatewayPaymentId !== paymentId) {
          return jsonError("Payment state changed. Please contact support before retrying.", 409);
        }
      }
    }

    await prisma.$transaction(async (tx) => {
      await enqueueSalesforceSync(tx, "PRE_PAYMENT", payment.id);
    });
    const completion = await finalizeOfferAfterPayment(payment.offerId);
    void processSalesforceSyncBatch(15).catch(() => {});
    await prisma.customerLink.update({
      where: { id: link.id },
      data: link.purpose === "BOOKING"
        ? { expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60_000) }
        : { useCount: 1, lastUsedAt: now, expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60_000) },
    });

    if (!alreadyRealised && payment.offer.customer.email) {
      try {
        const { sendOfferPaymentReceiptEmail } = await import("@/src/lib/offer-payment-receipt-email");
        await sendOfferPaymentReceiptEmail({
          to: payment.offer.customer.email,
          customerName: payment.offer.customer.fullName,
          projectName: payment.offer.project.name,
          offerNumber: payment.offer.offerNumber,
          amountPaid: new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(payment.amountPaise) / 100),
          paymentReference: paymentId,
          paidAt: now,
        });
      } catch (emailError) {
        console.error("Offer payment verified, but receipt email could not be sent:", emailError);
      }
    }

    return NextResponse.json({
      success: true,
      purpose: link.purpose,
      closedWon: completion.closedWon,
      holdActive: completion.holdActive,
      allotmentDate: completion.allotmentDate?.toISOString() ?? null,
    });
  } catch (error) {
    console.error("Allotment payment verification error:", error);
    return jsonError("Could not verify the booking payment.", 500);
  }
}
