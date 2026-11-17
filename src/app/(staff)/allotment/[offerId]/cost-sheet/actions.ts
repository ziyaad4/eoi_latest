"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { createOfferCostSheet } from "@/src/lib/allotment/cost-sheet";
import { createBookingLink } from "@/src/lib/allotment/customer-link";

export async function createCostSheetAction(offerId: string, formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  const discountIds = formData.getAll("discountIds").filter((value): value is string => typeof value === "string");
  const promoCode = formData.get("promoCode");
  const paymentPlanId = formData.get("paymentPlanId");
  const bookingPercent = Number(formData.get("bookingPercent") ?? 10);
  if (discountIds.length > 20 || (typeof promoCode === "string" && promoCode.length > 64)) {
    redirect(`/allotment/${offerId}/cost-sheet?error=invalid`);
  }

  try {
    const result = await createOfferCostSheet({
      staff,
      offerId,
      discountIds,
      promoCode: typeof promoCode === "string" && promoCode.trim() ? promoCode.trim() : undefined,
      paymentPlanId: typeof paymentPlanId === "string" && paymentPlanId ? paymentPlanId : undefined,
      bookingPercentBasisPoints: Math.round(bookingPercent * 100),
    });
    revalidatePath(`/allotment/${offerId}`);
    revalidatePath(`/allotment/${offerId}/cost-sheet`);
    const status = result.status === "PENDING_APPROVAL" ? "approval-pending" : "created";
    redirect(`/allotment/${offerId}/cost-sheet?success=${status}`);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("NEXT_REDIRECT")) throw error;
    const code = error instanceof Error ? error.message : "";
    const map: Record<string, string> = {
      UNIT_REQUIRED: "Select and hold a unit before preparing its cost sheet.",
      UNIT_PRICE_REQUIRED: "This unit has no configured price. Ask Admin to update the inventory price.",
      OFFER_CLOSED: "This offer is already closed.",
      FORBIDDEN: "You do not have permission to prepare cost sheets.",
      PROJECT_ACCESS_DENIED: "You do not have access to this project.",
      INVALID_DISCOUNT: "One or more selected discounts are no longer available.",
      INVALID_PAYMENT_PLAN: "The selected payment plan is no longer available.",
      PROMO_NOT_VALID: "That promo code is expired, inactive or fully redeemed.",
      INVALID_BOOKING_PERCENT: "Booking percentage must be between 0.01% and 100%.",
      PAYMENT_ALREADY_STARTED: "A payment has already started. Create a new offer revision through the approval workflow.",
      COST_SHEET_TOTAL_INVALID: "The cost sheet total must be greater than zero.",
      LEGAL_TERMS_NOT_CONFIGURED: "Legal must publish the booking terms before customer links can be issued.",
    };
    const message = map[code] ?? (code.startsWith("PROJECT_CHARGE_INVALID") ? "A project charge is incorrectly configured. Contact Admin." : "Could not prepare the cost sheet.");
    redirect(`/allotment/${offerId}/cost-sheet?error=${encodeURIComponent(message)}`);
  }
}

export async function createBookingLinkAction(offerId: string, costSheetId: string) {
  const staff = await getCurrentStaff();
  if (!staff) return { success: false, message: "Please sign in again." };
  try {
    const result = await createBookingLink({ staff, offerId, costSheetId });
    revalidatePath(`/allotment/${offerId}/cost-sheet`);
    return {
      success: true,
      linkUrl: result.linkUrl,
      emailSent: result.emailSent,
      customerEmail: result.customerEmail,
      expiresAt: result.expiresAt.toISOString(),
      message: result.emailSent ? "Booking link created and emailed to the customer." : "Booking link created. Copy it and share it securely with the customer.",
    };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const messages: Record<string, string> = {
      FORBIDDEN: "You do not have permission to create customer links.",
      PROJECT_ACCESS_DENIED: "You do not have access to this project.",
      OFFER_NOT_FOUND: "Offer not found.",
      COST_SHEET_NOT_APPROVED: "The cost sheet must be approved before a booking link can be issued.",
      HOLD_EXTENSION_REQUIRED: "The unit hold must cover the full booking-link validity. Request an extended hold and wait for Site Head or RSH approval.",
      LEGAL_TERMS_NOT_CONFIGURED: "Legal must publish the booking terms before customer links can be issued.",
      APP_BASE_URL_NOT_CONFIGURED: "APP_BASE_URL must be configured before issuing customer links.",
    };
    return { success: false, message: messages[code] ?? "Could not create the booking link." };
  }
}
