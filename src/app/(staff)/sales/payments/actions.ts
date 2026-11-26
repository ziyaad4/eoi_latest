
"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  EOIStatus,
  PaymentInstrumentType,
  PaymentStatus,
  StaffRole,
} from "../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../lib/prisma";
import { enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { processSalesforceSyncBatch } from "@/src/lib/integrations/salesforce/sync-processor";

const payableStatuses = new Set<EOIStatus>([
  EOIStatus.DRAFT,
  EOIStatus.SUBMITTED,
  EOIStatus.PAYMENT_PENDING,
]);

async function staffCanAccessEoi(
  staff: { id: string; role: StaffRole; roles: StaffRole[] },
  eoi: { createdById: string; projectId: string },
) {
  const [canReadTeam, canReadOwn] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "eoi:read:team",
      projectId: eoi.projectId,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "eoi:read:own",
      projectId: eoi.projectId,
    }),
  ]);

  return (
    canReadTeam ||
    can(staff.roles, "payment:realise") ||
    (canReadOwn && eoi.createdById === staff.id)
  );
}

export async function generatePaymentLink(formData: FormData) {
  const staff = await getCurrentStaff();

  if (!staff) {
    throw new Error("You must be signed in to generate payment links.");
  }

  const eoiId = formData.get("eoiId");

  if (typeof eoiId !== "string" || !eoiId.trim()) {
    redirect("/sales/payments?error=invalid-eoi");
  }

  const eoi = await prisma.eOI.findUnique({
    where: { id: eoiId.trim() },
    select: {
      id: true,
      projectId: true,
      createdById: true,
      status: true,
      amount: true,
      payment: {
        select: {
          id: true,
          status: true,
          instrumentType: true,
          paymentLink:true,
        },
      },
    },
  });

  if (!eoi) {
    redirect("/sales/payments?error=eoi-not-found");
  }

  const [canRecordPayment, canAccessEoi] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "payment:record",
      projectId: eoi.projectId,
    }),
    staffCanAccessEoi(staff, eoi),
  ]);

  if (!canRecordPayment) {
    throw new Error("You do not have permission to record or generate payments.");
  }
  if (!canAccessEoi) {
    redirect("/sales/payments?error=eoi-not-found");
  }

  if (!payableStatuses.has(eoi.status)) {
    redirect("/sales/payments?error=eoi-not-payable");
  }

  if (!eoi.amount || !eoi.amount.greaterThan(0)) {
    redirect("/sales/payments?error=invalid-amount");
  }

  if (
    eoi.payment?.instrumentType ||
    eoi.payment?.status === PaymentStatus.PAID
  ) {
    redirect("/sales/payments?error=payment-exists");
  }

  // Payment-link generation is idempotent: never invalidate a link that may
  // already have been sent to the customer or used to create a gateway order.
  if (
    eoi.payment?.paymentLink &&
    (eoi.payment.status === PaymentStatus.LINK_CREATED ||
      eoi.payment.status === PaymentStatus.PENDING)
  ) {
    revalidatePath("/sales/payments");
    redirect("/sales/payments?success=payment-link-created");
  }

  const token = randomBytes(32).toString("hex");
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const paymentUrl = new URL(`/pay/${token}`, appUrl).toString();

  try {
    const amountDue = eoi.amount;   await prisma.$transaction(async (tx) => {
      // Serialize link generation for this EOI so concurrent clicks cannot
      // overwrite each other's token or detach a customer from a gateway order.
      await tx.$queryRaw<{ id: string }[]>`
        SELECT id
        FROM EOI
        WHERE id = ${eoi.id}
        FOR UPDATE
      `;

      const currentEoi = await tx.eOI.findUnique({
        where: { id: eoi.id },
        select: {
          status: true,
          amount: true,
          payment: {
            select: {
              status: true,
              instrumentType: true,
              paymentLink: true,
            },
          },
        },
      });

      if (!currentEoi || !payableStatuses.has(currentEoi.status)) {
        throw new Error("EOI_NOT_PAYABLE");
      }

      if (
        !currentEoi.amount ||
        !currentEoi.amount.greaterThan(0) ||
        currentEoi.payment?.instrumentType ||
        currentEoi.payment?.status === PaymentStatus.PAID
      ) {
        throw new Error("PAYMENT_EXISTS_OR_INVALID");
      }

      // A concurrent request may have created a usable link after the initial
      // read. Keep that link rather than replacing its token/order association.
      if (
        currentEoi.payment?.paymentLink &&
        (currentEoi.payment.status === PaymentStatus.LINK_CREATED ||
          currentEoi.payment.status === PaymentStatus.PENDING)
      ) {
        throw new Error("PAYMENT_LINK_EXISTS");
      }

      const savedPayment = await tx.payment.upsert({
        where: { eoiId: eoi.id },
        create: {
          eoiId: eoi.id,
          amountDue: currentEoi.amount,
          amountPaid: 0,
          status: PaymentStatus.LINK_CREATED,
          paymentLink: paymentUrl,
        },
        update: {
          amountDue: currentEoi.amount,
          amountPaid: 0,
          status: PaymentStatus.LINK_CREATED,
          paymentLink: paymentUrl,
          gatewayOrderId: null,
          gatewayPaymentId: null,
          paidAt: null,
        },
      });

      await tx.eOI.update({
        where: { id: eoi.id },
        data: { status: EOIStatus.PAYMENT_PENDING },
      });

      await enqueueSalesforceSync(tx, "EOI", eoi.id);
      await enqueueSalesforceSync(tx, "PRE_PAYMENT", savedPayment.id);
    });
    void processSalesforceSyncBatch(10).catch(() => {});
  } catch (error) {
    if (error instanceof Error && error.message === "PAYMENT_LINK_EXISTS") {
      revalidatePath("/sales/payments");
      redirect("/sales/payments?success=payment-link-created");
    }

    if (error instanceof Error && error.message === "EOI_NOT_PAYABLE") {
      redirect("/sales/payments?error=eoi-not-payable");
    }

    if (
      error instanceof Error &&
      error.message === "PAYMENT_EXISTS_OR_INVALID"
    ) {
      redirect("/sales/payments?error=payment-exists");
    }

    throw error;
  }

  revalidatePath("/sales/payments");
  redirect("/sales/payments?success=payment-link-created");
}

