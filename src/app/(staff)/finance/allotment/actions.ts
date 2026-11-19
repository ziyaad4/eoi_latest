"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { requireProjectPermission } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";
import { finalizeOfferAfterPayment } from "@/src/lib/allotment/offer-payments";
import { sendOfferPaymentReceiptEmail } from "@/src/lib/offer-payment-receipt-email";

export async function realiseOfferPaymentAction(paymentId: string) {
  const staff = await getCurrentStaff();
  if (!staff) throw new Error("UNAUTHENTICATED");
  if (!staff.roles.includes("FINANCE") && !staff.roles.includes("ADMIN")) throw new Error("FORBIDDEN");

  const payment = await prisma.offerPayment.findUnique({
    where: { id: paymentId },
    select: {
      id: true, offerId: true, amountPaise: true, method: true, status: true, gatewayPaymentId: true,
      offer: { select: { projectId: true, offerNumber: true, customer: { select: { fullName: true, email: true } }, project: { select: { name: true } } } },
    },
  });
  if (!payment || payment.status !== "ACKNOWLEDGED") throw new Error("PAYMENT_NOT_PENDING");
  await requireProjectPermission(staff, payment.offer.projectId, "payment:realise");

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const changed = await tx.offerPayment.updateMany({
      where: { id: payment.id, status: "ACKNOWLEDGED" },
      data: { status: "REALISED", verifiedById: staff.id, realisedAt: now },
    });
    if (changed.count !== 1) throw new Error("PAYMENT_ALREADY_PROCESSED");
    await tx.auditLog.create({
      data: {
        projectId: payment.offer.projectId,
        actorId: staff.id,
        action: "OFFER_OFFLINE_PAYMENT_REALISED",
        entityType: "OfferPayment",
        entityId: payment.id,
        after: { offerId: payment.offerId, amountPaise: payment.amountPaise.toString(), method: payment.method },
      },
    });
  }, { isolationLevel: "Serializable" });

  if (payment.offer.customer.email) {
    try {
      await sendOfferPaymentReceiptEmail({
        to: payment.offer.customer.email,
        customerName: payment.offer.customer.fullName,
        projectName: payment.offer.project.name,
        offerNumber: payment.offer.offerNumber,
        amountPaid: new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(payment.amountPaise) / 100),
        paymentReference: payment.gatewayPaymentId ?? payment.id,
        paidAt: now,
      });
    } catch (error) {
      console.error("Offline payment realised, but receipt email failed:", error);
    }
  }

  await finalizeOfferAfterPayment(payment.offerId);
  revalidatePath("/finance/allotment");
  revalidatePath("/sales");
  revalidatePath(`/allotment/${payment.offerId}/payment`);
  revalidatePath(`/allotment/${payment.offerId}`);
}

export async function reconcileRealisedOfferAction(offerId: string) {
  const staff = await getCurrentStaff();
  if (!staff || (!staff.roles.includes("FINANCE") && !staff.roles.includes("ADMIN"))) throw new Error("FORBIDDEN");
  const offer = await prisma.offer.findUnique({ where: { id: offerId }, select: { id: true, projectId: true, workflowStage: true } });
  if (!offer) throw new Error("OFFER_NOT_FOUND");
  await requireProjectPermission(staff, offer.projectId, "payment:realise");
  if (offer.workflowStage === "CLOSED_WON") return;
  await finalizeOfferAfterPayment(offerId);
  revalidatePath("/finance/allotment");
  revalidatePath("/sales");
  revalidatePath(`/allotment/${offerId}/payment`);
  revalidatePath(`/allotment/${offerId}`);
}

export async function markOfferPaymentBouncedAction(paymentId: string, formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff) throw new Error("UNAUTHENTICATED");
  if (!staff.roles.includes("FINANCE") && !staff.roles.includes("ADMIN")) throw new Error("FORBIDDEN");
  const noteValue = formData.get("reason");
  const reason = typeof noteValue === "string" ? noteValue.trim().slice(0, 500) : "";

  const payment = await prisma.offerPayment.findUnique({
    where: { id: paymentId },
    select: {
      id: true, offerId: true, amountPaise: true, method: true, status: true,
      offer: { select: { id: true, offerNumber: true, projectId: true, workflowStage: true, inventoryUnitId: true } },
    },
  });
  if (!payment || payment.status !== "ACKNOWLEDGED") throw new Error("PAYMENT_NOT_PENDING");
  await requireProjectPermission(staff, payment.offer.projectId, "payment:realise");

  await prisma.$transaction(async (tx) => {
    const changed = await tx.offerPayment.updateMany({
      where: { id: payment.id, status: "ACKNOWLEDGED" },
      data: { status: "BOUNCED", verifiedById: staff.id, failureReason: reason || "Payment instrument bounced." },
    });
    if (changed.count !== 1) throw new Error("PAYMENT_ALREADY_PROCESSED");

    if (payment.offer.workflowStage === "CLOSED_WON" && payment.offer.inventoryUnitId) {
      const existingRelease = await tx.approvalRequest.findFirst({
        where: { offerId: payment.offer.id, type: "UNIT_RELEASE", status: "PENDING" },
        select: { id: true },
      });
      if (!existingRelease) {
        await tx.approvalRequest.create({
          data: {
            type: "UNIT_RELEASE",
            status: "PENDING",
            requestedById: staff.id,
            offerId: payment.offer.id,
            title: `Release unit after bounced payment — ${payment.offer.offerNumber}`,
            details: `Finance marked a ${payment.method} payment of ₹${(Number(payment.amountPaise) / 100).toLocaleString("en-IN")} as bounced. Reason: ${reason || "Not provided"}. Site Head or RSH approval is required before the sold unit can be released.`,
          },
        });
      }
    }

    await tx.auditLog.create({
      data: {
        projectId: payment.offer.projectId,
        actorId: staff.id,
        action: "OFFER_PAYMENT_BOUNCED",
        entityType: "OfferPayment",
        entityId: payment.id,
        after: { offerId: payment.offerId, amountPaise: payment.amountPaise.toString(), method: payment.method, reason: reason || null },
      },
    });
  }, { isolationLevel: "Serializable" });

  revalidatePath("/finance/allotment");
  revalidatePath("/approvals");
  revalidatePath("/sales");
}
