"use server";

import { revalidatePath } from "next/cache";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { rupeesToPaise } from "@/src/lib/allotment/money";
import { recordOfflineOfferPayment } from "@/src/lib/allotment/offline-payments";

export async function recordOfflineOfferPaymentAction(offerId: string, formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff) throw new Error("UNAUTHENTICATED");
  const get = (key: string) => {
    const value = formData.get(key);
    return typeof value === "string" ? value.trim() : "";
  };
  const method = get("method");
  const purpose = get("purpose");
  if (!["CHEQUE", "BANK_TRANSFER", "DEMAND_DRAFT", "CASH", "UPI", "OTHER"].includes(method) ||
      !["BOOKING", "BALANCE"].includes(purpose)) throw new Error("INVALID_PAYMENT_METHOD");

  const messages: Record<string, string> = {
    FORBIDDEN: "Only a Sales Manager or Admin with project access can record offline payments.",
    COST_SHEET_REQUIRED: "An approved cost sheet is required before recording payment.",
    OFFER_CLOSED: "This offer is already closed won.",
    INVALID_AMOUNT: "Enter a valid amount in rupees.",
    INSTRUMENT_NUMBER_REQUIRED: "Enter the cheque or demand draft number.",
    INSTRUMENT_DATE_REQUIRED: "Enter the instrument date.",
    INVALID_INSTRUMENT_DATE: "Enter a valid instrument date.",
    PAYMENT_EXCEEDS_DUE: "The payment amount exceeds the remaining amount due.",
  };
  try {
    await recordOfflineOfferPayment({
      staff,
      offerId,
      amount: get("amount"),
      method: method as "CHEQUE" | "BANK_TRANSFER" | "DEMAND_DRAFT" | "CASH" | "UPI" | "OTHER",
      purpose: purpose as "BOOKING" | "BALANCE",
      instrumentNumber: get("instrumentNumber"),
      instrumentDate: get("instrumentDate"),
      bankName: get("bankName"),
      branch: get("branch"),
      remarks: get("remarks"),
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    throw new Error(messages[code] ?? "Could not record payment.");
  }
  revalidatePath(`/allotment/${offerId}/payment`);
  revalidatePath("/finance/allotment");
  revalidatePath("/sales");
}

export async function createBalancePaymentLinkAction(offerId: string) {
  const { createHash, randomBytes } = await import("node:crypto");
  const { prisma } = await import("@/src/lib/prisma");
  const { requireProjectPermission } = await import("@/src/lib/allotment/policy");
  const staff = await getCurrentStaff();
  if (!staff) return { success: false as const, message: "Please sign in again." };
  if (!["SALES_MANAGER", "FINANCE", "ADMIN"].includes(staff.role)) {
    return { success: false as const, message: "You do not have permission to create balance payment links." };
  }

  const offer = await prisma.offer.findUnique({
    where: { id: offerId },
    select: {
      id: true, offerNumber: true, projectId: true, workflowStage: true,
      customer: { select: { fullName: true, email: true } },
      project: { select: { name: true, allotmentSettings: { select: { paymentLinkValidityMinutes: true } } } },
      eoi: { select: { payment: { select: { status: true, amountPaid: true } } } },
      bookingApplicants: { select: { id: true } },
      consentRecords: { where: { policyType: "E_SIGN" }, select: { signatureStatus: true } },
      costSheets: { where: { status: "APPROVED" }, orderBy: { revision: "desc" }, take: 1, select: { id: true, totalAmountPaise: true } },
      bookingPayments: { where: { status: "REALISED" }, select: { amountPaise: true } },
    },
  });
  if (!offer || offer.workflowStage !== "CLOSED_WON" || !offer.costSheets[0] ||
      offer.bookingApplicants.length === 0 ||
      offer.consentRecords.length < offer.bookingApplicants.length ||
      offer.consentRecords.some((record) => record.signatureStatus !== "SIGNED")) {
    return { success: false as const, message: "The offer must be Closed Won and signed by all applicants before a balance link can be issued." };
  }

  try {
    if (staff.role === "SALES_MANAGER") await requireProjectPermission(staff, offer.projectId, "payment:record", { requireManage: true });
    else await requireProjectPermission(staff, offer.projectId, "payment:realise");
  } catch {
    return { success: false as const, message: "You do not have access to this project." };
  }

  const eoiPrepayment = offer.eoi?.payment?.status === "PAID"
    ? rupeesToPaise(offer.eoi.payment.amountPaid)
    : 0n;
  const realised = offer.bookingPayments.reduce((sum, payment) => sum + payment.amountPaise, 0n);
  const totalPaid = eoiPrepayment + realised;
  const total = offer.costSheets[0].totalAmountPaise;
  const amountDue = total > totalPaid ? total - totalPaid : 0n;
  if (amountDue <= 0n) return { success: false as const, message: "There is no outstanding balance for this offer." };
  if (!offer.customer.email) return { success: false as const, message: "The customer does not have an email address on record." };

  const baseUrl = process.env.APP_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.NODE_ENV === "production" ? null : "http://localhost:3000");
  if (!baseUrl) return { success: false as const, message: "APP_BASE_URL is not configured." };
  const now = new Date();
  const validity = Math.max(1, offer.project.allotmentSettings?.paymentLinkValidityMinutes ?? 30);
  const expiresAt = new Date(now.getTime() + validity * 60_000);
  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const linkUrl = new URL(`/c/${rawToken}/balance`, baseUrl).toString();

  const link = await prisma.$transaction(async (tx) => {
    await tx.customerLink.updateMany({
      where: { offerId, purpose: "BALANCE_PAYMENT", revokedAt: null, useCount: 0 },
      data: { revokedAt: now },
    });
    const created = await tx.customerLink.create({
      data: {
        offerId,
        costSheetId: offer.costSheets[0].id,
        purpose: "BALANCE_PAYMENT",
        tokenHash,
        expiresAt,
        maxUses: 1,
        createdById: staff.id,
      },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: {
        projectId: offer.projectId,
        actorId: staff.id,
        action: "BALANCE_PAYMENT_LINK_CREATED",
        entityType: "CustomerLink",
        entityId: created.id,
        after: { offerId, amountDuePaise: amountDue.toString(), expiresAt: expiresAt.toISOString() },
      },
    });
    return created;
  });

  let emailSent = false;
  try {
    const { sendBalancePaymentLinkEmail } = await import("@/src/lib/balance-payment-link-email");
    const email = await sendBalancePaymentLinkEmail({
      to: offer.customer.email,
      customerName: offer.customer.fullName,
      projectName: offer.project.name,
      offerNumber: offer.offerNumber,
      amountDue: new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(amountDue) / 100),
      linkUrl,
      expiresAt,
    });
    emailSent = email.sent;
  } catch (error) {
    console.error("Balance payment link created, but email failed:", error);
  }

  revalidatePath(`/allotment/${offerId}/payment`);
  return { success: true as const, linkId: link.id, linkUrl, expiresAt: expiresAt.toISOString(), emailSent, message: emailSent ? "Balance payment link created and emailed." : "Balance payment link created. Email delivery is not configured; share the link securely with the customer." };
}
