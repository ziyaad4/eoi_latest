import { ApprovalRequestType } from "../generated/prisma/client";

export const approvalTypeLabels: Record<ApprovalRequestType, string> = {
  DISCOUNT: "Discount",
  EOI_CANCELLATION: "EOI cancellation",
  REFUND: "Refund",
  INVENTORY_HOLD: "Inventory hold",
  OTHER: "Other",
};
