"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ApprovalRequestStatus } from "../../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { can } from "../../../../../lib/permissions";
import { prisma } from "../../../../../lib/prisma";

export async function decideApprovalRequest(formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff || !can(staff.role, "approval:decide")) {
    throw new Error("You do not have permission to decide approval requests.");
  }

  const requestId = formData.get("requestId");
  const decision = formData.get("decision");
  const decisionNote = formData.get("decisionNote");
  if (
    typeof requestId !== "string" || !requestId.trim() ||
    (decision !== ApprovalRequestStatus.APPROVED && decision !== ApprovalRequestStatus.REJECTED) ||
    typeof decisionNote !== "string" || decisionNote.trim().length > 5000 ||
    (decision === ApprovalRequestStatus.REJECTED && !decisionNote.trim())
  ) {
    redirect("/sales/manager/approvals?error=invalid-decision");
  }

  const result = await prisma.approvalRequest.updateMany({
    where: {
      id: requestId,
      status: ApprovalRequestStatus.PENDING,
      requestedById: { not: staff.id },
    },
    data: {
      status: decision,
      decisionNote: decisionNote.trim() || null,
      decidedById: staff.id,
      decidedAt: new Date(),
    },
  });

  if (result.count !== 1) {
    redirect("/sales/manager/approvals?error=already-decided");
  }

  revalidatePath("/sales/manager/approvals");
  revalidatePath("/sales/approvals");
  revalidatePath("/sales/manager");
  redirect(`/sales/manager/approvals?success=${decision.toLowerCase()}`);
}
