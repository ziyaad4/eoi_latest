"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ApprovalRequestStatus, OfferStatus } from "../../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../../lib/current-staff";
import { can } from "../../../../../lib/permissions";
import { prisma } from "../../../../../lib/prisma";

export async function decideApprovalRequest(formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff || !can(staff.roles, "approval:decide")) {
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

  const now = new Date();
  const result = await prisma.$transaction(async tx => {
    const request = await tx.approvalRequest.findFirst({
      where: { id: requestId.trim(), status: ApprovalRequestStatus.PENDING, requestedById: { not: staff.id } },
      select: { id: true, offerId: true },
    });
    if (!request) return false;

    await tx.approvalRequest.update({
      where: { id: request.id },
      data: {
        status: decision,
        decisionNote: decisionNote.trim() || null,
        decidedById: staff.id,
        decidedAt: now,
      },
    });

    if (request.offerId) {
      const updatedOffer = await tx.offer.updateMany({
        where: { id: request.offerId, status: OfferStatus.PENDING_APPROVAL },
        data: decision === ApprovalRequestStatus.APPROVED
          ? { status: OfferStatus.APPROVED, approvedById: staff.id, approvedAt: now }
          : { status: OfferStatus.REJECTED },
      });
      if (updatedOffer.count !== 1) throw new Error("The linked offer is no longer awaiting approval.");
    }
    return true;
  });

  if (!result) redirect("/sales/manager/approvals?error=already-decided");

  revalidatePath("/sales/manager/approvals");
  revalidatePath("/sales/approvals");
  revalidatePath("/sales/manager");
  revalidatePath("/sales/eois");
  redirect(`/sales/manager/approvals?success=${decision.toLowerCase()}`);
}
