
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { PaymentStatus } from "../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";
import { realizePayment } from "../actions";

export const instant = false;

export default async function FinancePaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  await connection();

  const staff = await getCurrentStaff();

  if (!staff) redirect("/login");
  if (!can(staff.role, "payment:realise")) notFound();

  const [params, payments] = await Promise.all([
    searchParams,
    prisma.payment.findMany({
      where: {
        OR: [
          {
            status: PaymentStatus.PENDING,
            instrumentType: { not: null },
          },
          {
            status: PaymentStatus.PAID,
            instrumentType: null,
          },
        ],
      },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        amountDue: true,
        amountPaid: true,
        status: true,
        instrumentType: true,
        instrumentNumber: true,
        instrumentBank: true,
        instrumentDate: true,
        createdAt: true,
        eoi: {
          select: {
            id: true,
            eoiNumber: true,
            status: true,
            customer: {
              select: {
                fullName: true,
                mobileNumber: true,
              },
            },
            project: {
              select: {
                name: true,
                code: true,
              },
            },
          },
        },
      },
    }),
  ]);

  const errors: Record<string, string> = {
    "payment-not-found": "That payment could not be found.",
    "payment-not-pending": "That payment has already been reviewed.",
  };

  return (
    <main className="sales-dashboard sales-payments">
      <Link href="/finance" className="finance-back-link">
        ← Finance overview
      </Link>

      <p className="sales-eyebrow">FINANCE WORKSPACE</p>
      <h1>Payment review</h1>
      <p className="sales-subtitle">
        Review offline payment instruments and online payment records.
        Confirm realisation only after verifying the funds.
      </p>

      {params.success === "payment-realized" && (
        <p role="status">Payment marked as realized.</p>
      )}

      {params.error && errors[params.error] && (
        <p role="alert">{errors[params.error]}</p>
      )}

      <section
        className="payment-card-list"
        aria-label="Payments awaiting review"
      >
        {payments.map((payment) => (
          <article
            className="payment-card finance-payment-card"
            key={payment.id}
          >
            <div>
              <h2>{payment.eoi.eoiNumber}</h2>

              <dl>
                <div>
                  <dt>Customer</dt>
                  <dd>
                    {payment.eoi.customer.fullName}
                    <br />
                    {payment.eoi.customer.mobileNumber}
                  </dd>
                </div>

                <div>
                  <dt>Project</dt>
                  <dd>
                    {payment.eoi.project.code} — {payment.eoi.project.name}
                  </dd>
                </div>

                <div>
                  <dt>EOI status</dt>
                  <dd>{payment.eoi.status.replaceAll("_", " ")}</dd>
                </div>

                <div>
                  <dt>Amount due</dt>
                  <dd>₹{payment.amountDue.toString()}</dd>
                </div>

                <div>
                  <dt>Recorded</dt>
                  <dd>{payment.createdAt.toLocaleDateString("en-IN")}</dd>
                </div>
              </dl>
            </div>

            <div className="finance-instrument-details">
              <p>
                <strong>
                  {payment.instrumentType
                    ? payment.instrumentType.replaceAll("_", " ")
                    : "Online demo payment"}
                </strong>
              </p>

              <p>Payment status: {payment.status}</p>
              <p>Amount paid: ₹{payment.amountPaid.toString()}</p>

              {payment.instrumentType && (
                <>
                  <p>Number: {payment.instrumentNumber}</p>
                  <p>Bank: {payment.instrumentBank}</p>
                  <p>
                    Date:{" "}
                    {payment.instrumentDate?.toLocaleDateString("en-IN") ??
                      "—"}
                  </p>
                </>
              )}

              <form action={realizePayment}>
                <input
                  type="hidden"
                  name="paymentId"
                  value={payment.id}
                />
                <button type="submit">Confirm funds cleared</button>
              </form>
            </div>
          </article>
        ))}

        {payments.length === 0 && (
          <p>No payments are waiting for finance review.</p>
        )}
      </section>
    </main>
  );
}
