"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { EOIStatus, PaymentStatus } from "../../../generated/prisma/client";
import { getCurrentStaff } from "../../../lib/current-staff";
import { can } from "../../../lib/permissions";
import { prisma } from "../../../lib/prisma";
import { enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { processSalesforceSyncBatch } from "@/src/lib/integrations/salesforce/sync-processor";


export async function realizePayment(formData: FormData) {
  const staff = await getCurrentStaff();

  if (!staff || !can(staff.roles, "payment:realise")) {
    throw new Error("You do not have permission to realize payments.");
  }

  const paymentId = formData.get("paymentId");

  if (typeof paymentId !== "string" || !paymentId.trim()) {
    redirect("/finance/payments?error=payment-not-found");
  }

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      eoiId: true,
      amountDue: true,
      status: true,
      instrumentType: true,
      instrumentNumber: true,
      eoi: {
        select: {
          eoiNumber: true,
          customer: { select: { fullName: true, email: true } },
          project: { select: { name: true } },
        },
      },
    },
  });

  if (!payment) {
    redirect("/finance/payments?error=payment-not-found");
  }

  // Offline instruments are awaiting confirmation.
  // Online payments must already be marked PAID.
  const isOfflinePending =
    payment.status === PaymentStatus.PENDING &&
    payment.instrumentType !== null;

  const isOnlinePaid =
    payment.status === PaymentStatus.PAID &&
    payment.instrumentType === null;

  if (!isOfflinePending && !isOnlinePaid) {
    redirect("/finance/payments?error=payment-not-pending");
  }

  const realizedAt = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    if (isOfflinePending) {
      const result = await tx.payment.updateMany({
        where: {
          id: payment.id,
          status: PaymentStatus.PENDING,
          instrumentType: { not: null },
        },
        data: {
          status: PaymentStatus.PAID,
          amountPaid: payment.amountDue,
          paidAt: realizedAt,
        },
      });

      if (result.count !== 1) {
        return false;
      }
    } else {
      // Ensure the online payment is still PAID when finance confirms it.
      const result = await tx.payment.updateMany({
        where: {
          id: payment.id,
          status: PaymentStatus.PAID,
          instrumentType: null,
        },
        data: {
          paidAt: new Date(),
        },
      });

      if (result.count !== 1) {
        return false;
      }
    }

    await tx.eOI.update({
      where: { id: payment.eoiId },
      data: { status: EOIStatus.KYC_PENDING },
    });

    await tx.kycCase.upsert({
      where: { eoiId: payment.eoiId },
      create: {
        eoiId: payment.eoiId,
        status: "PENDING",
        startedAt: realizedAt,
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
    return true;
  });

  if (updated) {
    void processSalesforceSyncBatch(10).catch(() => {});
  }

  if (!updated) {
    redirect("/finance/payments?error=payment-not-pending");
  }

  if (isOfflinePending) {
    if (payment.eoi.customer.email) {
      try {
        const { sendPaymentReceiptEmail } = await import("../../../lib/payment-receipt-email");
        await sendPaymentReceiptEmail({
          to: payment.eoi.customer.email,
          customerName: payment.eoi.customer.fullName,
          projectName: payment.eoi.project.name,
          eoiNumber: payment.eoi.eoiNumber,
          receiptNumber: `RCPT-${payment.id.slice(-8).toUpperCase()}`,
          amountPaid: new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: "INR",
          }).format(Number(payment.amountDue)),
          paymentMethod: payment.instrumentType === "CHEQUE" ? "Cheque" : "Demand Draft",
          paymentReference: payment.instrumentNumber,
          paidAt: realizedAt,
        });
      } catch (emailError) {
        // Payment realization must remain successful if receipt delivery fails.
        console.error("Offline payment realized, but receipt email could not be sent:", emailError);
      }
    } else {
      console.warn("Offline payment realized, but the customer has no email address for the receipt.");
    }
  }

  revalidatePath("/finance");
  revalidatePath("/finance/payments");
  revalidatePath("/sales");
  revalidatePath("/sales/payments");
  revalidatePath("/sales/eois");
  revalidatePath(`/sales/eois/${payment.eoiId}`);

  redirect("/finance/payments?success=payment-realized");
}

