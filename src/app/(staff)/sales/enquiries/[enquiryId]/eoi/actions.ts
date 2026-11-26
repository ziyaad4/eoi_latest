
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { EOIStatus } from "../../../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../../../lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../../../lib/prisma";
import { enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { processSalesforceSyncBatch } from "@/src/lib/integrations/salesforce/sync-processor";
import { getActiveEoiPrice } from "../../../../../../lib/eoi-pricing";
import { validateEoiOptionalFields } from "../../../../../../lib/eoi-form-validation";

const TERMS_VERSION = "EOI-TERMS-DRAFT-1";

function paiseToRupeesDecimal(paise: bigint): string {
  const rupees = paise / 100n;
  const remainingPaise = (paise % 100n).toString().padStart(2, "0");

  return `${rupees}.${remainingPaise}`;
}

export async function submitSalesEoi(enquiryId: string, formData: FormData) {
  const staff = await getCurrentStaff();

  if (!staff) {
    redirect("/");
  }

  const fields = validateEoiOptionalFields(
    formData.get("alternateEmail"),
    formData.get("alternateMobile"),
    formData.get("unitTypeId"),
  );

  if (formData.get("consent") !== "yes" || !fields) {
    redirect(`/sales/enquiries/${enquiryId}/eoi?error=invalid-form`);
  }

  const { alternateEmail, alternateMobile, unitTypeId } = fields;

  const targetEnquiry = await prisma.enquiry.findUnique({
    where: { id: enquiryId },
    select: { projectId: true, assignedStaffId: true },
  });
  if (!targetEnquiry) redirect(`/sales/enquiries/${enquiryId}/eoi?error=not-eligible`);

  const [canCreateEoi, canReadTeam, canReadOwn] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "eoi:create",
      projectId: targetEnquiry.projectId,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "enquiry:read:team",
      projectId: targetEnquiry.projectId,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "enquiry:read:own",
      projectId: targetEnquiry.projectId,
    }),
  ]);
  if (!canCreateEoi ||
      (!canReadTeam && !(canReadOwn && targetEnquiry.assignedStaffId === staff.id))) {
    redirect(`/sales/enquiries/${enquiryId}/eoi?error=not-eligible`);
  }

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRawUnsafe(
      "SELECT id FROM Enquiry WHERE id = ? FOR UPDATE",
      enquiryId,
    );

    const enquiry = await tx.enquiry.findUnique({
      where: { id: enquiryId },
      select: {
        id: true,
        assignedStaffId: true,
        lastOtpTaggedAt: true,
        customerSourceType: true,
        status: true,
        customer: {
          select: {
            id: true,
            mobileVerified: true,
          },
        },
        project: {
          select: {
            id: true,
            status: true,
          },
        },
        walkInForm: {
          select: {
            status: true,
          },
        },
      },
    });

    if (!enquiry) {
      return { error: "NOT_ELIGIBLE" as const };
    }

    if (
      enquiry.project.id !== targetEnquiry.projectId ||
      enquiry.assignedStaffId !== targetEnquiry.assignedStaffId
    ) {
      return { error: "NOT_ELIGIBLE" as const };
    }

    if (
      enquiry.project.status !== "ACTIVE" ||
      enquiry.status === "CLOSED" ||
      !enquiry.customer.mobileVerified ||
      !enquiry.lastOtpTaggedAt ||
      !enquiry.customerSourceType ||
      enquiry.walkInForm?.status !== "COMPLETED"
    ) {
      return { error: "NOT_ELIGIBLE" as const };
    }

    const existing = await tx.eOI.findFirst({
      where: {
        enquiryId,
        status: { not: EOIStatus.CANCELLED },
      },
      select: { id: true },
    });

    if (existing) {
      return { error: "EOI_EXISTS" as const };
    }

    const pricing = await getActiveEoiPrice(
      tx,
      enquiry.project.id,
      unitTypeId,
    );

    if (!pricing) {
      return { error: "INVALID_UNIT_TYPE" as const };
    }

    const amount = paiseToRupeesDecimal(pricing.amountPaise);

    const eoi = await tx.eOI.create({
      data: {
        eoiNumber: `EOI-${randomUUID()}`,
        customerId: enquiry.customer.id,
        projectId: enquiry.project.id,
        enquiryId: enquiry.id,
        createdById: staff.id,
        status: EOIStatus.SUBMITTED,

        // Legacy amount field remains populated for existing payment flows.
        amount,

        // Pricing snapshot captured at EOI creation.
        unitTypeId: pricing.unitTypeId,
        eoiAmountId: pricing.eoiAmountId,
        amountChargedPaise: pricing.amountPaise,
        pricingVersion: pricing.pricingVersion,
        preferredUnitType: pricing.unitTypeName,

        alternateEmail: alternateEmail || null,
        alternateMobile: alternateMobile || null,
        termsAcceptedAt: new Date(),
        termsVersion: TERMS_VERSION,
        submittedAt: new Date(),
      },
      select: { id: true },
    });

    await tx.enquiry.update({
      where: { id: enquiry.id },
      data: { status: "EOI_CREATED" },
    });

    await enqueueSalesforceSync(tx, "ENQUIRY", enquiry.id);
    await enqueueSalesforceSync(tx, "EOI", eoi.id);

    return { eoiId: eoi.id };
  });

  if ("error" in result) {
    if (result.error === "EOI_EXISTS") {
      redirect(`/sales/enquiries/${enquiryId}?error=eoi-exists`);
    }

    if (result.error === "INVALID_UNIT_TYPE") {
      redirect(`/sales/enquiries/${enquiryId}/eoi?error=invalid-form`);
    }

    redirect(`/sales/enquiries/${enquiryId}/eoi?error=not-eligible`);
  }

  void processSalesforceSyncBatch(10).catch(() => {});

  revalidatePath("/sales/eois");
  revalidatePath("/sales/payments");
  revalidatePath(`/sales/enquiries/${enquiryId}`);

  redirect(`/sales/eois/${result.eoiId}/payment`);
}