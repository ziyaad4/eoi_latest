import { NextResponse } from "next/server";

import { PaymentStatus } from "../../../../generated/prisma/client";
import { prisma } from "../../../../lib/prisma";
import { getVerificationSession, isVerificationSession } from "../../../../lib/verification";
import { sendPaymentReceiptEmail } from "../../../../lib/payment-receipt-email";

export async function POST() {
  try {
    const session = await getVerificationSession("payment");
    if (!session) return NextResponse.json({ error: "Payment session expired." }, { status: 401 });

    const payment = await prisma.payment.findFirst({
      where: {
        id: session.resourceId,
        paymentLink: { endsWith: "/pay/" + session.token },
      },
      select: {
        id: true,
        amountPaid: true,
        status: true,
        gatewayPaymentId: true,
        paidAt: true,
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
      payment.status !== PaymentStatus.PAID ||
      !isVerificationSession(session, "payment", session.token, session.resourceId, payment.eoi.customerId) ||
      payment.eoi.customerId !== session.customerId
    ) {
      return NextResponse.json({ error: "A verified payment receipt is unavailable." }, { status: 403 });
    }

    if (!payment.eoi.customer.email) {
      return NextResponse.json({ error: "No email address is saved for this customer." }, { status: 400 });
    }

    const result = await sendPaymentReceiptEmail({
      to: payment.eoi.customer.email,
      customerName: payment.eoi.customer.fullName,
      projectName: payment.eoi.project.name,
      eoiNumber: payment.eoi.eoiNumber,
      receiptNumber: `RCPT-${payment.id.slice(-8).toUpperCase()}`,
      amountPaid: new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(payment.amountPaid)),
      paymentMethod: "Razorpay",
      paymentReference: payment.gatewayPaymentId,
      paidAt: payment.paidAt ?? new Date(),
    });

    if (!result.sent) {
      return NextResponse.json({ error: "Email is not configured yet. Add the Gmail SMTP settings to the server environment." }, { status: 503 });
    }

    return NextResponse.json({ success: true, recipient: payment.eoi.customer.email });
  } catch (error) {
    console.error("Resend payment receipt error:", error);
    return NextResponse.json({ error: "Could not send the receipt email." }, { status: 500 });
  }
}
