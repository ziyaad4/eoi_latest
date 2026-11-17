"use server";

import { headers } from "next/headers";
import { sendBookingOtp, verifyBookingOtp, saveBookingApplicants } from "@/src/lib/allotment/customer-booking";

function errorMessage(error: unknown) {
  const code = error instanceof Error ? error.message : "";
  const messages: Record<string, string> = {
    BOOKING_LINK_INVALID: "This booking link is invalid or has expired. Please contact your Sales Manager.",
    OTP_RATE_LIMITED: "Too many OTP requests. Please wait 15 minutes before trying again.",
    OTP_EXPIRED: "Your OTP has expired. Request a new code.",
    OTP_INVALID: "The OTP is incorrect. Check the code and try again.",
    CUSTOMER_OTP_PROVIDER_NOT_CONFIGURED: "Customer OTP delivery is not configured. Please contact the Sales Manager.",
    CUSTOMER_OTP_SECRET_NOT_CONFIGURED: "Customer OTP security is not configured. Please contact support.",
    CUSTOMER_OTP_DELIVERY_FAILED: "We could not send the OTP. Please try again later.",
    CUSTOMER_OTP_PROVIDER_MUST_USE_HTTPS: "Secure OTP delivery is not configured.",
    CONSENT_REQUIRED: "Please accept the cost sheet and booking terms to continue.",
    INVALID_APPLICANTS: "Add at least one and no more than four applicants.",
    PRIMARY_APPLICANT_REQUIRED: "Exactly one primary applicant is required.",
    INVALID_APPLICANT_DETAILS: "Check the applicant name and mobile number.",
    INVALID_APPLICANT_DOB: "Enter a valid date of birth for each applicant.",
    INVALID_APPLICANT_EMAIL: "Enter a valid email address.",
    APPLICANT_RELATIONSHIP_REQUIRED: "Select the relationship for every co-applicant.",
    INVALID_CHILDREN_COUNT: "Enter a valid number of children.",
    INVALID_ANNIVERSARY_DATE: "Enter a valid anniversary date.",
    BOOKING_PII_ENCRYPTION_KEY_NOT_CONFIGURED: "Secure passport data storage is not configured. Please contact support.",
    NRI_PASSPORT_OR_OCI_REQUIRED: "Enter a passport number or OCI number for each NRI applicant.",
    VERIFIED_EOI_CONTACT_REQUIRED: "Keep exactly one OTP-verified EOI contact in the applicant list.",
    OTP_TAGGED_APPLICANT_CANNOT_BE_REMOVED: "The OTP-tagged EOI contact cannot be removed from the booking.",
    OTP_VERIFICATION_REQUIRED: "Verify your mobile number before continuing.",
    APPLICANTS_WITH_DOCUMENTS_CANNOT_BE_REMOVED: "An applicant with uploaded KYC documents cannot be removed.",
    LEGAL_TERMS_NOT_CONFIGURED: "The approved booking terms are not available. Please contact the Sales Manager.",
  };
  return messages[code] ?? "We could not complete this step. Please try again.";
}

export async function sendCustomerBookingOtpAction(token: string) {
  try {
    const requestHeaders = await headers();
    const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
    await sendBookingOtp({ token, ipAddress: forwarded || requestHeaders.get("x-real-ip") || "unknown" });
    return { success: true, message: "A verification code has been sent to your registered mobile number." };
  } catch (error) {
    return { success: false, message: errorMessage(error) };
  }
}

export async function verifyCustomerBookingOtpAction(token: string, code: string) {
  try {
    const result = await verifyBookingOtp({ token, code });
    return { success: true, challengeId: result.challengeId, message: "Mobile number verified successfully." };
  } catch (error) {
    return { success: false, message: errorMessage(error) };
  }
}

export async function saveCustomerApplicantsAction(input: {
  token: string;
  challengeId: string;
  applicants: Array<{
    id?: string;
    fullName: string;
    mobileNumber: string;
    email?: string;
    relationship?: string;
    dateOfBirth: string;
    address?: string;
    pinCode?: string;
    city?: string;
    state?: string;
    residenceType?: string;
    fatherOrSpouseName?: string;
    profession?: string;
    designation?: string;
    companyName?: string;
    industry?: string;
    alternativeNumber?: string;
    alternativeEmail?: string;
    permanentAddress?: string;
    correspondenceAddress?: string;
    internationalCorrespondenceAddress?: string;
    maritalStatus?: string;
    anniversaryDate?: string;
    childrenCount?: string;
    ethnicity?: string;
    nationality?: string;
    poaHolderName?: string;
    passportNumber?: string;
    ociNumber?: string;
    isPrimary: boolean;
    isVerifiedContact: boolean;
  }>;
  acceptCostSheet: boolean;
  acceptTerms: boolean;
}) {
  try {
    const requestHeaders = await headers();
    const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
    await saveBookingApplicants({
      ...input,
      ipAddress: forwarded || requestHeaders.get("x-real-ip") || "unknown",
      userAgent: requestHeaders.get("user-agent") || "unknown",
    });
    return { success: true, message: "Applicant details and consent have been saved." };
  } catch (error) {
    return { success: false, message: errorMessage(error) };
  }
}
