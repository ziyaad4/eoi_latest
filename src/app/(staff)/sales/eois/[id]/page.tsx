import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { getCurrentStaff } from "@/src/lib/current-staff";
import { hasEffectivePermission } from "@/src/lib/authorization/effective-permissions";
import { prisma } from "@/src/lib/prisma";
import StatusChip from "@/src/components/StatusChip";
import { generateCustomerEoiLink } from "./actions";
import { createOffer } from "./offer-actions";
export const instant = false;

export default async function EoiDetailPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ formLink?: string; error?: string; offerError?: string; offerCreated?: string }>;
}) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  const eoi = await prisma.eOI.findUnique({
    where: { id },
    select: {
      id: true, projectId: true, eoiNumber: true, status: true, amount: true, createdAt: true,
      customer: { select: { fullName: true, mobileNumber: true, email: true } },
      project: { select: { name: true, code: true } },
      createdById: true, customerFormToken: true,
      payment: { select: { status: true } },
      lines: { select: { inventoryUnitId: true, inventoryUnit: { select: { id: true, code: true, type: true, areaSqFt: true, price: true } } } },
      offers: { orderBy: { revision: "desc" }, select: { id: true, offerNumber: true, revision: true, status: true, baseAmount: true, discountAmount: true, finalAmount: true, validUntil: true, terms: true, createdAt: true, approvedAt: true } },
    },
  });
  if (!eoi) notFound();
  const [canReadTeam, canReadOwn, canCreateOffer] = await Promise.all([
    hasEffectivePermission({
      staffId: staff.id,
      permission: "eoi:read:team",
      projectId: eoi.projectId,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "eoi:read:own",
      projectId: eoi.projectId,
    }),
    hasEffectivePermission({
      staffId: staff.id,
      permission: "eoi:create",
      projectId: eoi.projectId,
    }),
  ]);
  if (!canReadTeam && !(canReadOwn && eoi.createdById === staff.id)) notFound();

  const paymentRealised = ["PAYMENT_REALIZED", "KYC_PENDING", "ALLOTMENT_PENDING", "ALLOTTED"].includes(eoi.status);
  const kycCompleted = ["ALLOTMENT_PENDING", "ALLOTTED"].includes(eoi.status);
  const canSelectFlats = eoi.status === "ALLOTMENT_PENDING";
  const selectedUnits = eoi.lines.flatMap(line => line.inventoryUnit ? [line.inventoryUnit] : []);
  const allotted = eoi.status === "ALLOTTED";
  const cancelled = eoi.status === "CANCELLED";
  const currentStep = cancelled ? -1 : allotted ? 5 : canSelectFlats ? 4 : eoi.status === "KYC_PENDING" ? 3 : paymentRealised ? 2 : eoi.payment?.status ? 1 : 0;
  const steps = ["EOI created", "Payment", "Payment realised", "KYC", "Flat selection / allotment"];

  return <main className="sales-dashboard eoi-detail-page">
    <div className="eoi-detail-topbar">
      <Link href="/sales/eois" className="finance-back-link" style={{ marginBottom: 0 }}>← My EOIs</Link>
      <Link href="/sales/payments" className="sales-action-pill sales-action-pill-secondary">Payment workspace →</Link>
    </div>
    <header className="eoi-detail-heading"><div><p className="sales-eyebrow">EOI DETAILS</p><h1>{eoi.eoiNumber}</h1><p className="sales-subtitle">{eoi.project.code} · {eoi.project.name}</p></div><StatusChip status={eoi.status} /></header>
    {cancelled ? <p className="alert alert-danger">This EOI has been cancelled. Further actions are unavailable.</p> : <section className="eoi-progress-panel"><div className="eoi-progress-copy"><div><h2>EOI progress</h2><p>Follow the key milestones for this customer.</p></div><span className="badge badge-primary">{Math.min(currentStep, steps.length)} of {steps.length} milestones</span></div><ol className="eoi-timeline">{steps.map((step, index) => <li className={index < currentStep ? "is-done" : index === currentStep ? "is-current" : ""} key={step}><span className="eoi-timeline-marker">{index < currentStep ? "✓" : index + 1}</span><span>{step}</span></li>)}</ol></section>}
    <div className="eoi-detail-grid">
      <section className="eoi-detail-card"><div className="eoi-card-heading"><div><h2>Customer information</h2><p>Applicant details linked to this EOI.</p></div></div><dl className="eoi-info-grid"><div><dt>Full name</dt><dd>{eoi.customer.fullName}</dd></div><div><dt>Mobile number</dt><dd>{eoi.customer.mobileNumber}</dd></div><div><dt>Email address</dt><dd>{eoi.customer.email || "Not provided"}</dd></div><div><dt>Project</dt><dd>{eoi.project.code} — {eoi.project.name}</dd></div></dl></section>
      <section className="eoi-detail-card eoi-financial-card"><div className="eoi-card-heading"><div><h2>Payment summary</h2><p>EOI amount and current payment status.</p></div><StatusChip status={eoi.payment?.status} /></div><span className="eoi-amount-label">EOI amount</span><strong className="eoi-amount">₹{eoi.amount?.toString() ?? "0.00"}</strong><div className="eoi-created-row"><span>Created on</span><strong>{eoi.createdAt.toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" })}</strong></div><Link href="/sales/payments" className="btn btn-secondary">Open payment workspace</Link></section>
    </div>
    {query.offerCreated && <p role="status" className="alert alert-success">{query.offerCreated === "pending" ? "Offer created and sent for manager approval." : "Offer created and approved. It is ready for the next customer-sharing step."}</p>}
    {query.offerError && <p role="alert" className="alert alert-danger">{query.offerError === "invalid-unit" ? "Choose a unit linked to this EOI." : query.offerError === "unit-price-missing" ? "Choose a selected flat that has a price configured by Admin." : "Check the discount and validity, then try again."}</p>}
    <section className="eoi-detail-card eoi-customer-link-card">
      <div className="eoi-card-heading"><div><h2>Offers</h2><p>Commercial offers and their approval status for this EOI.</p></div></div>
      {eoi.offers.length ? <div className="approval-history-list">{eoi.offers.map(offer => <article className="approval-history-card" key={offer.id}><div className="approval-history-top"><div><span className="approval-type-label">{offer.offerNumber} · Revision {offer.revision}</span><h3>₹{offer.finalAmount.toString()}</h3></div><StatusChip status={offer.status}/></div><div className="approval-history-meta"><span><small>Base price</small><strong>₹{offer.baseAmount.toString()}</strong></span><span><small>Discount</small><strong>₹{offer.discountAmount.toString()}</strong></span><span><small>Valid until</small><strong>{offer.validUntil?.toLocaleDateString("en-IN") ?? "—"}</strong></span><span><small>Created</small><strong>{offer.createdAt.toLocaleDateString("en-IN")}</strong></span></div>{offer.terms && <p className="approval-history-details">{offer.terms}</p>}</article>)}</div> : <div className="empty-state"><strong>No offers created</strong><span>Create the first commercial offer for this EOI.</span></div>}
      {canCreateOffer && !cancelled && <form action={createOffer} className="approval-compose-form" style={{ marginTop: 24 }}><input type="hidden" name="eoiId" value={eoi.id}/><div className="approval-form-two-col"><label htmlFor="offer-discount">Discount (₹) <span>*</span><input id="offer-discount" name="discountAmount" type="number" min="0" step="0.01" defaultValue="0" required/></label><label htmlFor="offer-validity">Validity (days) <span>*</span><input id="offer-validity" name="validDays" type="number" min="1" max="365" defaultValue="7" required/></label>{selectedUnits.length > 0 && <label htmlFor="offer-unit">Flat <span>*</span><select id="offer-unit" name="inventoryUnitId" defaultValue="" required><option value="">Select a flat</option>{selectedUnits.map(unit => <option key={unit.id} value={unit.id} disabled={!unit.price || Number(unit.price) <= 0}>{unit.code} · {unit.type} · {unit.price ? `₹${unit.price.toString()}` : "Price not configured"}</option>)}</select><small>Base price is loaded from the flat record and cannot be edited here.</small></label>}</div><label htmlFor="offer-terms">Offer terms <small>Optional</small><textarea id="offer-terms" name="terms" rows={3} maxLength={5000} placeholder="Payment schedule, inclusions or other conditions..."/></label><div className="approval-submit-row"><p>The flat price is set by Admin. Any discount is routed to the Sales Manager for approval.</p><button type="submit" className="btn">Create offer <span aria-hidden="true">→</span></button></div></form>}
    </section>
    <section className="eoi-detail-card eoi-customer-link-card"><div className="eoi-card-heading"><div><h2>Customer EOI form</h2><p>Share a secure, customer-specific link to review details and submit consent.</p></div></div>
      {eoi.customerFormToken ? <div className="eoi-share-link"><div><span>Customer link</span><a href={`/eoi/${eoi.customerFormToken}`}>{`${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/eoi/${eoi.customerFormToken}`}</a></div><p>Share this link only with the intended customer. It remains associated with this EOI.</p></div> : ["KYC_PENDING", "PAYMENT_REALIZED"].includes(eoi.status) ? <p className="sales-subtitle">Generate the shared secure customer token in the Customer KYC section below.</p> : <form action={generateCustomerEoiLink}><input type="hidden" name="eoiId" value={eoi.id}/><button type="submit" className="btn">Generate customer EOI link</button></form>}
      {query.error && <p role="alert" className="alert alert-danger">Unable to generate the customer link. Please try again.</p>}
    </section>
    {paymentRealised && !kycCompleted && <section className="eoi-detail-card eoi-customer-link-card"><div className="eoi-card-heading"><div><h2>Customer KYC</h2><p>Payment has been realised. Prepare the KYC case, then share this secure link with the customer to complete PAN and Aadhaar verification through DigiLocker.</p></div></div>{eoi.status === "KYC_PENDING" && eoi.customerFormToken ? <div className="eoi-share-link"><div><span>KYC link</span><a href={`/kyc/${eoi.customerFormToken}`}>{`${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/kyc/${eoi.customerFormToken}`}</a></div><p>Share only with the intended customer. Flat selection remains locked until both verifications are complete.</p></div> : <form action={generateCustomerEoiLink}><input type="hidden" name="eoiId" value={eoi.id}/><p className="sales-subtitle">{eoi.status === "PAYMENT_REALIZED" ? "This EOI was realised before KYC setup was enabled. Prepare its KYC case to continue." : "A secure customer token is needed before the KYC link can be shared."}</p><button type="submit" className="btn">{eoi.status === "PAYMENT_REALIZED" ? "Prepare KYC and generate link" : "Generate KYC link"}</button></form>}</section>}
    <section className="eoi-next-step"><div><h2>Next action</h2><p>{kycCompleted ? "KYC is complete. Flat selection is now available." : paymentRealised ? "Payment has been realised. The customer must complete PAN and Aadhaar KYC before flat selection." : "KYC starts after Finance confirms payment realization."}</p></div>{canSelectFlats ? <Link href={`/sales/eois/${eoi.id}/flats`} className="btn">Select a flat</Link> : <Link href="/sales/payments" className="btn btn-secondary">Review payment</Link>}</section>
  </main>;
}
