import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "../../../lib/current-staff";
import { prisma } from "../../../lib/prisma";
import {
  getEnquiryWorkflowState,
  getPaymentWorkflowState,
} from "../../../lib/sales-dashboard-rules";
export const instant = false;
const workflow = [
  { title: "New enquiry", description: "Capture a customer and understand what they are looking for.", href: "/sales/enquiries/new", action: "Create enquiry", icon: "＋", group: "Start here" },
  { title: "My enquiries", description: "Review assigned customers and complete their Walk-in Forms.", href: "/sales/enquiries", action: "View enquiries", icon: "▤", group: "Manage sales" },
  { title: "Payments", description: "Generate payment links and record offline instruments for finance review.", href: "/sales/payments", action: "Manage payments", icon: "₹", group: "Manage sales" },
  { title: "My EOIs", description: "Follow each expression of interest from submission to payment and flat selection.", href: "/sales/eois", action: "View EOIs", icon: "▤", group: "Manage sales" },
  { title: "Flat selection", description: "Choose available inventory after payment has been realised.", href: "/sales/eois", action: "Find eligible EOIs", icon: "⌂", group: "Manage sales" },
  { title: "Approvals", description: "Send requests to a manager and follow their decisions.", href: "/sales/approvals", action: "View approvals", icon: "✓", group: "Team decisions" },
];
export default async function SalesDashboard() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/");
  
  const pendingEnquiries = await prisma.enquiry.findMany({
    where: {
      assignedStaffId: staff.id,
      status: { not: "CLOSED" },
      customer: { residenceType: { not: null } },
      OR: [
        { walkInForm: { is: null } },
        { walkInForm: { is: { status: { not: "COMPLETED" } } } },
        {
          walkInForm: { is: { status: "COMPLETED" } },
          eois: { none: { status: { not: "CANCELLED" } } },
        },
      ],
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      enquiryNumber: true,
      customer: {
        select: {
          fullName: true,
          mobileNumber: true,
          mobileVerified: true,
        },
      },
      project: {
        select: {
          name: true,
          code: true,
          status: true,
          eoiAmount: true,
        },
      },
      lastOtpTaggedAt: true,
      customerSourceType: true,
      walkInForm: { select: { status: true } },
    },
  });

  const pendingPayments = await prisma.eOI.findMany({
    where: {
      createdById: staff.id,
      status: { in: ["SUBMITTED", "PAYMENT_PENDING"] },
      OR: [
        { payment: { is: null } },
        { payment: { is: { status: { not: "PAID" } } } },
      ],
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      eoiNumber: true,
      customer: {
        select: { fullName: true, mobileNumber: true },
      },
      project: {
        select: { name: true, code: true },
      },
      payment: {
        select: {
          status: true,
          instrumentType: true,
          paymentLink: true,
        },
      },
    },
  });

  const pendingKyc = await prisma.eOI.findMany({
    where: {
      createdById: staff.id,
      status: { in: ["PAYMENT_REALIZED", "KYC_PENDING"] },
      payment: { is: { status: "PAID" } },
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      eoiNumber: true,
      customer: { select: { fullName: true, mobileNumber: true } },
      project: { select: { name: true, code: true } },
      kycCase: { select: { status: true } },
    },
  });


  return <main className="sales-dashboard sales-home">
    <header className="sales-home-heading"><div><p className="sales-eyebrow">YOUR WORKSPACE</p><h1>Good work starts with a clear next step.</h1><p className="sales-subtitle">Manage customer enquiries, EOI progress, payments and approvals from one place.</p></div><Link href="/sales/enquiries/new" className="btn">＋ Create an enquiry</Link></header>
    <section className="sales-start-panel"><div><span className="sales-panel-kicker">SALES WORKFLOW</span><h2>Move each customer forward</h2><p>Start with an enquiry, then manage the EOI and payment milestones as they happen.</p></div><div className="sales-process"><span>Enquiry</span><i>→</i><span>EOI</span><i>→</i><span>Payment</span><i>→</i><span>Flat selection</span></div></section>
    
