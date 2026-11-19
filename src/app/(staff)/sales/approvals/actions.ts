"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ApprovalRequestType } from "../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../lib/prisma";

const amountPattern = /^\d{1,10}(?:\.\d{1,2})?$/;

export async function submitApprovalRequest(formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff) {
    throw new Error("You must be signed in to request approval.");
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

  let projectId: string | undefined;

  if (cleanEnquiryId) {
    const enquiry = await prisma.enquiry.findUnique({
      where: { id: cleanEnquiryId },
      select: { assignedStaffId: true, projectId: true },
    });
    if (!enquiry) redirect("/sales/approvals?error=invalid-context");

    const [canReadTeam, canReadOwn] = await Promise.all([
      hasEffectivePermission({
        staffId: staff.id,
        permission: "enquiry:read:team",
        projectId: enquiry.projectId,
      }),
      hasEffectivePermission({
        staffId: staff.id,
        permission: "enquiry:read:own",
        projectId: enquiry.projectId,
      }),
    ]);
    if (!canReadTeam && !(canReadOwn && enquiry.assignedStaffId === staff.id)) {
      redirect("/sales/approvals?error=invalid-context");
    }
    projectId = enquiry.projectId;
  }

  if (cleanEoiId) {
    const eoi = await prisma.eOI.findUnique({
      where: { id: cleanEoiId },
      select: { createdById: true, projectId: true },
    });
    if (!eoi) redirect("/sales/approvals?error=invalid-context");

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
      redirect("/sales/approvals?error=invalid-context");
    }
    projectId = eoi.projectId;
  }

  const canRequestApproval = await hasEffectivePermission({
    staffId: staff.id,
    permission: "approval:request",
    projectId,
  });
  if (!canRequestApproval) {
    throw new Error("You do not have permission to request approval.");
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
