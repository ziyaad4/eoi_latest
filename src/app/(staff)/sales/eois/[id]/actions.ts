"use server";

import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../../lib/prisma";
import { enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { processSalesforceSyncBatch } from "@/src/lib/integrations/salesforce/sync-processor";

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
      eoiNumber: true,
      projectId: true,
      customerId: true,
      enquiryId: true,
      createdById: true,
      customerFormToken: true,
      status: true,
      amount: true,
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
  if (eoi.status === "CANCELLED" || eoi.status === "ALLOTTED") {
    redirect(`/sales/eois/${eoi.id}?error=eoi-cancelled`);
  }

  const token = eoi.customerFormToken ?? randomBytes(32).toString("hex");
  const isPostRealisation =
    ["PAYMENT_REALIZED", "KYC_PENDING"].includes(eoi.status) &&
    eoi.payment?.status === "PAID";

  await prisma.$transaction(async (tx) => {
    if (!eoi.customerFormToken) {
      await tx.eOI.updateMany({
        where: { id: eoi.id, customerFormToken: null },
        data: { customerFormToken: token },
      });
    }

    // BRD Step 3.4: Sending the EOI link creates a backing Offer against the
    // Enquiry so pre-payments can park against it in Step 5.
    const existingOffer = await tx.offer.findFirst({
      where: {
        eoiId: eoi.id,
        status: { notIn: ["EXPIRED", "REJECTED", "WITHDRAWN"] },
      },
      select: { id: true },
    });

    if (!existingOffer) {
      const latestOffer = await tx.offer.findFirst({
        where: { eoiId: eoi.id },
        orderBy: { revision: "desc" },
        select: { revision: true },
      });
      const initialAmount = eoi.amount ? eoi.amount.toString() : "0.00";
      const createdOffer = await tx.offer.create({
        data: {
          offerNumber: `OFR-${Date.now()}-${randomBytes(2).toString("hex").toUpperCase()}`,
          eoiId: eoi.id,
          enquiryId: eoi.enquiryId,
          customerId: eoi.customerId,
          projectId: eoi.projectId,
          revision: (latestOffer?.revision ?? 0) + 1,
          status: "DRAFT",
          baseAmount: initialAmount,
          discountAmount: "0.00",
          finalAmount: initialAmount,
          createdById: staff.id,
          workflowStage: "ENTRY",
        },
        select: { id: true },
      });
      await enqueueSalesforceSync(tx, "OFFER", createdOffer.id);
    }

    if (isPostRealisation) {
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
    }

    await enqueueSalesforceSync(tx, "EOI", eoi.id);
  });

  void processSalesforceSyncBatch(10).catch(() => {});
  redirect(`/sales/eois/${eoi.id}?formLink=1`);
}
