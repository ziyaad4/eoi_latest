"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ApprovalRequestType, OfferStatus } from "@/src/generated/prisma/client";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "@/src/lib/prisma";

const moneyPattern = /^\d{1,10}(?:\.\d{1,2})?$/;

export async function createOffer(formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff) {
    throw new Error("You must be signed in to create offers.");
  }

  const eoiId = formData.get("eoiId");
  const discountRaw = formData.get("discountAmount");
  const unitRaw = formData.get("inventoryUnitId");
  const termsRaw = formData.get("terms");
  const validityRaw = formData.get("validDays");
  const terms = typeof termsRaw === "string" ? termsRaw.trim() : "";
  if (typeof eoiId !== "string" ||
      typeof discountRaw !== "string" || !moneyPattern.test(discountRaw) ||
      (unitRaw !== null && typeof unitRaw !== "string") ||
      (termsRaw !== null && typeof termsRaw !== "string") ||
      typeof validityRaw !== "string" || !/^\d{1,3}$/.test(validityRaw)) {
    redirect(`/sales/eois/${String(eoiId || "")}?offerError=invalid`);
  }

  const discount = Number(discountRaw);
  const validDays = Number(validityRaw);
  if (!Number.isFinite(discount) || discount < 0 || validDays < 1 || validDays > 365 || terms.length > 5000) {
    redirect(`/sales/eois/${eoiId}?offerError=invalid`);
  }

  const eoi = await prisma.eOI.findUnique({
    where: { id: eoiId },
    select: { id: true, eoiNumber: true, customerId: true, projectId: true, enquiryId: true, createdById: true, status: true, lines: { where: { status: "SELECTED" }, select: { inventoryUnitId: true, inventoryUnit: { select: { id: true, code: true, price: true } } } } },
  });
  if (!eoi || eoi.status === "CANCELLED") {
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

  const inventoryUnitId = unitRaw ? unitRaw : null;
  const selectedLine = eoi.lines.find(line => line.inventoryUnitId === inventoryUnitId);
  const selectedUnit = selectedLine?.inventoryUnit;
  if (!inventoryUnitId || !selectedUnit?.price) {
    redirect(`/sales/eois/${eoiId}?offerError=unit-price-missing`);
  }
  const base = Number(selectedUnit.price);
  if (!Number.isFinite(base) || base <= 0) {
    redirect(`/sales/eois/${eoiId}?offerError=unit-price-missing`);
  }
  if (discount >= base) {
    redirect(`/sales/eois/${eoiId}?offerError=invalid`);
  }

  const discountRequiresApproval = discount > 0;
  const finalAmount = base - discount;
  const validUntil = new Date(Date.now() + validDays * 24 * 60 * 60 * 1000);

  const offer = await prisma.$transaction(async tx => {
    const latest = await tx.offer.findFirst({ where: { eoiId }, orderBy: { revision: "desc" }, select: { revision: true } });
    const revision = (latest?.revision ?? 0) + 1;
    const created = await tx.offer.create({
      data: {
        offerNumber: `OFR-${Date.now()}-${randomBytes(2).toString("hex").toUpperCase()}`,
        eoiId, enquiryId: eoi.enquiryId, customerId: eoi.customerId, projectId: eoi.projectId,
        inventoryUnitId, revision, baseAmount: base.toFixed(2),
        discountAmount: discount.toFixed(2), finalAmount: finalAmount.toFixed(2),
        validUntil, terms: terms || null,
        status: discountRequiresApproval ? OfferStatus.PENDING_APPROVAL : OfferStatus.APPROVED,
        createdById: staff.id,
        ...(!discountRequiresApproval ? { approvedById: staff.id, approvedAt: new Date() } : {}),
      },
    });
    if (discountRequiresApproval) {
      await tx.approvalRequest.create({
        data: {
          requestedById: staff.id, eoiId, offerId: created.id,
          type: ApprovalRequestType.DISCOUNT, title: `Discount approval — ${created.offerNumber}`,
          details: `Offer for EOI ${eoi.eoiNumber}, flat ${selectedUnit.code}. Base amount ₹${base.toFixed(2)}, requested discount ₹${discount.toFixed(2)} (${(discount / base * 100).toFixed(2)}%), final amount ₹${finalAmount.toFixed(2)}.`,
          requestedAmount: discount.toFixed(2),
        },
      });
    }
    return created;
  });

  revalidatePath(`/sales/eois/${eoiId}`);
  revalidatePath("/sales/manager/approvals");
  revalidatePath("/sales/approvals");
  redirect(`/sales/eois/${eoiId}?offerCreated=${discountRequiresApproval ? "pending" : "approved"}&offer=${offer.id}`);
}
