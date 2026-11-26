import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { processSalesforceSyncBatch } from "@/src/lib/integrations/salesforce/sync-processor";
import { verifyPan } from "@/src/lib/kyc/sandbox-pan";

export async function POST(request: Request) {
  try {
    const body = await request.json() as { token?: string; pan?: string; consent?: boolean };
    const token = body.token?.trim() ?? "";
    const pan = body.pan?.trim().toUpperCase() ?? "";

    if (!/^[a-f0-9]{64}$/.test(token) || !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan) || body.consent !== true) {
      return NextResponse.json({ error: "Enter a valid PAN and provide consent." }, { status: 400 });
    }

    const eoi = await prisma.eOI.findUnique({
      where: { customerFormToken: token },
      select: {
        id: true,
        status: true,
        customerId: true,
        customer: { select: { fullName: true } },
        enquiry: { select: { walkInForm: { select: { dateOfBirth: true } } } },
        kycCase: { select: { id: true, status: true, verifications: { select: { id: true, type: true, status: true } } } },
      },
    });

    if (!eoi || eoi.status !== "KYC_PENDING" || !eoi.kycCase || eoi.kycCase.status === "COMPLETED") {
      return NextResponse.json({ error: "KYC is not currently available for this EOI." }, { status: 409 });
    }

    const dob = eoi.enquiry?.walkInForm?.dateOfBirth;
    if (!dob) {
      return NextResponse.json({ error: "Date of birth is missing from the completed Walk-in Form. Please contact the sales team." }, { status: 422 });
    }

    const existing = eoi.kycCase.verifications.find((item) => item.type === "PAN");
    if (existing?.status === "VERIFIED") {
      return NextResponse.json({ success: true, alreadyVerified: true });
    }

    const result = await verifyPan({ pan, name: eoi.customer.fullName, dateOfBirth: dob });

    await prisma.kycCase.update({
      where: { id: eoi.kycCase.id },
      data: { status: "IN_PROGRESS" },
    });

    const failureMessage = result.verified
      ? null
      : result.reason === "NAME_MISMATCH"
        ? "The name does not match the name registered against this PAN. Check the customer name in the EOI."
        : result.reason === "DOB_MISMATCH"
          ? "The date of birth does not match the date registered against this PAN. Check the customer DOB in the Walk-in Form."
          : result.reason === "NAME_AND_DOB_MISMATCH"
            ? "The name and date of birth do not match the details registered against this PAN. Check the customer details in the EOI and Walk-in Form."
            : result.reason === "PAN_INVALID"
              ? "The PAN number could not be validated. Check the PAN number and try again."
              : result.reason === "PROVIDER_ERROR"
                ? "PAN verification is temporarily unavailable because the verification provider returned an error. Please try again later."
                : "PAN details could not be verified. Check the details and try again.";

    await prisma.kycVerification.update({
      where: { kycCaseId_type: { kycCaseId: eoi.kycCase.id, type: "PAN" } },
      data: {
        status: result.verified ? "VERIFIED" : "FAILED",
        provider: "SANDBOX",
        providerTransactionId: result.transactionId,
        verifiedAt: result.verified ? new Date() : null,
        failureReason: result.verified ? null : result.reason ?? "PAN_NOT_VERIFIED",
        attempts: {
          create: {
            attemptNumber: await prisma.kycAttempt.count({ where: { verification: { kycCaseId: eoi.kycCase.id, type: "PAN" } } }).then((n) => n + 1),
            providerTransactionId: result.transactionId,
            status: result.verified ? "VERIFIED" : "FAILED",
            errorCode: result.verified ? null : result.reason ?? "PAN_NOT_VERIFIED",
            errorMessage: failureMessage,
          },
        },
      },
    });

    if (result.verified) {
      const aadhaar = eoi.kycCase.verifications.find((item) => item.type === "AADHAAR");
      if (aadhaar?.status === "VERIFIED") {
        const kycCaseId = eoi.kycCase.id; await prisma.$transaction(async (tx) => {
          await tx.kycCase.update({ where: { id: kycCaseId }, data: { status: "COMPLETED", completedAt: new Date() } });
          await tx.eOI.update({ where: { id: eoi.id }, data: { status: "ALLOTMENT_PENDING" } });
          await enqueueSalesforceSync(tx, "CONTACT", eoi.customerId);
          await enqueueSalesforceSync(tx, "EOI", eoi.id);
        });
        void processSalesforceSyncBatch(10).catch(() => {});
      }
    }

    return NextResponse.json(
      {
        success: result.verified,
        message: result.verified ? "PAN verified successfully." : failureMessage,
      },
      { status: result.reason === "PROVIDER_ERROR" ? 502 : 200 },
    );
  } catch (error) {
    console.error("PAN verification route failed:", error);
    return NextResponse.json({ error: "PAN verification is temporarily unavailable." }, { status: 502 });
  }
}
