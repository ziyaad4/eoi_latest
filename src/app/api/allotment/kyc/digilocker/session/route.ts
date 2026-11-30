import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";

// Sandbox DigiLocker session calls are commented out below while mock KYC is used.
// import { createDigilockerSession } from "@/src/lib/kyc/sandbox-digilocker";
// import { getSandboxApiKey, getSandboxDigilockerLogoUrl } from "@/src/lib/kyc/sandbox-auth";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { token?: string; applicantId?: string };
    const token = body.token?.trim() ?? "";
    const applicantId = body.applicantId?.trim() ?? "";
    if (!/^[A-Za-z0-9_-]{32,100}$/.test(token) || !applicantId || applicantId.length > 191) {
      return NextResponse.json({ error: "Invalid booking KYC request." }, { status: 400 });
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
    const existing = await prisma.bookingApplicantKyc.findUnique({
      where: { applicantId_type: { applicantId, type: "AADHAAR" } },
      select: { id: true, status: true, attempts: true },
    });
    if (existing?.status === "VERIFIED") return NextResponse.json({ error: "Aadhaar is already verified." }, { status: 409 });

    // const logoUrl = getSandboxDigilockerLogoUrl();
    // const created = await createDigilockerSession();
    const mockSessionId = randomUUID();

    await prisma.bookingApplicantKyc.upsert({
      where: { applicantId_type: { applicantId, type: "AADHAAR" } },
      create: {
        applicantId,
        type: "AADHAAR",
        status: "IN_PROGRESS",
        provider: "MOCK_KYC",
        providerReference: mockSessionId,
        attempts: (existing?.attempts ?? 0) + 1,
        lastAttemptAt: now,
      },
      update: {
        status: "IN_PROGRESS",
        provider: "MOCK_KYC",
        providerReference: mockSessionId,
        failureReason: null,
        attempts: { increment: 1 },
        lastAttemptAt: now,
      },
    });
    return NextResponse.json({ sessionId: mockSessionId, mockKyc: true });
  } catch (error) {
    console.error("Booking applicant DigiLocker session failed:", error);
    return NextResponse.json({ error: "Could not start mock KYC verification. Please try again." }, { status: 502 });
  }
}
