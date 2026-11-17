import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { createDigilockerSession } from "@/src/lib/kyc/sandbox-digilocker";
import { getSandboxApiKey, getSandboxDigilockerLogoUrl } from "@/src/lib/kyc/sandbox-auth";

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
    if ((existing?.attempts ?? 0) >= 5) return NextResponse.json({ error: "Maximum DigiLocker attempts reached. Contact your Sales Manager." }, { status: 429 });

    const logoUrl = getSandboxDigilockerLogoUrl();
    const created = await createDigilockerSession();
    await prisma.bookingApplicantKyc.upsert({
      where: { applicantId_type: { applicantId, type: "AADHAAR" } },
      create: {
        applicantId, type: "AADHAAR", status: "IN_PROGRESS", provider: "SANDBOX_DIGILOCKER",
        providerReference: created.sessionId, attempts: 1, lastAttemptAt: now,
      },
      update: {
        status: "IN_PROGRESS", provider: "SANDBOX_DIGILOCKER",
        providerReference: created.sessionId, failureReason: null,
        attempts: { increment: 1 }, lastAttemptAt: now,
      },
    });
    return NextResponse.json({ sessionId: created.sessionId, apiKey: getSandboxApiKey(), logoUrl });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("SANDBOX_DIGILOCKER_LOGO_URL")) {
      return NextResponse.json({ error: "DigiLocker is not fully configured yet. Please contact the sales team." }, { status: 503 });
    }
    console.error("Booking applicant DigiLocker session failed:", error);
    return NextResponse.json({ error: "Could not start DigiLocker. Please try again." }, { status: 502 });
  }
}
