import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { processSalesforceSyncBatch } from "@/src/lib/integrations/salesforce/sync-processor";
import { getDigilockerSessionStatus, hasVerifiedAadhaarDocument } from "@/src/lib/kyc/sandbox-digilocker";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { token?: string; sessionId?: string };
    const token = body.token?.trim() ?? "";
    const sessionId = body.sessionId?.trim() ?? "";

    if (!/^[a-f0-9]{64}$/.test(token) || !/^[a-f0-9-]{36}$/.test(sessionId)) {
      return NextResponse.json({ error: "Invalid KYC session." }, { status: 400 });
    }

    const eoi = await prisma.eOI.findUnique({
      where: { customerFormToken: token },
      select: {
        id: true,
        status: true,
        customerId: true,
        kycCase: { select: { id: true, verifications: { select: { id: true, type: true, status: true, providerTransactionId: true } } } },
      },
    });

    if (!eoi || eoi.status !== "KYC_PENDING" || !eoi.kycCase) {
      return NextResponse.json({ error: "KYC is not currently available." }, { status: 409 });
    }

    const aadhaar = eoi.kycCase.verifications.find((item) => item.type === "AADHAAR");
    if (!aadhaar || aadhaar.providerTransactionId !== sessionId) {
      return NextResponse.json({ error: "This DigiLocker session does not belong to the current KYC request." }, { status: 403 });
    }

    const session = await getDigilockerSessionStatus(sessionId);
    if (["failed", "failure", "cancelled", "canceled", "expired"].includes(session.status)) {
      return NextResponse.json({ error: "DigiLocker session was not completed. Please start again." }, { status: 422 });
    }

    // Sandbox's status endpoint documents the initial "created" state but does
    // not publish a complete terminal-state enum. The consent-gated document
    // endpoint is therefore the final server-side proof of completion.
    const document = await hasVerifiedAadhaarDocument(sessionId);
    if (!document.verified) {
      return NextResponse.json({ error: "DigiLocker did not return a UIDAI-issued Aadhaar document. Please retry or contact support." }, { status: 422 });
    }

    await prisma.kycVerification.update({
      where: { id: aadhaar.id },
      data: { status: "VERIFIED", verifiedAt: new Date(), failureReason: null },
    });
    const latestAttempt = await prisma.kycAttempt.findFirst({
      where: { verificationId: aadhaar.id, status: "IN_PROGRESS" },
      orderBy: { attemptNumber: "desc" },
      select: { id: true },
    });
    if (latestAttempt) {
      await prisma.kycAttempt.update({
        where: { id: latestAttempt.id },
        data: { status: "VERIFIED", providerTransactionId: document.transactionId },
      });
    }

    const pan = eoi.kycCase.verifications.find((item) => item.type === "PAN");
    if (pan?.status === "VERIFIED") {
      const kycCaseId = eoi.kycCase.id; await prisma.$transaction(async (tx) => {
        await tx.kycCase.update({ where: { id: kycCaseId }, data: { status: "COMPLETED", completedAt: new Date() } });
        await tx.eOI.update({ where: { id: eoi.id }, data: { status: "ALLOTMENT_PENDING" } });
        await enqueueSalesforceSync(tx, "CONTACT", eoi.customerId);
        await enqueueSalesforceSync(tx, "EOI", eoi.id);
      });
      void processSalesforceSyncBatch(10).catch(() => {});
      return NextResponse.json({ success: true, completed: true, message: "Both PAN and Aadhaar have been verified." });
    }

    return NextResponse.json({ success: true, completed: false, message: "Aadhaar verified. Complete PAN verification to finish KYC." });
  } catch (error) {
    console.error("DigiLocker completion route failed:", error);
    return NextResponse.json({ error: "Could not confirm DigiLocker verification. Please try again." }, { status: 502 });
  }
}
