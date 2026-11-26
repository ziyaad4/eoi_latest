import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import Razorpay from "razorpay";
import { prisma } from "@/src/lib/prisma";

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function rupeesToPaise(value: { toString(): string }) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.toString());
  if (!match) throw new Error("INVALID_EOI_PREPAYMENT");
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
}

export async function POST(request: Request) {
  try {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) return jsonError("Online payments are not configured.", 503);

    const origin = request.headers.get("origin");
    const baseUrl = process.env.APP_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL;
    if (origin && baseUrl && new URL(origin).origin !== new URL(baseUrl).origin) return jsonError("Request origin is not allowed.", 403);

    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null || Array.isArray(body)) return jsonError("Invalid request.", 400);
    const token = (body as Record<string, unknown>).token;
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{32,100}$/.test(token)) return jsonError("Invalid payment link.", 400);

    const tokenHash = createHash("sha256").update(token).digest("hex");
    const now = new Date();
    const link = await prisma.customerLink.findUnique({
      where: { tokenHash },
      select: {
        id: true, offerId: true, costSheetId: true, purpose: true, expiresAt: true, revokedAt: true, useCount: true, maxUses: true,
        offer: {
          select: {
            id: true, offerNumber: true, workflowStage: true, inventoryUnitId: true,
            customer: { select: { id: true } },
            bookingApplicants: { select: { id: true } },
            eoi: { select: { payment: { select: { status: true, amountPaid: true } } } },
            consentRecords: { where: { policyType: "E_SIGN" }, select: { signatureStatus: true } },
          },
        },
        costSheet: { select: { id: true, status: true, dueNowPaise: true, totalAmountPaise: true } },
      },
    });
    if (!link || !["BOOKING", "BALANCE_PAYMENT"].includes(link.purpose) || link.revokedAt ||
        link.expiresAt <= now || link.useCount >= link.maxUses || !link.costSheet ||
        link.costSheet.status !== "APPROVED") return jsonError("This payment link is unavailable or expired.", 409);

    const paymentPurpose = link.purpose === "BOOKING" ? "BOOKING" : "BALANCE";
    if (paymentPurpose === "BOOKING") {
      if (!link.offer.inventoryUnitId || link.offer.bookingApplicants.length === 0) {
        return jsonError("Complete the unit selection and applicant details before payment.", 409);
      }
      const consentCount = await prisma.consentRecord.count({
        where: { offerId: link.offerId, customerLinkId: link.id, costSheetId: link.costSheet.id, policyType: { in: ["COST_SHEET", "TERMS_AND_CONDITIONS"] } },
      });
      if (consentCount < 2) return jsonError("Accept the cost sheet and booking terms before payment.", 409);

      const hold = await prisma.inventoryHold.findFirst({
        where: {
          offerId: link.offerId,
          inventoryUnitId: link.offer.inventoryUnitId,
          status: "ACTIVE",
          holdType: { in: ["DISCUSSION", "SALES_MANAGER"] },
          expiresAt: { gt: now },
        },
        select: { id: true },
      });
      if (!hold) return jsonError("The unit hold has expired. Please contact your Sales Manager.", 409);
    } else {
      if (link.offer.workflowStage !== "CLOSED_WON" ||
          link.offer.bookingApplicants.length === 0 ||
          link.offer.consentRecords.length < link.offer.bookingApplicants.length ||
          link.offer.consentRecords.some((record) => record.signatureStatus !== "SIGNED")) {
        return jsonError("The booking must be confirmed and signed before a balance payment link can be used.", 409);
      }
    }

    let amountPaise = link.costSheet.dueNowPaise;
    if (paymentPurpose === "BALANCE") {
      const [payments] = await Promise.all([
        prisma.offerPayment.aggregate({
          where: { offerId: link.offerId, status: "REALISED" },
          _sum: { amountPaise: true },
        }),
      ]);
      const eoiPrepayment = link.offer.eoi?.payment?.status === "PAID"
        ? rupeesToPaise(link.offer.eoi.payment.amountPaid)
        : 0n;
      const paid = (payments._sum.amountPaise ?? 0n) + eoiPrepayment;
      amountPaise = link.costSheet.totalAmountPaise > paid ? link.costSheet.totalAmountPaise - paid : 0n;
    }
    if (amountPaise <= 0n) return jsonError("No payment is currently due.", 409);
    if (amountPaise > BigInt(Number.MAX_SAFE_INTEGER)) return jsonError("Payment amount is invalid.", 400);

    const idempotencyKey = `${paymentPurpose}:${link.id}`;
    let payment = await prisma.offerPayment.findUnique({ where: { idempotencyKey } });
    if (payment && payment.amountPaise !== amountPaise) return jsonError("The amount due has changed. Request a new payment link.", 409);
    if (payment?.status === "REALISED") return NextResponse.json({ alreadyPaid: true });
    if (payment && ["FAILED", "BOUNCED", "CANCELLED"].includes(payment.status)) {
      return jsonError("This payment attempt cannot be reused. Contact your Sales Manager for a new link.", 409);
    }

    if (!payment) {
      try {
        payment = await prisma.offerPayment.create({
          data: {
            offerId: link.offerId,
            costSheetId: link.costSheet.id,
            paymentPurpose,
            amountPaise,
            method: "RAZORPAY",
            status: "CREATED",
            idempotencyKey,
            enteredById: null,
          },
        });
      } catch (error) {
        if (!(typeof error === "object" && error !== null && "code" in error && error.code === "P2002")) throw error;
        payment = await prisma.offerPayment.findUnique({ where: { idempotencyKey } });
        if (!payment) throw error;
      }
    }
    if (!payment) return jsonError("Could not prepare payment. Please try again.", 409);

    let orderId = payment.gatewayOrderId;
    if (!orderId) {
      try {
        const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
        const order = await razorpay.orders.create({
          amount: Number(amountPaise),
          currency: "INR",
          receipt: payment.id.slice(0, 40),
          notes: { offerPaymentId: payment.id, offerNumber: link.offer.offerNumber, purpose: paymentPurpose },
        });
        await prisma.offerPayment.updateMany({
          where: { id: payment.id, gatewayOrderId: null, status: "CREATED" },
          data: { gatewayOrderId: order.id, status: "PENDING" },
        });
        const latest = await prisma.offerPayment.findUnique({ where: { id: payment.id }, select: { gatewayOrderId: true } });
        if (!latest?.gatewayOrderId) return jsonError("Could not prepare checkout. Please try again.", 409);
        orderId = latest.gatewayOrderId;
      } catch (razorpayError) {
        const isAmountLimit =
          typeof razorpayError === "object" &&
          razorpayError !== null &&
          "statusCode" in razorpayError &&
          (razorpayError as { statusCode?: number }).statusCode === 400 &&
          "error" in razorpayError &&
          typeof (razorpayError as { error?: { description?: string } }).error?.description === "string" &&
          (razorpayError as { error: { description: string } }).error.description.toLowerCase().includes("exceeds maximum amount");

        if (isAmountLimit && process.env.NODE_ENV !== "production") {
          const mockOrderId = `order_sandbox_${payment.id.slice(0, 18)}`;
          await prisma.offerPayment.updateMany({
            where: { id: payment.id, gatewayOrderId: null, status: "CREATED" },
            data: { gatewayOrderId: mockOrderId, status: "PENDING" },
          });
          const latest = await prisma.offerPayment.findUnique({ where: { id: payment.id }, select: { gatewayOrderId: true } });
          orderId = latest?.gatewayOrderId ?? mockOrderId;
          return NextResponse.json({
            keyId,
            orderId,
            amount: Number(amountPaise),
            currency: "INR",
            name: "Arvind SmartSpaces",
            description: `${paymentPurpose === "BOOKING" ? "Booking" : "Balance"} payment — ${link.offer.offerNumber}`,
            sandboxMockOrder: true,
          });
        }
        throw razorpayError;
      }
    }

    return NextResponse.json({
      keyId, orderId, amount: Number(amountPaise), currency: "INR",
      name: "Arvind SmartSpaces",
      description: `${paymentPurpose === "BOOKING" ? "Booking" : "Balance"} payment — ${link.offer.offerNumber}`,
    });
  } catch (error) {
    console.error("Allotment Razorpay create-order error:", error);
    return jsonError("Could not start the payment.", 500);
  }
}
