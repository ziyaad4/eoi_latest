import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "../../../lib/current-staff";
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
  return <main className="sales-dashboard sales-home">
    <header className="sales-home-heading"><div><p className="sales-eyebrow">YOUR WORKSPACE</p><h1>Good work starts with a clear next step.</h1><p className="sales-subtitle">Manage customer enquiries, EOI progress, payments and approvals from one place.</p></div><Link href="/sales/enquiries/new" className="btn">＋ Create an enquiry</Link></header>
    <section className="sales-start-panel"><div><span className="sales-panel-kicker">SALES WORKFLOW</span><h2>Move each customer forward</h2><p>Start with an enquiry, then manage the EOI and payment milestones as they happen.</p></div><div className="sales-process"><span>Enquiry</span><i>→</i><span>EOI</span><i>→</i><span>Payment</span><i>→</i><span>Flat selection</span></div></section>
    <section className="sales-workflow-section"><div className="sales-section-heading"><div><h2>What would you like to do?</h2><p>Shortcuts to the work you handle most often.</p></div></div><div className="sales-workflow-grid">{workflow.map((item) => <Link className="sales-workflow-card sales-workflow-card-v2" key={item.title} href={item.href}><span className="sales-workflow-icon" aria-hidden="true">{item.icon}</span><span className="sales-workflow-group">{item.group}</span><h3>{item.title}</h3><p>{item.description}</p><span className="sales-workflow-link">{item.action} <span aria-hidden="true">↗</span></span></Link>)}</div></section>
  </main>;
}
