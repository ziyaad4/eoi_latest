import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import { reconcileIdentityNames } from "@/src/lib/kyc/name-reconciliation";
import { enqueueSalesforceSync } from "@/src/lib/integrations/salesforce/sync-queue";
import { processSalesforceSyncBatch } from "@/src/lib/integrations/salesforce/sync-processor";

const enabled = () => process.env.NODE_ENV === "development" && process.env.KYC_MOCK_MODE === "true";
const day = (value: Date | string | null | undefined) => value ? new Date(value).toISOString().slice(0, 10) : null;

export async function POST(request: Request) {
  if (!enabled()) return new NextResponse(null, { status: 404 });
  try {
    const body = await request.json() as {
      token?: string;
      type?: "PAN" | "AADHAAR";
      verifiedName?: string;
      verifiedDob?: string;
      consent?: boolean;
    };
    const token = body.token?.trim() ?? "";
    const type = body.type;
    const verifiedName = body.verifiedName?.trim().slice(0, 191) ?? "";
    const verifiedDob = body.verifiedDob?.trim() ?? "";
    if (!/^[a-f0-9]{64}$/.test(token) || !["PAN", "AADHAAR"].includes(type ?? "") || verifiedName.length < 2) {
      return NextResponse.json({ error: "Provide a valid mock document type and verified name." }, { status: 400 });
    }
    if (type === "PAN" && (body.consent !== true || !/^\d{4}-\d{2}-\d{2}$/.test(verifiedDob) || day(verifiedDob) !== verifiedDob)) {
      return NextResponse.json({ error: "PAN simulation requires consent and a valid simulated DOB." }, { status: 400 });
    }

    const eoi = await prisma.eOI.findUnique({
      where: { customerFormToken: token },
      select: {
        id: true,
        projectId: true,
        customerId: true,
        eoiNumber: true,
        status: true,
        customer: { select: { fullName: true } },
        enquiry: { select: { walkInForm: { select: { dateOfBirth: true } } } },
        kycCase: {
          select: {
            id: true,
            status: true,
            verifications: {
              select: { id: true, type: true, status: true, provider: true, verifiedName: true, verifiedDateOfBirth: true },
            },
          },
        },
      },
    });
    if (!eoi || eoi.status !== "KYC_PENDING" || !eoi.kycCase || eoi.kycCase.status === "COMPLETED") {
      return NextResponse.json({ error: "KYC is not currently available for this EOI." }, { status: 409 });
    }
    const kycCaseId = eoi.kycCase.id;
    if (eoi.kycCase.verifications.some(v => v.status === "VERIFIED" && v.provider !== "MOCK")) {
      return NextResponse.json({ error: "Mock mode cannot overwrite real-provider verification." }, { status: 409 });
    }

    const walkInDob = day(eoi.enquiry?.walkInForm?.dateOfBirth);
    const dobMatch = type === "AADHAAR" || !walkInDob || day(verifiedDob) === walkInDob;
    const verificationStatus = dobMatch ? "VERIFIED" as const : "FAILED" as const;
    const failureReason = dobMatch ? null : "MOCK_DOB_MISMATCH";
    const transactionId = "MOCK-" + type + "-" + crypto.randomUUID();
    const verification = eoi.kycCase.verifications.find(v => v.type === type);
    if (!verification) return NextResponse.json({ error: "KYC verification record is missing." }, { status: 409 });

    const now = new Date();
    const attemptNumber = await prisma.kycAttempt.count({ where: { verificationId: verification.id } }) + 1;
    const changed = eoi.kycCase.verifications.map(v =>
      v.type === type
        ? {
            ...v,
            status: verificationStatus,
            verifiedName,
            provider: "MOCK",
            verifiedDateOfBirth: type === "PAN" && dobMatch ? new Date(verifiedDob + "T00:00:00.000Z") : null,
          }
        : v,
    );
    const pan = changed.find(v => v.type === "PAN");
    const aadhaar = changed.find(v => v.type === "AADHAAR");
    const bothVerified = pan?.status === "VERIFIED" && aadhaar?.status === "VERIFIED";
    const reconciliation = bothVerified ? reconcileIdentityNames(eoi.customer.fullName, pan?.verifiedName, aadhaar?.verifiedName) : null;
    const shouldAdvanceToAllotment = Boolean(bothVerified && reconciliation?.matched);

    await prisma.$transaction(async tx => {
      await tx.kycVerification.update({
        where: { id: verification.id },
        data: {
          status: verificationStatus,
          provider: "MOCK",
          providerTransactionId: transactionId,
          verifiedAt: dobMatch ? now : null,
          verifiedName,
          verifiedDateOfBirth: type === "PAN" && dobMatch ? new Date(verifiedDob + "T00:00:00.000Z") : null,
          failureReason,
          attempts: {
            create: {
              attemptNumber,
              providerTransactionId: transactionId,
              status: verificationStatus,
              errorCode: failureReason,
              errorMessage: failureReason ? "Simulated PAN DOB mismatch." : null,
            },
          },
        },
      });

      if (bothVerified && reconciliation) {
        await tx.kycCase.update({
          where: { id: kycCaseId },
          data: {
            status: shouldAdvanceToAllotment ? "COMPLETED" : "IN_PROGRESS",
            completedAt: shouldAdvanceToAllotment ? now : null,
            eoiNameAtVerification: eoi.customer.fullName,
            nameReconciliationStatus: reconciliation.matched ? "MOCK_MATCHED" : "MOCK_REVIEW_REQUIRED",
            nameReconciledAt: now,
          },
        });
        if (shouldAdvanceToAllotment) {
          await tx.eOI.update({
            where: { id: eoi.id },
            data: { status: "ALLOTMENT_PENDING" },
          });
          await enqueueSalesforceSync(tx, "CONTACT", eoi.customerId);
          await enqueueSalesforceSync(tx, "EOI", eoi.id);
        }
      } else {
        await tx.kycCase.update({ where: { id: kycCaseId }, data: { status: "IN_PROGRESS" } });
      }

      await tx.auditLog.create({
        data: {
          projectId: eoi.projectId,
          action: "KYC_MOCK_VERIFICATION",
          entityType: "KycCase",
          entityId: kycCaseId,
          after: {
            eoiNumber: eoi.eoiNumber,
            documentType: type,
            verifiedName,
            simulatedDobMatch: type === "PAN" ? dobMatch : undefined,
            verificationStatus,
            eoiNameAtVerification: bothVerified ? eoi.customer.fullName : undefined,
            nameReconciliationStatus: reconciliation ? (reconciliation.matched ? "MOCK_MATCHED" : "MOCK_REVIEW_REQUIRED") : undefined,
            matchedDocument: reconciliation?.matchedDocument,
            advancedToAllotmentPending: shouldAdvanceToAllotment,
            mockMode: true,
          },
        },
      });
    });

    if (shouldAdvanceToAllotment) {
      void processSalesforceSyncBatch(10).catch(() => {});
    }

    return NextResponse.json({
      success: verificationStatus === "VERIFIED",
      verified: verificationStatus === "VERIFIED",
      completed: shouldAdvanceToAllotment,
      manualReview: reconciliation ? !reconciliation.matched : false,
      nameReconciliationStatus: reconciliation ? (reconciliation.matched ? "MOCK_MATCHED" : "MOCK_REVIEW_REQUIRED") : null,
      matchedDocument: reconciliation?.matchedDocument,
      message: failureReason
        ? "Simulated PAN DOB did not match the Walk-in DOB."
        : shouldAdvanceToAllotment
          ? "Mock KYC completed. EOI is now ready for flat selection and allotment."
          : reconciliation && !reconciliation.matched
            ? "Mock scenario: neither document name matches the EOI name. EOI remains in KYC pending."
            : type + " mock verification completed.",
    });
  } catch (error) {
    console.error("KYC mock route failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "Mock KYC could not be completed." }, { status: 500 });
  }
}
