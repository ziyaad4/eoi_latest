import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { verifyPan } from "@/src/lib/kyc/sandbox-pan";
import { markOfferKycCompleteIfReady } from "@/src/lib/allotment/customer-booking";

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
        offer: { select: { id: true, bookingApplicants: { where: { id: applicantId }, select: { id: true, fullName: true, dateOfBirth: true, panLast4: true } } } },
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
    if (existing?.status === "VERIFIED") return NextResponse.json({ success: true, alreadyVerified: true });
    if ((existing?.attempts ?? 0) >= 5) return NextResponse.json({ error: "Maximum PAN verification attempts reached. Contact your Sales Manager." }, { status: 429 });

    const result = await verifyPan({ pan, name: applicant.fullName, dateOfBirth: applicant.dateOfBirth });
    const failureMessage = result.verified ? null
      : result.reason === "NAME_MISMATCH" ? "The name does not match the PAN record."
      : result.reason === "DOB_MISMATCH" ? "The date of birth does not match the PAN record."
      : result.reason === "NAME_AND_DOB_MISMATCH" ? "The name and date of birth do not match the PAN record."
      : result.reason === "PAN_INVALID" ? "The PAN number could not be validated."
      : "PAN verification is temporarily unavailable. Please try again later.";

    await prisma.$transaction(async (tx) => {
      await tx.bookingApplicantKyc.upsert({
        where: { applicantId_type: { applicantId, type: "PAN" } },
        create: {
          applicantId, type: "PAN", status: result.verified ? "VERIFIED" : "FAILED",
          provider: "SANDBOX", providerReference: result.transactionId,
          verifiedAt: result.verified ? now : null, failureReason: result.verified ? null : result.reason ?? "PAN_NOT_VERIFIED",
          attempts: 1, lastAttemptAt: now,
        },
        update: {
          status: result.verified ? "VERIFIED" : "FAILED",
          provider: "SANDBOX", providerReference: result.transactionId,
          verifiedAt: result.verified ? now : null, failureReason: result.verified ? null : result.reason ?? "PAN_NOT_VERIFIED",
          attempts: { increment: 1 }, lastAttemptAt: now,
        },
      });
      if (result.verified) {
        await tx.bookingApplicant.update({ where: { id: applicantId }, data: { panLast4: pan.slice(-4) } });
      }
      await tx.auditLog.create({
        data: {
          projectId: (await tx.offer.findUnique({ where: { id: link.offerId }, select: { projectId: true } }))!.projectId,
          action: result.verified ? "BOOKING_APPLICANT_PAN_VERIFIED" : "BOOKING_APPLICANT_PAN_FAILED",
          entityType: "BookingApplicant",
          entityId: applicantId,
          after: { verificationType: "PAN", verified: result.verified, providerReference: result.transactionId },
        },
      });
    });

    if (result.verified) await markOfferKycCompleteIfReady(link.offerId);

    return NextResponse.json({
      success: result.verified,
      message: failureMessage ?? "PAN verified successfully.",
    }, { status: result.reason === "PROVIDER_ERROR" ? 502 : 200 });
  } catch (error) {
    console.error("Booking applicant PAN verification failed:", error);
    return NextResponse.json({ error: "PAN verification is temporarily unavailable." }, { status: 502 });
  }
}
