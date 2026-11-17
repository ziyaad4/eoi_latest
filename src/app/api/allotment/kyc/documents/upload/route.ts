import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { storeAndScanKycFile } from "@/src/lib/allotment/kyc-storage";

const TYPES = new Set(["PAN", "AADHAAR", "PASSPORT", "OCI", "PAN_ACKNOWLEDGEMENT", "NRI_STATUS_PROOF", "INTERNATIONAL_ADDRESS_PROOF", "APPLICANT_PHOTO", "ADDRESS_PROOF", "OTHER"]);

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const token = String(form.get("token") ?? "");
    const applicantId = String(form.get("applicantId") ?? "");
    const documentType = String(form.get("documentType") ?? "");
    const file = form.get("file");
    if (!/^[A-Za-z0-9_-]{32,100}$/.test(token) || !applicantId || !TYPES.has(documentType) ||
        !(file instanceof File)) {
      return NextResponse.json({ error: "Choose a valid document to upload." }, { status: 400 });
    }

    const tokenHash = createHash("sha256").update(token).digest("hex");
    const now = new Date();
    const link = await prisma.customerLink.findUnique({
      where: { tokenHash },
      select: {
        id: true, offerId: true, purpose: true, expiresAt: true, revokedAt: true, useCount: true, maxUses: true,
        offer: { select: { bookingApplicants: { where: { id: applicantId }, select: { id: true } } } },
      },
    });
    if (!link || link.purpose !== "BOOKING" || link.revokedAt || link.expiresAt <= now ||
        link.useCount >= link.maxUses || !link.offer.bookingApplicants.length) {
      return NextResponse.json({ error: "This applicant upload link is unavailable." }, { status: 409 });
    }

    const stored = await storeAndScanKycFile(file);
    const originalName = file.name.replace(/[\\/\\\x00-\\x1F]/g, "_").slice(0, 191) || "document";
    const document = await prisma.kycDocument.create({
      data: {
        applicantId,
        documentType: documentType as import("@/src/generated/prisma/client").KycDocumentType,
        storageKey: stored.storageKey,
        originalName,
        mimeType: file.type,
        sizeBytes: file.size,
        checksumSha256: stored.checksumSha256,
        scanStatus: stored.scanStatus,
      },
      select: { id: true, documentType: true, scanStatus: true },
    });
    await prisma.auditLog.create({
      data: {
        projectId: (await prisma.offer.findUnique({ where: { id: link.offerId }, select: { projectId: true } }))!.projectId,
        action: "BOOKING_KYC_DOCUMENT_UPLOADED",
        entityType: "KycDocument",
        entityId: document.id,
        after: { applicantId, documentType, sizeBytes: file.size, checksumSha256: stored.checksumSha256, scanStatus: stored.scanStatus },
      },
    });
    return NextResponse.json({
      success: true,
      documentId: document.id,
      documentType: document.documentType,
      scanStatus: document.scanStatus,
      message: document.scanStatus === "CLEAN"
        ? "Document uploaded and passed malware scanning. It is ready for manual review."
        : "Document uploaded. It will remain pending until the configured security scan is completed.",
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const messages: Record<string, string> = {
      KYC_FILE_TYPE_NOT_ALLOWED: "Only PDF, JPG and PNG files are accepted.",
      KYC_FILE_SIZE_INVALID: "The file must be smaller than 10 MB.",
      KYC_STORAGE_AND_SCANNER_NOT_CONFIGURED: "Secure document storage and malware scanning are not configured. Please contact support.",
      KYC_STORAGE_ENDPOINT_MUST_USE_HTTPS: "Secure document storage must use HTTPS.",
      KYC_STORAGE_UPLOAD_FAILED: "The document could not be stored securely.",
      KYC_FILE_SCAN_FAILED: "The document security scan could not be completed.",
    };
    return NextResponse.json({ error: messages[code] ?? "Could not upload this document securely." }, { status: 503 });
  }
}
