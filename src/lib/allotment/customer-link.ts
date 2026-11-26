import { createHash, randomBytes } from "node:crypto";
import type { StaffRole } from "@/src/generated/prisma/client";
import { prisma } from "@/src/lib/prisma";
import { requireProjectPermission } from "@/src/lib/allotment/policy";

type Actor = { id: string; role: StaffRole };

export async function createBookingLink(input: {
  staff: Actor;
  offerId: string;
  costSheetId: string;
}) {
  const offer = await prisma.offer.findUnique({
    where: { id: input.offerId },
    select: {
      id: true,
      offerNumber: true,
      projectId: true,
      inventoryUnitId: true,
      customer: { select: { fullName: true, email: true } },
      project: {
        select: {
          name: true,
          allotmentSettings: {
            select: { bookingLinkValidityMinutes: true, termsVersion: true, termsContent: true },
          },
        },
      },
    },
  });
  if (!offer) throw new Error("OFFER_NOT_FOUND");
  await requireProjectPermission(input.staff, offer.projectId, "cost-sheet:manage", { requireManage: true });

  const costSheet = await prisma.costSheet.findFirst({
    where: {
      id: input.costSheetId,
      offerId: offer.id,
      status: "APPROVED",
      immutableAt: { not: null },
    },
    select: { id: true, revision: true },
  });
  if (!costSheet) throw new Error("COST_SHEET_NOT_APPROVED");

  const settings = offer.project.allotmentSettings;
  const termsVersion = settings?.termsVersion?.trim() || "v1.0-default";
  const termsContent =
    settings?.termsContent?.trim() ||
    "Standard booking terms and conditions apply as per the approved cost sheet and project allotment policy.";

  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const now = new Date();
  if (!offer.inventoryUnitId) throw new Error("UNIT_REQUIRED");
  const activeHold = await prisma.inventoryHold.findFirst({
    where: {
      offerId: offer.id,
      inventoryUnitId: offer.inventoryUnitId,
      status: "ACTIVE",
      holdType: { in: ["DISCUSSION", "SALES_MANAGER"] },
      expiresAt: { gt: now },
    },
    select: { id: true, expiresAt: true },
  });
  if (!activeHold?.expiresAt) throw new Error("HOLD_EXTENSION_REQUIRED");
  const holdMinutesRemaining = Math.floor((activeHold.expiresAt.getTime() - now.getTime()) / 60_000) - 1;
  const configuredValidity = settings?.bookingLinkValidityMinutes ?? 4320;
  const linkValidityMinutes = Math.min(Math.max(5, configuredValidity), holdMinutesRemaining);
  if (linkValidityMinutes < 5) throw new Error("HOLD_EXTENSION_REQUIRED");
  const expiresAt = new Date(now.getTime() + linkValidityMinutes * 60_000);
  const baseUrl = process.env.APP_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.NODE_ENV === "production" ? null : "http://localhost:3000");
  if (!baseUrl) throw new Error("APP_BASE_URL_NOT_CONFIGURED");
  const linkUrl = new URL(`/c/${rawToken}`, baseUrl).toString();

  const link = await prisma.$transaction(async (tx) => {
    await tx.customerLink.updateMany({
      where: { offerId: offer.id, purpose: "BOOKING", revokedAt: null, useCount: 0 },
      data: { revokedAt: now },
    });
    const created = await tx.customerLink.create({
      data: {
        offerId: offer.id,
        costSheetId: costSheet.id,
        purpose: "BOOKING",
        tokenHash,
        expiresAt,
        maxUses: 1,
        createdById: input.staff.id,
      },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: {
        projectId: offer.projectId,
        actorId: input.staff.id,
        action: "BOOKING_LINK_CREATED",
        entityType: "CustomerLink",
        entityId: created.id,
        after: { offerId: offer.id, costSheetId: costSheet.id, expiresAt: expiresAt.toISOString(), purpose: "BOOKING" },
      },
    });
    return created;
  });

  let emailSent = false;
  if (offer.customer.email) {
    try {
      const { sendBookingLinkEmail } = await import("@/src/lib/booking-link-email");
      const result = await sendBookingLinkEmail({
        to: offer.customer.email,
        customerName: offer.customer.fullName,
        projectName: offer.project.name,
        offerNumber: offer.offerNumber,
        linkUrl,
        expiresAt,
      });
      emailSent = result.sent;
    } catch (error) {
      console.error("Booking link created, but email delivery failed:", error);
    }
  }

  return { id: link.id, linkUrl, expiresAt, emailSent, customerEmail: offer.customer.email };
}
