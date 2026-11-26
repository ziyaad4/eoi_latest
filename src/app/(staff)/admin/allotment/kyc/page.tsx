import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { prisma } from "@/src/lib/prisma";
import { requireProjectPermission } from "@/src/lib/allotment/policy";
import { markKycDocumentCleanAction, verifyApplicantKycFromDocumentAction, approveEoiKycNameReviewAction } from "./actions";
import styles from "./KycReview.module.css";

export const instant = false;

export default async function AllotmentKycReviewPage() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  if (!staff.roles.some((role) => ["SITE_HEAD", "RSH", "ADMIN"].includes(role))) redirect("/dashboard");
  const projectIds = staff.roles.includes("ADMIN") ? null : (await prisma.projectStaffAccess.findMany({
    where: { staffId: staff.id }, select: { projectId: true },
  })).map((item) => item.projectId);
  if (projectIds && projectIds.length === 0) return <main className={styles.page}><h1>KYC manual review</h1><p>No project access is assigned to your account.</p></main>;

  const kycNameCases = await prisma.kycCase.findMany({
    where: { status: "REVIEW_REQUIRED", eoi: projectIds ? { projectId: { in: projectIds } } : undefined },
    select: { id: true, eoiNameAtVerification: true, nameReconciliationStatus: true, nameReconciledAt: true, eoi: { select: { id: true, eoiNumber: true, projectId: true, status: true, customer: { select: { fullName: true } }, project: { select: { name: true } } } }, verifications: { select: { type: true, status: true, verifiedName: true } } },
    orderBy: { updatedAt: "desc" }, take: 100,
  });
  const visibleNameCases = [];
  for (const kycCase of kycNameCases) {
    try { await requireProjectPermission(staff, kycCase.eoi.projectId, "kyc:manual:review"); visibleNameCases.push(kycCase); } catch { /* project-scoped review access */ }
  }

  const documents = await prisma.kycDocument.findMany({
    where: {
      scanStatus: { in: ["PENDING", "CLEAN"] },
      applicant: { offer: projectIds ? { projectId: { in: projectIds } } : {} },
    },
    include: {
      applicant: {
        include: {
          offer: { select: { offerNumber: true, projectId: true, project: { select: { name: true } } } },
          kycVerifications: { select: { type: true, status: true, provider: true } },
        },
      },
    },
    orderBy: { uploadedAt: "asc" },
    take: 100,
  });

  const visible = [];
  for (const document of documents) {
    try {
      await requireProjectPermission(staff, document.applicant.offer.projectId, "kyc:manual:review");
      visible.push(document);
    } catch { /* project-scoped review access */ }
  }

  return (
    <main className={styles.page}>
      <header><span className={styles.eyebrow}>ADMIN / KYC</span><h1>Manual KYC review</h1><p>Review customer documents that need manual verification. Documents must pass security scanning before identity approval.</p></header>
      <div className={styles.stats}><div><span>Documents in queue</span><strong>{visible.length}</strong></div><div><span>Waiting for scan review</span><strong>{visible.filter((item) => item.scanStatus === "PENDING").length}</strong></div><div><span>Ready for identity review</span><strong>{visible.filter((item) => item.scanStatus === "CLEAN").length}</strong></div></div>
      {visibleNameCases.length > 0 && <section className={styles.list} aria-label="EOI name reconciliation review">
        {visibleNameCases.map((item) => <article className={styles.card} key={item.id}>
          <div className={styles.top}><div><span className={styles.eyebrow}>EOI NAME MISMATCH</span><h2>{item.eoi.customer.fullName}</h2><p>{item.eoi.project.name} · {item.eoi.eoiNumber}</p></div><span className={styles.pending}>Review required</span></div>
          <div className={styles.meta}><span>EOI name snapshot: {item.eoiNameAtVerification ?? item.eoi.customer.fullName}</span><span>Verified records: {item.verifications.filter(v => v.status === "VERIFIED").length}/2</span></div>
          <div className={styles.meta}><span>PAN name: {item.verifications.find(v => v.type === "PAN")?.verifiedName ?? "Not available"}</span><span>Aadhaar name: {item.verifications.find(v => v.type === "AADHAAR")?.verifiedName ?? "Not available"}</span></div>
          <form className={styles.form} action={approveEoiKycNameReviewAction.bind(null, item.id)}><input name="note" required placeholder="Manual verification note / evidence checked" /><button>Approve KYC after manual review</button></form>
        </article>)}
      </section>}
      {visible.length === 0 ? <section className={styles.empty}><span>✓</span><h2>No documents waiting</h2><p>Manual review documents will appear here.</p></section> : (
        <div className={styles.list}>
          {visible.map((document) => {
            const verification = document.applicant.kycVerifications.find((item) => item.type === document.documentType);
            return (
              <article className={styles.card} key={document.id}>
                <div className={styles.top}><div><span className={styles.eyebrow}>{document.documentType.replaceAll("_", " ")}</span><h2>{document.applicant.fullName}</h2><p>{document.applicant.offer.project.name} · {document.applicant.offer.offerNumber}</p></div><span className={document.scanStatus === "CLEAN" ? styles.clean : styles.pending}>{document.scanStatus === "CLEAN" ? "Scan clean" : "Scan pending"}</span></div>
                <div className={styles.meta}><span>{document.originalName}</span><span>{(document.sizeBytes / 1024).toFixed(0)} KB</span><span>Uploaded {document.uploadedAt.toLocaleDateString("en-IN")}</span><span>Verification: {verification?.status ?? "Not started"}</span></div>
                <a className={styles.download} href={`/api/admin/kyc/documents/${document.id}`} target="_blank" rel="noreferrer">Open private document</a>
                {document.scanStatus === "PENDING" && process.env.NODE_ENV !== "production" && (
                  <form className={styles.form} action={markKycDocumentCleanAction.bind(null, document.id)}>
                    <input name="note" required placeholder="Manual file safety review note" />
                    <button>Mark file scan clean</button>
                  </form>
                )}
                {document.scanStatus === "CLEAN" && ["PAN", "AADHAAR", "PASSPORT", "OCI", "PAN_ACKNOWLEDGEMENT", "NRI_STATUS_PROOF", "INTERNATIONAL_ADDRESS_PROOF"].includes(document.documentType) && verification?.status !== "VERIFIED" && (
                  <form className={styles.form} action={verifyApplicantKycFromDocumentAction.bind(null, document.id)}>
                    {document.documentType === "PAN" && <input name="last4" maxLength={4} placeholder="PAN last 4 characters" />}
                    <input name="note" required placeholder="Identity verification review note" />
                    <button>Verify {document.documentType}</button>
                  </form>
                )}
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
