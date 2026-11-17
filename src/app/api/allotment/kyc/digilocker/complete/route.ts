import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { getDigilockerSessionStatus, hasVerifiedAadhaarDocument } from "@/src/lib/kyc/sandbox-digilocker";
import { markOfferKycCompleteIfReady } from "@/src/lib/allotment/customer-booking";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { token?: string; applicantId?: string; sessionId?: string };
    const token = body.token?.trim() ?? "";
    const applicantId = body.applicantId?.trim() ?? "";
    const sessionId = body.sessionId?.trim() ?? "";
    if (!/^[A-Za-z0-9_-]{32,100}$/.test(token) || !applicantId || !/^[a-f0-9-]{36}$/.test(sessionId)) {
      return NextResponse.json({ error: "Invalid DigiLocker session." }, { status: 400 });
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
      return NextResponse.json({ error: "This applicant verification link is unavailable." }, { status: 409 });
    }
    const verification = await prisma.bookingApplicantKyc.findUnique({
      where: { applicantId_type: { applicantId, type: "AADHAAR" } },
      select: { id: true, providerReference: true, status: true },
    });
    if (!verification || verification.providerReference !== sessionId || verification.status !== "IN_PROGRESS") {
      return NextResponse.json({ error: "This DigiLocker session does not belong to the current applicant." }, { status: 403 });
    }
    const session = await getDigilockerSessionStatus(sessionId);
    if (["failed", "failure", "cancelled", "canceled", "expired"].includes(session.status)) {
      await prisma.bookingApplicantKyc.update({
        where: { id: verification.id },
        data: { status: "FAILED", failureReason: "DIGILOCKER_SESSION_NOT_COMPLETED" },
      });
      return NextResponse.json({ error: "DigiLocker session was not completed. Please start again." }, { status: 422 });
    }
    const document = await hasVerifiedAadhaarDocument(sessionId);
    if (!document.verified) {
      return NextResponse.json({ error: "DigiLocker did not return a UIDAI-issued Aadhaar document. Please retry or contact support." }, { status: 422 });
    }
    await prisma.bookingApplicantKyc.update({
      where: { id: verification.id },
      data: { status: "VERIFIED", verifiedAt: now, failureReason: null, provider: "SANDBOX_DIGILOCKER" },
    });
    await prisma.auditLog.create({
      data: {
        projectId: (await prisma.offer.findUnique({ where: { id: link.offerId }, select: { projectId: true } }))!.projectId,
        action: "BOOKING_APPLICANT_AADHAAR_VERIFIED",
        entityType: "BookingApplicant",
        entityId: applicantId,
        after: { verificationType: "AADHAAR", providerReference: document.transactionId },
      },
    });
    const allVerified = await markOfferKycCompleteIfReady(link.offerId);
    return NextResponse.json({ success: true, allVerified, message: "Aadhaar verified successfully." });
  } catch (error) {
    console.error("Booking applicant DigiLocker completion failed:", error);
    return NextResponse.json({ error: "Could not confirm DigiLocker verification. Please try again." }, { status: 502 });
  }
}