export async function recordOfflinePayment(formData: FormData) {
  const staff = await getCurrentStaff();

  if (!staff) {
    throw new Error("You must be signed in to record payments.");
  }

  const eoiId = formData.get("eoiId");
  const instrumentType = formData.get("instrumentType");
  const instrumentNumber = formData.get("instrumentNumber");
  const instrumentBank = formData.get("instrumentBank");
  const instrumentDate = formData.get("instrumentDate");

  if (
    typeof eoiId !== "string" ||
    !eoiId.trim() ||
    typeof instrumentType !== "string" ||
    !Object.values(PaymentInstrumentType).includes(
      instrumentType as PaymentInstrumentType,
    ) ||
    typeof instrumentNumber !== "string" ||
    !instrumentNumber.trim() ||
    instrumentNumber.length > 100 ||
    typeof instrumentBank !== "string" ||
    !instrumentBank.trim() ||
    instrumentBank.length > 191 ||
    typeof instrumentDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(instrumentDate) ||
    Number.isNaN(Date.parse(`${instrumentDate}T00:00:00.000Z`))
  ) {
    redirect("/sales/payments?error=invalid-details");
  }

  const eoi = await prisma.eOI.findUnique({
    where: { id: eoiId },
    select: {
      id: true,
      projectId: true,
      createdById: true,
      status: true,
      amount: true,
      enquiry: { select: { assignedStaffId: true } },
      payment: {
        select: { id: true, instrumentType: true, status: true },
      },
    },
  });

  if (!eoi) {
    redirect("/sales/payments?error=eoi-not-found");
  }

  const [canRecordPayment, canAccessEoi] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "payment:record",
      projectId: eoi.projectId,
    }),
    staffCanAccessEoi(staff, eoi),
  ]);

  if (!canRecordPayment) {
    throw new Error("You do not have permission to record or generate payments.");
  }
  if (!canAccessEoi) {
    redirect("/sales/payments?error=eoi-not-found");
  }

  if (!payableStatuses.has(eoi.status)) {
    redirect("/sales/payments?error=eoi-not-payable");
  }

  if (
    eoi.payment &&
    (eoi.payment.instrumentType ||
      eoi.payment.status === PaymentStatus.PAID)
  ) {
    redirect("/sales/payments?error=payment-exists");
  }

  if (!eoi.amount || !eoi.amount.greaterThan(0)) {
    redirect("/sales/payments?error=invalid-amount");
  }

  const amountDue = eoi.amount;   await prisma.$transaction(async (tx) => {
    const savedPayment = await tx.payment.upsert({
      where: { eoiId: eoi.id },
      create: {
        eoiId: eoi.id,
        amountDue,
        amountPaid: amountDue,
        status: PaymentStatus.PENDING,
        instrumentType: instrumentType as PaymentInstrumentType,
        instrumentNumber: instrumentNumber.trim(),
        instrumentBank: instrumentBank.trim(),
        instrumentDate: new Date(`${instrumentDate}T00:00:00.000Z`),
      },
      update: {
        amountPaid: amountDue,
        status: PaymentStatus.PENDING,
        instrumentType: instrumentType as PaymentInstrumentType,
        instrumentNumber: instrumentNumber.trim(),
        instrumentBank: instrumentBank.trim(),
        instrumentDate: new Date(`${instrumentDate}T00:00:00.000Z`),
      },
    });
    await tx.eOI.update({
      where: { id: eoi.id },
      data: { status: EOIStatus.PAYMENT_PENDING },
    });
    await enqueueSalesforceSync(tx, "EOI", eoi.id);
    await enqueueSalesforceSync(tx, "PRE_PAYMENT", savedPayment.id);
  });
  void processSalesforceSyncBatch(10).catch(() => {});

  revalidatePath("/sales/payments");
  redirect("/sales/payments?success=payment-recorded");
}
