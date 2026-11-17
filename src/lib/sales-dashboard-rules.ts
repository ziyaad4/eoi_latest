export type EnquiryWorkflowInput = {
  walkInStatus: string | null;
  mobileVerified: boolean;
  lastOtpTaggedAt: Date | null;
  customerSourceType: string | null;
  projectStatus: string;
  hasPositiveEoiAmount: boolean;
};

export type EnquiryWorkflowState =
  | "WALK_IN_PENDING"
  | "OTP_TAGGING_PENDING"
  | "SOURCE_DETAILS_PENDING"
  | "PROJECT_NOT_READY"
  | "EOI_READY";

export function getEnquiryWorkflowState(
  input: EnquiryWorkflowInput,
): EnquiryWorkflowState {
  if (!input.mobileVerified || !input.lastOtpTaggedAt) return "OTP_TAGGING_PENDING";
  if (!input.customerSourceType) return "SOURCE_DETAILS_PENDING";
  if (input.walkInStatus !== "COMPLETED") return "WALK_IN_PENDING";
  if (input.projectStatus !== "ACTIVE" || !input.hasPositiveEoiAmount) {
    return "PROJECT_NOT_READY";
  }
  return "EOI_READY";
}

export type PaymentWorkflowInput = {
  instrumentType: string | null;
  paymentLink: string | null;
  paymentStatus: string | null;
};

export type PaymentWorkflowState =
  | "PAYMENT_REALIZED"
  | "AWAITING_FINANCE"
  | "ONLINE_PAYMENT_PENDING"
  | "PAYMENT_SETUP_PENDING";

export function getPaymentWorkflowState(
  input: PaymentWorkflowInput,
): PaymentWorkflowState {
  // Finance realization is authoritative. Check it before instrumentType,
  // because a realized cheque/DD retains its instrument details.
  if (input.paymentStatus === "PAID") return "PAYMENT_REALIZED";
  if (input.instrumentType) return "AWAITING_FINANCE";
  if (input.paymentLink && (input.paymentStatus === "LINK_CREATED" || input.paymentStatus === "PENDING")) {
    return "ONLINE_PAYMENT_PENDING";
  }
  return "PAYMENT_SETUP_PENDING";
}