<section className="sales-workflow-section">
  <div className="sales-section-heading">
    <div>
      <h2>Pending Actions</h2>
      <p>Next steps and waiting statuses across your assigned enquiries and EOIs.</p>
    </div>
    <span className="manager-status">
      {pendingEnquiries.length + pendingPayments.length + pendingKyc.length} items
    </span>
  </div>

  <div className="grid gap-4">
    {pendingEnquiries.map((enquiry) => {
      const state = getEnquiryWorkflowState({
        walkInStatus: enquiry.walkInForm?.status ?? null,
        mobileVerified: enquiry.customer.mobileVerified,
        lastOtpTaggedAt: enquiry.lastOtpTaggedAt,
        customerSourceType: enquiry.customerSourceType,
        projectStatus: enquiry.project.status,
        hasPositiveEoiAmount: enquiry.project.eoiAmount.greaterThan(0),
      });

      const enquiryAction = {
        OTP_TAGGING_PENDING: {
          label: "Awaiting OTP tagging",
          description: "Customer mobile verification and GRE tagging must be completed before EOI.",
          href: `/sales/enquiries/${enquiry.id}`,
          action: "View enquiry",
        },
        SOURCE_DETAILS_PENDING: {
          label: "Source details pending",
          description: "Customer source details must be recorded before EOI can be started.",
          href: `/sales/enquiries/${enquiry.id}`,
          action: "View enquiry",
        },
        WALK_IN_PENDING: {
          label: "Walk-in form pending",
          description: "Complete the customer's Walk-in Form to continue.",
          href: `/sales/enquiries/${enquiry.id}/walk-in`,
          action: enquiry.walkInForm ? "Continue Walk-in" : "Complete Walk-in",
        },
        PROJECT_NOT_READY: {
          label: "EOI not available",
          description: enquiry.project.status !== "ACTIVE"
            ? "This project is inactive. EOI submission is currently unavailable."
            : "A positive EOI amount has not been configured for this project.",
          href: `/sales/enquiries/${enquiry.id}`,
          action: "View enquiry",
        },
        EOI_READY: {
          label: "Ready for EOI",
          description: "Required tagging, source details and Walk-in Form are complete.",
          href: `/sales/enquiries/${enquiry.id}/eoi`,
          action: "Start EOI",
        },
      }[state];

      return (
        <article key={enquiry.id} className="manager-list-card">
          <div className="manager-list-heading">
            <div>
              <p className="manager-list-kicker">{enquiry.enquiryNumber}</p>
              <h2>{enquiry.customer.fullName}</h2>
              <p className="text-sm text-gray-500">{enquiry.customer.mobileNumber}</p>
            </div>
            <span className="manager-status">{enquiryAction.label}</span>
          </div>
          <p className="mt-2 text-sm text-gray-600">
            {enquiry.project.code} — {enquiry.project.name}
          </p>
          <p className="mt-2 text-sm text-gray-600">{enquiryAction.description}</p>
          <div className="mt-4">
            <Link href={enquiryAction.href} className="btn">{enquiryAction.action}</Link>
          </div>
        </article>
      );
    })}

    {pendingPayments.map((eoi) => {
      const state = getPaymentWorkflowState({
        instrumentType: eoi.payment?.instrumentType ?? null,
        paymentLink: eoi.payment?.paymentLink ?? null,
        paymentStatus: eoi.payment?.status ?? null,
      });
      const paymentAction = {
        PAYMENT_REALIZED: {
          label: "Payment realised by Finance",
          description: "Finance has confirmed receipt. The EOI has moved to its next workflow stage.",
          href: `/sales/eois/${eoi.id}`,
          action: "View EOI",
        },
        AWAITING_FINANCE: {
          label: "Awaiting Finance confirmation",
          description: "The offline instrument is recorded. Sales should wait for Finance to confirm receipt.",
          href: "/sales/payments",
          action: "View payment status",
        },
        ONLINE_PAYMENT_PENDING: {
          label: "Online payment pending",
          description: "A payment link exists. Check the Payments workspace for the link and customer payment status.",
          href: "/sales/payments",
          action: "View payment link",
        },
        PAYMENT_SETUP_PENDING: {
          label: "Payment setup pending",
          description: "No offline instrument or active online payment link has been recorded.",
          href: `/sales/eois/${eoi.id}/payment`,
          action: "Set up payment",
        },
      }[state];

      return (
        <article key={eoi.id} className="manager-list-card">
          <div className="manager-list-heading">
            <div>
              <p className="manager-list-kicker">{eoi.eoiNumber}</p>
              <h2>{eoi.customer.fullName}</h2>
              <p className="text-sm text-gray-500">{eoi.customer.mobileNumber}</p>
            </div>
            <span className="manager-status">{paymentAction.label}</span>
          </div>
          <p className="mt-2 text-sm text-gray-600">
            {eoi.project.code} — {eoi.project.name}
          </p> 
          
          <p className="mt-2 text-sm text-gray-600">{paymentAction.description}</p>
          <div className="mt-4">
            <Link href={paymentAction.href} className="btn">{paymentAction.action}</Link>
          </div>
        </article>
      );
    })}

    {pendingKyc.map((eoi) => (
      <article key={eoi.id} className="manager-list-card">
        <div className="manager-list-heading">
          <div>
            <p className="manager-list-kicker">{eoi.eoiNumber}</p>
            <h2>{eoi.customer.fullName}</h2>
            <p className="text-sm text-gray-500">{eoi.customer.mobileNumber}</p>
          </div>
          <span className="manager-status">KYC pending</span>
        </div>
        <p className="mt-2 text-sm text-gray-600">
          {eoi.project.code} — {eoi.project.name}
        </p>
        <p className="mt-2 text-sm text-gray-600">
          Finance has realised the payment. Open the EOI to generate or share the customer&apos;s KYC link and track completion.
        </p>
        <div className="mt-4">
          <Link href={`/sales/eois/${eoi.id}`} className="btn">Open KYC <span aria-hidden="true">→</span></Link>
        </div>
      </article>
    ))}

    {pendingEnquiries.length === 0 && pendingPayments.length === 0 && pendingKyc.length === 0 && (
      <div className="new-enquiry-empty">
        <strong>All caught up!</strong>
        <p>You have no pending customer actions or payment follow-ups right now.</p>
      </div>
    )}
  </div>
</section>

    <section className="sales-workflow-section"><div className="sales-section-heading"><div><h2>What would you like to do?</h2><p>Shortcuts to the work you handle most often.</p></div></div><div className="sales-workflow-grid">{workflow.map((item) => <Link className="sales-workflow-card sales-workflow-card-v2" key={item.title} href={item.href}><span className="sales-workflow-icon" aria-hidden="true">{item.icon}</span><span className="sales-workflow-group">{item.group}</span><h3>{item.title}</h3><p>{item.description}</p><span className="sales-workflow-link">{item.action} <span aria-hidden="true">↗</span></span></Link>)}</div></section>
  </main>;
}
