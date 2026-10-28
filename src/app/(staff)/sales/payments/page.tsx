
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { PaymentStatus } from "../../../../generated/prisma/client";
import { getCurrentStaff } from "../../../../lib/current-staff";
import { can } from "../../../../lib/permissions";
import { prisma } from "../../../../lib/prisma";

import {
  generatePaymentLink,
  recordOfflinePayment,
} from "./actions";

import CopyPaymentLink from "./CopyPaymentLink";

const payableStatuses = new Set([
  "DRAFT",
  "SUBMITTED",
  "PAYMENT_PENDING",
]);

export const instant = false;

export default async function SalesPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  await connection();

  const staff = await getCurrentStaff();

  if (!staff) redirect("/login");

  if (
    !can(staff.role, "payment:record") &&
    !can(staff.role, "payment:realise")
  ) {
    notFound();
  }

  const [params, eois] = await Promise.all([
    searchParams,
    prisma.eOI.findMany({
      where: {
        status: { notIn: ["CANCELLED", "ALLOTTED"] },
        ...(!can(staff.role, "eoi:read:team") &&
        !can(staff.role, "payment:realise")
          ? { createdById: staff.id }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        eoiNumber: true,
        amount: true,
        status: true,
        createdAt: true,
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
        payment: {
          select: {
            amountPaid: true,
            status: true,
            paymentLink: true,
            instrumentType: true,
            instrumentNumber: true,
            instrumentBank: true,
            instrumentDate: true,
          },
        },
      },
    }),
  ]);

  const errors: Record<string, string> = {
    "invalid-details": "Enter valid cheque or demand draft details.",
    "invalid-eoi": "Select a valid EOI.",
    "eoi-not-found":
      "That EOI could not be found or is not available to you.",
    "eoi-not-payable": "That EOI is no longer awaiting payment.",
    "payment-exists":
      "Payment details have already been recorded for this EOI.",
    "invalid-amount":
      "This EOI has no valid payment amount configured.",
  };

  return (
    <main className="sales-dashboard sales-payments">
      <Link href="/sales" className="finance-back-link">
        ← Sales Dashboard
      </Link>
      <p className="sales-eyebrow">SALES WORKSPACE</p>
      <h1>Payments</h1>
      <p className="sales-subtitle">
        Generate customer payment links or record cheque/demand draft
        details against an EOI. Offline payments remain pending until
        finance confirms receipt.
      </p>

      {params.success === "payment-recorded" && (
        <p role="status">
          Payment details recorded for finance review.
        </p>
      )}

      {params.success === "payment-link-created" && (
        <p role="status">
          Payment link generated successfully. Find it in the relevant EOI
          card below.
        </p>
      )}

      {params.error && errors[params.error] && (
        <p role="alert">{errors[params.error]}</p>
      )}

      <section className="payment-card-list" aria-label="EOI payments">
        {eois.map((eoi) => {
          const canRecord = can(staff.role, "payment:record");
          const isPayable = payableStatuses.has(eoi.status);
          const hasOfflineInstrument = Boolean(
            eoi.payment?.instrumentType,
          );
          const isPaid = eoi.payment?.status === PaymentStatus.PAID;

          return (
            <article className="payment-card" key={eoi.id}>
              <div>
                <h2>{eoi.eoiNumber}</h2>

                <dl>
                  <div>
                    <dt>Customer</dt>
                    <dd>
                      {eoi.customer.fullName}
                      <br />
                      {eoi.customer.mobileNumber}
                    </dd>
                  </div>

                  <div>
                    <dt>Project</dt>
                    <dd>
                      {eoi.project.code} — {eoi.project.name}
                    </dd>
                  </div>

                  <div>
                    <dt>Amount</dt>
                    <dd>₹{eoi.amount?.toString() ?? "0.00"}</dd>
                  </div>

                  <div>
                    <dt>Status</dt>
                    <dd>
                      {eoi.payment?.status ??
                        eoi.status.replaceAll("_", " ")}
                    </dd>
                  </div>
                </dl>
              </div>

              {hasOfflineInstrument ? (
                <div className="payment-record-details">
                  <strong>
                    {eoi.payment!.instrumentType!.replaceAll("_", " ")}
                  </strong>
                  <p>{eoi.payment!.instrumentNumber}</p>
                  <p>
                    {eoi.payment!.instrumentBank} ·{" "}
                    {eoi.payment!.instrumentDate?.toLocaleDateString(
                      "en-IN",
                    )}
                  </p>
                </div>
              ) : isPaid ? (
                <p className="payment-record-details">
                  Paid · ₹{eoi.payment!.amountPaid.toString()}
                </p>
              ) : (
                <>
                  {eoi.payment?.paymentLink && (
                    <CopyPaymentLink url={eoi.payment.paymentLink} />
                  )}

                  {canRecord && isPayable && (
                    <>
                      <form
                        action={generatePaymentLink}
                        className="sales-payment-form"
                      >
                        <input
                          type="hidden"
                          name="eoiId"
                          value={eoi.id}
                        />
                        <button type="submit">
                          {eoi.payment?.paymentLink
                            ? "Regenerate Payment Link"
                            : "Generate Payment Link"}
                        </button>
                      </form>

                      <form
                        action={recordOfflinePayment}
                        className="sales-payment-form"
                      >
                        <input
                          type="hidden"
                          name="eoiId"
                          value={eoi.id}
                        />

                        <label>
                          Instrument
                          <select
                            name="instrumentType"
                            defaultValue="CHEQUE"
                          >
                            <option value="CHEQUE">Cheque</option>
                            <option value="DEMAND_DRAFT">
                              Demand draft
                            </option>
                          </select>
                        </label>

                        <label>
                          Number
                          <input
                            name="instrumentNumber"
                            maxLength={100}
                            required
                          />
                        </label>

                        <label>
                          Bank
                          <input
                            name="instrumentBank"
                            maxLength={191}
                            required
                          />
                        </label>

                        <label>
                          Date
                          <input
                            name="instrumentDate"
                            type="date"
                            required
                          />
                        </label>

                        <button type="submit">Record payment</button>
                      </form>
                    </>
                  )}

                  {!canRecord && !eoi.payment?.paymentLink && (
                    <p className="payment-record-details">
                      No payment link or payment details available.
                    </p>
                  )}
                </>
              )}
            </article>
          );
        })}

        {eois.length === 0 && (
          <p>No EOIs are available for payment recording.</p>
        )}
      </section>
    </main>
  );
}
