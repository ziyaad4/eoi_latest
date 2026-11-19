"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../../lib/prisma";

export async function generateCustomerEoiLink(formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff) {
    throw new Error("You must be signed in to generate customer EOI links.");
  }
  const eoiId = formData.get("eoiId");
  if (typeof eoiId !== "string" || !eoiId.trim()) redirect("/sales/eois?error=invalid-eoi");

  const eoi = await prisma.eOI.findUnique({
    where: { id: eoiId.trim() },
    select: {
      id: true,
      projectId: true,
      createdById: true,
      customerFormToken: true,
      status: true,
      payment: { select: { status: true } },
    },
  });
  if (!eoi) {
    redirect("/sales/eois?error=eoi-not-found");
  }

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
  if (!canReadTeam && !(canReadOwn && eoi.createdById === staff.id)) {
    redirect("/sales/eois?error=eoi-not-found");
  }
  if (eoi.status === "CANCELLED") redirect(`/sales/eois/${eoi.id}?error=eoi-cancelled`);

  // Older realized payments may still carry PAYMENT_REALIZED and have no KYC
  // case. Prepare the same KYC records that Finance creates for new realizations.
  if (
    !["PAYMENT_REALIZED", "KYC_PENDING"].includes(eoi.status) ||
    eoi.payment?.status !== "PAID"
  ) {
    redirect(`/sales/eois/${eoi.id}?error=kyc-not-ready`);
  }

  const token = eoi.customerFormToken ?? randomBytes(32).toString("hex");
  await prisma.$transaction(async (tx) => {
    if (!eoi.customerFormToken) {
      await tx.eOI.updateMany({
        where: { id: eoi.id, customerFormToken: null },
        data: { customerFormToken: token },
      });
    }

    if (eoi.status === "PAYMENT_REALIZED") {
      await tx.eOI.updateMany({
        where: { id: eoi.id, status: "PAYMENT_REALIZED" },
        data: { status: "KYC_PENDING" },
      });
    }

    const kycCase = await tx.kycCase.upsert({
      where: { eoiId: eoi.id },
      create: {
        eoiId: eoi.id,
        status: "PENDING",
        startedAt: new Date(),
      },
      update: {},
    });

    await tx.kycVerification.upsert({
      where: { kycCaseId_type: { kycCaseId: kycCase.id, type: "PAN" } },
      create: { kycCaseId: kycCase.id, type: "PAN", provider: "SANDBOX" },
      update: {},
    });
    await tx.kycVerification.upsert({
      where: { kycCaseId_type: { kycCaseId: kycCase.id, type: "AADHAAR" } },
      create: { kycCaseId: kycCase.id, type: "AADHAAR", provider: "SANDBOX_DIGILOCKER" },
      update: {},
    });
  });

  redirect(`/sales/eois/${eoi.id}?formLink=1`);
}
