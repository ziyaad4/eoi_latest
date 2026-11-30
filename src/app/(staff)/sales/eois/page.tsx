import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { getEffectivePermissionMap } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "../../../../lib/prisma";
import StatusChip from "../../../../components/StatusChip";
export const instant = false;
export default async function MyEoisPage() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  const allEois = await prisma.eOI.findMany({
    where: { createdById: staff.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      projectId: true,
      eoiNumber: true,
      status: true,
      amount: true,
      createdAt: true,
      customer: { select: { fullName: true, mobileNumber: true } },
      project: { select: { name: true, code: true } },
      payment: { select: { status: true } },
      kycCase: { select: { nameReconciliationStatus: true, verifications: { select: { type: true, status: true, provider: true } } } },
    },
  });
  const projectIds = [...new Set(allEois.map((eoi) => eoi.projectId))];
  const ownReadMap = await getEffectivePermissionMap(
    staff.id,
    "eoi:read:own",
    projectIds,
  );
  const eois = allEois.filter((eoi) => ownReadMap.get(eoi.projectId) === true);
  return <main className="sales-dashboard my-eois-page">
    <Link href="/sales" className="finance-back-link">← Sales workspace</Link>
    <header
      className="payments-page-heading"
      style={{
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        marginBottom: 12,
      }}
    >
      <p className="sales-eyebrow" style={{ margin: 0 }}>SALES WORKSPACE</p>
      <Link href="/sales/enquiries/new" className="btn btn-sm" style={{ marginTop: 0, flexShrink: 0 }}>
        ＋ New enquiry
      </Link>
    </header>
    <div className="payments-list-heading"><div><h2>Your EOI records</h2><p>Newest records first.</p></div><span>{eois.length} total</span></div>
    <section className="my-eoi-list">{eois.map((eoi) => <article className="my-eoi-row" key={eoi.id}>
      <div className="my-eoi-primary"><span className="payment-record-label">EOI reference</span><h3>{eoi.eoiNumber}</h3><strong>{eoi.customer.fullName}</strong><span>{eoi.customer.mobileNumber}</span></div>
      <div className="my-eoi-project"><span>Project</span><strong>{eoi.project.code}</strong><small>{eoi.project.name}</small></div>
      <div className="my-eoi-status"><span>EOI status</span><StatusChip status={eoi.status}/>{eoi.kycCase?.verifications.some(v => v.provider === "MOCK" && v.status === "VERIFIED") && <span className="badge status-chip status-chip-info"><span>Mock KYC simulation: {eoi.kycCase.verifications.filter(v => v.provider === "MOCK" && v.status === "VERIFIED").length === 2 ? eoi.kycCase.nameReconciliationStatus === "MOCK_REVIEW_REQUIRED" ? "Name review required (simulated)" : "Both documents simulated" : eoi.kycCase.verifications.filter(v => v.provider === "MOCK" && v.status === "VERIFIED").map(v => v.type).join(" + ") + " verified"}</span></span>}<span>Payment: {eoi.payment?.status?.replaceAll("_", " ") ?? "Not recorded"}</span></div>
      <div className="my-eoi-amount"><span>EOI amount</span><strong>{eoi.amount == null ? "—" : `₹${eoi.amount.toString()}`}</strong><small>{eoi.createdAt.toLocaleDateString("en-IN")}</small></div>
      <div className="my-eoi-actions"><Link className="btn btn-secondary" href={`/sales/eois/${eoi.id}`}>View details</Link>{eoi.status === "ALLOTMENT_PENDING" && <Link className="my-eoi-text-link" href={`/sales/eois/${eoi.id}/flats`}>Select flat</Link>}</div>
    </article>)}{eois.length === 0 && <div className="empty-state"><strong>No EOIs yet</strong><span>Create an enquiry and convert it into an EOI. Your records will appear here.</span><Link className="btn" href="/sales/enquiries/new">Create an enquiry</Link></div>}</section>
  </main>;
}