export async function deferFailedEoiPaymentForAllotment(formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff || !staff.roles.includes("FINANCE") || !can(staff.roles, "payment:realise")) {
    throw new Error("Only Finance can defer a failed EOI payment.");
  }

  const paymentId = String(formData.get("paymentId") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!paymentId || reason.length < 5 || reason.length > 1000) {
    redirect("/finance/payments?view=failed&error=deferral-details-required");
  }

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { id: true, eoiId: true, status: true, eoi: { select: { id: true, projectId: true, status: true } } },
  });
  if (!payment || payment.status !== PaymentStatus.FAILED) {
    redirect("/finance/payments?view=failed&error=deferral-payment-not-failed");
  }

  await prisma.$transaction(async (tx) => {
    const existing = await tx.auditLog.findFirst({
      where: { projectId: payment.eoi.projectId, entityType: "EOI", entityId: payment.eoiId, action: "FINANCE_EOI_PAYMENT_DEFERRED" },
      select: { id: true },
    });
    if (existing) throw new Error("PAYMENT_ALREADY_DEFERRED");

    await tx.auditLog.create({
      data: {
        projectId: payment.eoi.projectId,
        actorId: staff.id,
        action: "FINANCE_EOI_PAYMENT_DEFERRED",
        entityType: "EOI",
        entityId: payment.eoiId,
        after: {
          paymentId: payment.id,
          paymentStatusAtDeferral: payment.status,
          reason,
          deferredBy: staff.id,
          deferredAt: new Date().toISOString(),
          explicitlyNotRealised: true,
        },
      },
    });
  });

  revalidatePath("/finance");
  revalidatePath("/finance/payments");
  revalidatePath("/allotment/eoi-selection");
  redirect("/finance/payments?view=failed&success=payment-deferred");
}

export async function resendPaymentReceipt(formData: FormData) {
  const staff = await getCurrentStaff();

  if (!staff || !can(staff.roles, "payment:realise")) {
    throw new Error("You do not have permission to resend payment receipts.");
  }

  const paymentId = formData.get("paymentId");
  if (typeof paymentId !== "string" || !paymentId.trim()) {
    redirect("/finance/payments?error=payment-not-found");
  }

  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      amountPaid: true,
      status: true,
      instrumentType: true,
      instrumentNumber: true,
      gatewayPaymentId: true,
      paidAt: true,
      eoi: {
        select: {
          eoiNumber: true,
          customer: { select: { fullName: true, email: true } },
          project: { select: { name: true } },
        },
      },
    },
  });

  if (!payment || payment.status !== PaymentStatus.PAID) {
    redirect("/finance/payments?error=receipt-unavailable");
  }

  if (!payment.eoi.customer.email) {
    redirect("/finance/payments?error=receipt-no-email");
  }

  let emailSent = false;
  try {
    const { sendPaymentReceiptEmail } = await import("../../../lib/payment-receipt-email");
    const result = await sendPaymentReceiptEmail({
      to: payment.eoi.customer.email,
      customerName: payment.eoi.customer.fullName,
      projectName: payment.eoi.project.name,
      eoiNumber: payment.eoi.eoiNumber,
      receiptNumber: `RCPT-${payment.id.slice(-8).toUpperCase()}`,
      amountPaid: new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
      }).format(Number(payment.amountPaid)),
      paymentMethod: payment.instrumentType === "CHEQUE"
        ? "Cheque"
        : payment.instrumentType === "DEMAND_DRAFT"
          ? "Demand Draft"
          : "Razorpay",
      paymentReference: payment.instrumentNumber ?? payment.gatewayPaymentId,
      paidAt: payment.paidAt ?? new Date(),
    });
    emailSent = result.sent;
  } catch (error) {
    console.error("Could not resend payment receipt:", error);
    redirect("/finance/payments?error=receipt-send-failed");
  }

  if (!emailSent) {
    redirect("/finance/payments?error=receipt-email-not-configured");
  }

  redirect("/finance/payments?success=receipt-resent");
}
