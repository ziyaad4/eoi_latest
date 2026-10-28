"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { EOIStatus, PaymentStatus } from "../../../generated/prisma/client";
import { getCurrentStaff } from "../../../lib/current-staff";
import { can } from "../../../lib/permissions";
import { prisma } from "../../../lib/prisma";


export async function realizePayment(formData: FormData) {
  const staff = await getCurrentStaff();

  if (!staff || !can(staff.role, "payment:realise")) {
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
      status: true,
      instrumentType: true,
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
          paidAt: new Date(),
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
      data: { status: EOIStatus.PAYMENT_REALIZED },
    });

    return true;
  });

  if (!updated) {
    redirect("/finance/payments?error=payment-not-pending");
  }

  revalidatePath("/finance");
  revalidatePath("/finance/payments");
  revalidatePath("/sales/payments");
  revalidatePath("/sales/eois");
  revalidatePath(`/sales/eois/${payment.eoiId}`);

  redirect("/finance/payments?success=payment-realized");
}
