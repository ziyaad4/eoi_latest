import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { markOfferKycCompleteIfReady } from "@/src/lib/allotment/customer-booking";

// Sandbox KYC calls are commented out below while mock KYC is used for local flow testing.
// import { verifyPan } from "@/src/lib/kyc/sandbox-pan";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { token?: string; applicantId?: string; pan?: string; consent?: boolean };
    const token = body.token?.trim() ?? "";
    const applicantId = body.applicantId?.trim() ?? "";
    const pan = body.pan?.trim().toUpperCase() ?? "";
    if (!/^[A-Za-z0-9_-]{32,100}$/.test(token) || !applicantId || applicantId.length > 191 ||
        !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan) || body.consent !== true) {
      return NextResponse.json({ error: "Enter a valid PAN and provide consent." }, { status: 400 });
    }

    const tokenHash = createHash("sha256").update(token).digest("hex");
    const now = new Date();
    const link = await prisma.customerLink.findUnique({
      where: { tokenHash },
      select: {
        id: true, offerId: true, purpose: true, expiresAt: true, revokedAt: true, useCount: true, maxUses: true,
        offer: {
          select: {
            id: true,
            projectId: true,
            bookingApplicants: { where: { id: applicantId }, select: { id: true, fullName: true, dateOfBirth: true, panLast4: true } },
          },
        },
      },
    });
    const applicant = link?.offer.bookingApplicants[0];
    if (!link || link.purpose !== "BOOKING" || link.revokedAt || link.expiresAt <= now ||
        link.useCount >= link.maxUses || !applicant || !applicant.dateOfBirth) {
      return NextResponse.json({ error: "This applicant verification link is unavailable." }, { status: 409 });
    }

    const existing = await prisma.bookingApplicantKyc.findUnique({
      where: { applicantId_type: { applicantId, type: "PAN" } },
      select: { id: true, status: true, attempts: true },
    });
    if (existing?.status === "VERIFIED") {
      const allVerified = await markOfferKycCompleteIfReady(link.offerId);
      return NextResponse.json({ success: true, alreadyVerified: true, allVerified, message: "PAN verified successfully." });
    }

    // const result = await verifyPan({ pan, name: applicant.fullName, dateOfBirth: applicant.dateOfBirth });
    const mockTransactionId = `MOCK-PAN-${randomUUID().slice(0, 8).toUpperCase()}`;

    await prisma.$transaction(async (tx) => {
      await tx.bookingApplicantKyc.upsert({
        where: { applicantId_type: { applicantId, type: "PAN" } },
        create: {
          applicantId,
          type: "PAN",
          status: "VERIFIED",
          provider: "MOCK_KYC",
          providerReference: mockTransactionId,
          verifiedAt: now,
          failureReason: null,
          attempts: (existing?.attempts ?? 0) + 1,
          lastAttemptAt: now,
        },
        update: {
          status: "VERIFIED",
          provider: "MOCK_KYC",
          providerReference: mockTransactionId,
          verifiedAt: now,
          failureReason: null,
          attempts: { increment: 1 },
          lastAttemptAt: now,
        },
      });
      await tx.bookingApplicant.update({
        where: { id: applicantId },
        data: { panLast4: pan.slice(-4) },
      });
      await tx.auditLog.create({
        data: {
          projectId: link.offer.projectId,
          action: "BOOKING_APPLICANT_PAN_VERIFIED",
          entityType: "BookingApplicant",
          entityId: applicantId,
          after: { verificationType: "PAN", verified: true, provider: "MOCK_KYC", providerReference: mockTransactionId },
        },
      });
    });

    const allVerified = await markOfferKycCompleteIfReady(link.offerId);

    return NextResponse.json({
      success: true,
      allVerified,
      message: "PAN verified successfully (Mock KYC).",
    });
  } catch (error) {
    console.error("Booking applicant PAN verification failed:", error);
    return NextResponse.json({ error: "PAN verification is temporarily unavailable." }, { status: 502 });
  }
}
