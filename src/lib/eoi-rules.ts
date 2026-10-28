import type { StaffRole } from "../generated/prisma/client";
import { can } from "./permissions.ts";

type EoiCreationContext = {
  role: StaffRole;
  staffId: string;
  assignedStaffId: string | null;
  projectStatus: string;
  enquiryStatus: string;
  hasPositiveAmount: boolean;
};

export function getEoiCreationFailure(context: EoiCreationContext) {
  if (!can(context.role, "eoi:create")) {
    return { error: "You don't have permission to create an EOI.", status: 403 as const };
  }

  if (!can(context.role, "enquiry:read:team") && context.assignedStaffId !== context.staffId) {
    return { error: "You cannot create an EOI for this enquiry.", status: 403 as const };
  }

  if (context.projectStatus !== "ACTIVE") {
    return { error: "This project is not active.", status: 400 as const };
  }

  if (context.enquiryStatus === "CLOSED") {
    return { error: "A closed enquiry cannot be converted to an EOI.", status: 400 as const };
  }

  if (!context.hasPositiveAmount) {
    return { error: "Configure a valid EOI amount for this project first.", status: 400 as const };
  }

  return null;
}
