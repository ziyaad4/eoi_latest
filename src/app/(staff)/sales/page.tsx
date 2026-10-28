
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getCurrentStaff } from "../../../lib/current-staff";


export const instant = false;

const workflow = [
  {
    number: "01",
    title: "Enquiries",
    description: "Capture customer enquiries for active projects.",
    href: "/sales/enquiries/new",
    action: "Create enquiry",
  },
  {
    number: "02",
    title: "Payments",
    description:
      "Track payment progress and record cheque or demand draft details.",
    href: "/sales/payments",
    action: "Manage payments",
  },
  {
    number: "03",
    title: "Flat Selection",
    description:
      "Find available inventory and select a flat for an eligible paid EOI.",
    href: "/sales/eois",
    action: "Select a flat",
  },
  {
    number: "04",
    title: "KYC & Allotment",
    description:
      "Track applicant verification and progress toward allotment.",
    action: "Not available yet",
  },
  {
    number: "05",
    title: "Approvals",
    description:
      "Request a manager decision and track the outcome.",
    href: "/sales/approvals",
    action: "Request approval",
  },
  {
    number: "06",
    title: "My EOIs",
    description:
      "View your created EOIs and track their payment and flat selection status.",
    href: "/sales/eois",
    action: "View my EOIs",
  },
];

export default async function SalesDashboard() {
  await connection();

  const staff = await getCurrentStaff();

  if (!staff) {
    redirect("/login");
  }

  return (
    <main className="sales-dashboard">

      
      <p className="sales-eyebrow">SALES WORKSPACE</p>

      <h1>Sales Dashboard</h1>

      <p className="sales-subtitle">
        Manage enquiries, payments, EOIs, flat selection, and approvals.
      </p>

      <section className="sales-workflow-grid">
        {workflow.map((item) => {
          const content = (
            <>
              <div className="sales-workflow-card-top">
                <span className="sales-workflow-number">
                  {item.number}
                </span>
                <span aria-hidden="true" className="sales-workflow-arrow">
                  ↗
                </span>
              </div>

              <h2>{item.title}</h2>

              <p>{item.description}</p>

              <span className="sales-workflow-link">
                {item.action} →
              </span>
            </>
          );

          return item.href ? (
            <Link
              className="sales-workflow-card"
              key={item.number}
              href={item.href}
            >
              {content}
            </Link>
          ) : (
            <article
              className="sales-workflow-card"
              key={item.number}
            >
              {content}
            </article>
          );
        })}
      </section>
    </main>
  );
}
