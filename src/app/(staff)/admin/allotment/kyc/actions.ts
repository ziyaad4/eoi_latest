"use server";

import { revalidatePath } from "next/cache";
import type { KycDocumentType } from "@/src/generated/prisma/client";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { requireProjectPermission } from "@/src/lib/allotment/policy";
import { prisma } from "@/src/lib/prisma";
import { markOfferKycCompleteIfReady } from "@/src/lib/allotment/customer-booking";

async function getDocument(documentId: string) {
  return prisma.kycDocument.findUnique({
    where: { id: documentId },
    select: {
      id: true, applicantId: true, documentType: true, scanStatus: true,
      applicant: { select: { fullName: true, offerId: true, offer: { select: { id: true, projectId: true, offerNumber: true } } } },
    },
  });
}

export async function markKycDocumentCleanAction(documentId: string, formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff || !["SITE_HEAD", "RSH", "ADMIN"].includes(staff.role)) throw new Error("FORBIDDEN");
  if (process.env.NODE_ENV === "production") throw new Error("AUTOMATED_SCAN_REQUIRED");
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (!note) throw new Error("REVIEW_NOTE_REQUIRED");
  const document = await getDocument(documentId);
  if (!document) throw new Error("DOCUMENT_NOT_FOUND");
  await requireProjectPermission(staff, document.applicant.offer.projectId, "kyc:manual:review");
  const updated = await prisma.kycDocument.updateMany({
    where: { id: documentId, scanStatus: "PENDING" },
    data: { scanStatus: "CLEAN" },
  });
  if (updated.count !== 1) throw new Error("DOCUMENT_ALREADY_REVIEWED");
  await prisma.auditLog.create({
    data: {
      projectId: document.applicant.offer.projectId,
      actorId: staff.id,
      action: "KYC_DOCUMENT_MANUALLY_CLEARED",
      entityType: "KycDocument",
      entityId: documentId,
      after: { applicantId: document.applicantId, documentType: document.documentType, note },
    },
  });
  revalidatePath("/admin/allotment/kyc");
}

export async function verifyApplicantKycFromDocumentAction(documentId: string, formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff || !["SITE_HEAD", "RSH", "ADMIN"].includes(staff.role)) throw new Error("FORBIDDEN");
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  const last4 = String(formData.get("last4") ?? "").trim().slice(-4);
  if (!note) throw new Error("REVIEW_NOTE_REQUIRED");
  const document = await getDocument(documentId);
  if (!document || document.scanStatus !== "CLEAN") throw new Error("DOCUMENT_NOT_CLEAN");
  const reviewableTypes: KycDocumentType[] = ["PAN", "AADHAAR", "PASSPORT", "OCI", "PAN_ACKNOWLEDGEMENT", "NRI_STATUS_PROOF", "INTERNATIONAL_ADDRESS_PROOF"];
  if (!reviewableTypes.includes(document.documentType)) throw new Error("DOCUMENT_TYPE_NOT_KYC");
  await requireProjectPermission(staff, document.applicant.offer.projectId, "kyc:manual:review");
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.bookingApplicantKyc.upsert({
      where: { applicantId_type: { applicantId: document.applicantId, type: document.documentType } },
      create: {
        applicantId: document.applicantId,
        type: document.documentType,
        status: "VERIFIED",
        provider: "MANUAL_REVIEW",
        providerReference: document.id,
        verifiedAt: now,
        failureReason: null,
        attempts: 1,
        lastAttemptAt: now,
      },
      update: {
        status: "VERIFIED",
        provider: "MANUAL_REVIEW",
        providerReference: document.id,
        verifiedAt: now,
        failureReason: null,
        attempts: { increment: 1 },
        lastAttemptAt: now,
      },
    });
    if (document.documentType === "PAN" && /^[A-Z0-9]{4}$/.test(last4)) {
      await tx.bookingApplicant.update({ where: { id: document.applicantId }, data: { panLast4: last4 } });
    }
    if (document.documentType === "PASSPORT" || document.documentType === "OCI") {
      await tx.bookingApplicant.update({ where: { id: document.applicantId }, data: { passportStatus: "VERIFIED" } });
    }
    await tx.auditLog.create({
      data: {
        projectId: document.applicant.offer.projectId,
        actorId: staff.id,
        action: "BOOKING_APPLICANT_KYC_MANUALLY_VERIFIED",
        entityType: "BookingApplicant",
        entityId: document.applicantId,
        after: { documentId, documentType: document.documentType, reviewerNote: note },
      },
    });
  });
  await markOfferKycCompleteIfReady(document.applicant.offer.id);
  revalidatePath("/admin/allotment/kyc");
}

export async function approveEoiKycNameReviewAction(kycCaseId: string, formData: FormData) {
  const staff = await getCurrentStaff();
  if (!staff || !["SITE_HEAD", "RSH", "ADMIN"].includes(staff.role)) throw new Error("FORBIDDEN");
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (!note) throw new Error("REVIEW_NOTE_REQUIRED");
  const kycCase = await prisma.kycCase.findUnique({ where: { id: kycCaseId }, select: {
    id: true, status: true, eoi: { select: { id: true, projectId: true, status: true, eoiNumber: true, customer: { select: { fullName: true } } } },
    verifications: { select: { type: true, status: true, verifiedName: true } },
  } });
  if (!kycCase || kycCase.status !== "REVIEW_REQUIRED" || kycCase.eoi.status !== "KYC_PENDING") throw new Error("KYC_CASE_NOT_REVIEWABLE");
  await requireProjectPermission(staff, kycCase.eoi.projectId, "kyc:manual:review");
  if (!kycCase.verifications.every(v => v.status === "VERIFIED")) throw new Error("DOCUMENT_VERIFICATIONS_INCOMPLETE");
  const now = new Date();
  await prisma.$transaction(async tx => {
    const updated = await tx.kycCase.updateMany({ where: { id: kycCase.id, status: "REVIEW_REQUIRED" }, data: { status: "COMPLETED", completedAt: now } });
    if (updated.count !== 1) throw new Error("KYC_CASE_ALREADY_REVIEWED");
    await tx.eOI.update({ where: { id: kycCase.eoi.id }, data: { status: "ALLOTMENT_PENDING" } });
    await tx.auditLog.create({ data: {
      projectId: kycCase.eoi.projectId, actorId: staff.id, action: "EOI_KYC_NAME_RECONCILIATION_MANUALLY_APPROVED",
      entityType: "KycCase", entityId: kycCase.id,
      after: { eoiNumber: kycCase.eoi.eoiNumber, eoiName: kycCase.eoi.customer.fullName, reviewerNote: note, approvedAt: now },
    } });
  });
  revalidatePath("/admin/allotment/kyc");
}
