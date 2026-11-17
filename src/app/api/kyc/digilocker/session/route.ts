import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { createDigilockerSession } from "@/src/lib/kyc/sandbox-digilocker";
import { getSandboxApiKey, getSandboxDigilockerLogoUrl } from "@/src/lib/kyc/sandbox-auth";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { token?: string };
    const token = body.token?.trim() ?? "";
    if (!/^[a-f0-9]{64}$/.test(token)) {
      return NextResponse.json({ error: "Invalid KYC link." }, { status: 400 });
    }

    const eoi = await prisma.eOI.findUnique({
      where: { customerFormToken: token },
      select: {
        id: true,
        status: true,
        kycCase: { select: { id: true, status: true, verifications: { select: { id: true, type: true, status: true } } } },
      },
    });

    if (!eoi || eoi.status !== "KYC_PENDING" || !eoi.kycCase || eoi.kycCase.status === "COMPLETED") {
      return NextResponse.json({ error: "KYC is not currently available for this EOI." }, { status: 409 });
    }

    const aadhaar = eoi.kycCase.verifications.find((item) => item.type === "AADHAAR");
    if (!aadhaar || aadhaar.status === "VERIFIED") {
      return NextResponse.json({ error: "Aadhaar verification is already complete or unavailable." }, { status: 409 });
    }

    // Sandbox requires a publicly accessible HTTPS logo URL in the Web SDK options.
    // Validate configuration before creating a provider session to avoid orphan sessions.
    const logoUrl = getSandboxDigilockerLogoUrl();
    const created = await createDigilockerSession();
    const attemptNumber = await prisma.kycAttempt.count({ where: { verificationId: aadhaar.id } }) + 1;

    await prisma.kycCase.update({
      where: { id: eoi.kycCase.id },
      data: { status: "IN_PROGRESS" },
    });

    await prisma.kycVerification.update({
      where: { id: aadhaar.id },
      data: {
        status: "IN_PROGRESS",
        provider: "SANDBOX_DIGILOCKER",
        providerTransactionId: created.sessionId,
        failureReason: null,
        attempts: {
          create: {
            attemptNumber,
            providerTransactionId: created.transactionId,
            status: "IN_PROGRESS",
          },
        },
      },
    });

    return NextResponse.json({
      sessionId: created.sessionId,
      apiKey: getSandboxApiKey(),
      logoUrl,
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("SANDBOX_DIGILOCKER_LOGO_URL")) {
      console.error("DigiLocker logo URL configuration is missing or invalid.");
      return NextResponse.json(
        { error: "DigiLocker is not fully configured yet. Please contact the sales team." },
        { status: 503 },
      );
    }

    console.error("DigiLocker session route failed:", error);
    return NextResponse.json({ error: "Could not start DigiLocker. Please try again." }, { status: 502 });
  }
}
