import { ApprovalRequestType } from "../generated/prisma/client";

export const approvalTypeLabels: Record<ApprovalRequestType, string> = {
  DISCOUNT: "Discount",
  EOI_CANCELLATION: "EOI cancellation",
  REFUND: "Refund",
  INVENTORY_HOLD: "Inventory hold",
  BOOKING_THRESHOLD: "Below-threshold booking",
  UNIT_RELEASE: "Failed payment unit release",
  MANAGEMENT_HOLD: "Management hold",
  OTHER: "Other",
};
