import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { prisma } from "@/src/lib/prisma";
import KycClient from "./KycClient";

export const instant = false;

export default async function CustomerKycPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  if (!/^[a-f0-9]{64}$/.test(token)) notFound();

  const eoi = await prisma.eOI.findUnique({
    where: { customerFormToken: token },
    select: {
      id: true,
      eoiNumber: true,
      status: true,
      customer: { select: { fullName: true } },
      kycCase: {
        select: {
          status: true,
          nameReconciliationStatus: true,
          verifications: { select: { type: true, status: true } },
        },
      },
      enquiry: { select: { walkInForm: { select: { dateOfBirth: true } } } },
    },
  });

  if (!eoi || !eoi.kycCase) notFound();

  if (eoi.kycCase.status === "COMPLETED" || eoi.status === "ALLOTMENT_PENDING" || eoi.status === "ALLOTTED") {
    return (
      <main className="portal-page portal-page-center">
        <section className="portal-card"><div className="portal-body">
          <h1>KYC completed</h1>
          <p className="portal-intro">Both identity checks have been completed for EOI {eoi.eoiNumber}.</p>
          <Link className="btn btn-secondary btn-block" href="/">Return home</Link>
        </div></section>
      </main>
    );
  }

  if (eoi.status !== "KYC_PENDING") notFound();

  const pan = eoi.kycCase.verifications.find((item) => item.type === "PAN");
  const aadhaar = eoi.kycCase.verifications.find((item) => item.type === "AADHAAR");

  return <KycClient
    token={token}
    customerName={eoi.customer.fullName}
    eoiNumber={eoi.eoiNumber}
    panVerified={pan?.status === "VERIFIED"}
    aadhaarVerified={aadhaar?.status === "VERIFIED"}
    hasDateOfBirth={Boolean(eoi.enquiry?.walkInForm?.dateOfBirth)}
    mockMode={process.env.NODE_ENV === "development" && process.env.KYC_MOCK_MODE === "true"}
    dateOfBirth={eoi.enquiry?.walkInForm?.dateOfBirth?.toISOString().slice(0, 10) ?? ""}
    nameReconciliationStatus={eoi.kycCase.nameReconciliationStatus}
  />;
}
