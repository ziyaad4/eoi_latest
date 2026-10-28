"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ApprovalRequestType } from "../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";

const amountPattern = /^\d{1,10}(?:\.\d{1,2})?$/;

export async function submitApprovalRequest(formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff || !can(staff.role, "approval:request")) {
    throw new Error("You do not have permission to request approval.");
  }

  const type = formData.get("type");
  const title = formData.get("title");
  const details = formData.get("details");
  const amount = formData.get("requestedAmount");
  const context = formData.get("context");

  if (
    typeof type !== "string" || !Object.values(ApprovalRequestType).includes(type as ApprovalRequestType) ||
    typeof title !== "string" || !title.trim() || title.trim().length > 191 ||
    typeof details !== "string" || !details.trim() || details.trim().length > 5000 ||
    (amount !== null && (typeof amount !== "string" || (amount !== "" && !amountPattern.test(amount)))) ||
    typeof context !== "string"
  ) {
    redirect("/sales/approvals?error=invalid-request");
  }

  const [contextType, contextId] = context ? context.split(":", 2) : ["", ""];
  if (context && (!contextId || !["enquiry", "eoi"].includes(contextType))) {
    redirect("/sales/approvals?error=invalid-context");
  }
  const cleanEnquiryId = contextType === "enquiry" ? contextId : null;
  const cleanEoiId = contextType === "eoi" ? contextId : null;
  const requestedAmount = typeof amount === "string" && amount ? amount : null;

  if (requestedAmount && Number(requestedAmount) <= 0) {
    redirect("/sales/approvals?error=invalid-request");
  }

  if (cleanEnquiryId) {
    const enquiry = await prisma.enquiry.findUnique({
      where: { id: cleanEnquiryId },
      select: { assignedStaffId: true },
    });
    if (!enquiry || (!can(staff.role, "enquiry:read:team") && enquiry.assignedStaffId !== staff.id)) {
      redirect("/sales/approvals?error=invalid-context");
    }
  }

  if (cleanEoiId) {
    const eoi = await prisma.eOI.findUnique({
      where: { id: cleanEoiId },
      select: { createdById: true },
    });
    if (!eoi || (!can(staff.role, "eoi:read:team") && eoi.createdById !== staff.id)) {
      redirect("/sales/approvals?error=invalid-context");
    }
  }

  await prisma.approvalRequest.create({
    data: {
      requestedById: staff.id,
      type: type as ApprovalRequestType,
      title: title.trim(),
      details: details.trim(),
      requestedAmount,
      enquiryId: cleanEnquiryId,
      eoiId: cleanEoiId,
    },
  });

  revalidatePath("/sales/approvals");
  revalidatePath("/sales/manager/approvals");
  revalidatePath("/sales/manager");
  redirect("/sales/approvals?success=request-submitted");
}
