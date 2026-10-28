import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { PaymentStatus } from "../../../generated/prisma/client";
import { getCurrentStaff } from "../../../lib/current-staff";
import { can } from "../../../lib/permissions";
import { prisma } from "../../../lib/prisma";

export const instant = false;

export default async function FinanceDashboardPage() {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) redirect("/login");
  if (!can(staff.role, "payment:realise")) notFound();

  const [pendingPayments, realizedPayments] = await Promise.all([
    prisma.payment.count({ where: { status: PaymentStatus.PENDING } }),
    prisma.payment.aggregate({
      where: { status: PaymentStatus.PAID },
      _sum: { amountPaid: true },
      _count: { id: true },
    }),
  ]);

  return (
    <main className="sales-dashboard finance-dashboard">
      <div className="sales-page-heading">
        <div>
          <p className="sales-eyebrow">FINANCE WORKSPACE</p>
          <h1>Welcome, {staff.fullName}</h1>
          <p className="sales-subtitle">Review submitted payments and confirm cleared funds.</p>
        </div>
        <span className="sales-role-badge">Finance</span>
      </div>

      <section className="dashboard-grid" aria-label="Payment overview">
        <article className="stat-card stat-card-warning">
          <p>Awaiting review</p>
          <strong>{pendingPayments}</strong>
          <span>Submitted payment records</span>
        </article>
        <article className="stat-card stat-card-success">
          <p>Payments realized</p>
          <strong>{realizedPayments._count.id}</strong>
          <span>₹{realizedPayments._sum.amountPaid?.toString() ?? "0.00"} total received</span>
        </article>
      </section>

      <section className="sales-section">
        <div className="sales-section-heading">
          <div>
            <h2>Payment review</h2>
            <p>Confirm a cheque or demand draft after funds have cleared.</p>
          </div>
        </div>
        <div className="sales-workflow-grid finance-workflow-grid">
          <article className="sales-workflow-card">
            <h3>Review payments</h3>
            <p>Open submitted instruments, verify their details, and mark cleared payments as realized.</p>
            <Link className="sales-workflow-link" href="/finance/payments">Open payment review →</Link>
          </article>
        </div>
      </section>
    </main>
  );
}
