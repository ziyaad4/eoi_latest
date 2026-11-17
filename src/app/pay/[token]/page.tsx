import { connection } from "next/server";
import Link from "next/link";

import { PaymentStatus } from "../../../generated/prisma/client";
import { prisma } from "../../../lib/prisma";
import {
  getVerificationSession,
  isVerificationSession,
} from "../../../lib/verification";
import StatusChip from "../../../components/StatusChip";
import { requestCustomerOtp, verifyCustomerOtp } from "./actions";

export const instant = false;

const unavailablePaymentStatuses = new Set<PaymentStatus>([
  PaymentStatus.PAID,
  PaymentStatus.FAILED,
  PaymentStatus.EXPIRED,
  PaymentStatus.REFUNDED,
]);

function formatAmount(amount: unknown) {
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount)) return "Amount unavailable";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(numericAmount);
}

function getErrorMessage(error: string | undefined) {
  switch (error) {
    case "invalid-mobile": return "Enter a valid mobile number.";
    case "verification-failed": return "We could not verify those details. Check your registered mobile number and try again.";
    case "invalid-otp": return "The OTP is incorrect. Please try again.";
    case "otp-expired": return "Your OTP or customer session has expired. Request a new verification code.";
    case "otp-locked": return "Too many incorrect attempts. Request a new verification code.";
    case "payment-unavailable": return "This payment link is no longer available.";
    case "otp-provider-unavailable": return "OTP delivery is not configured. Please contact the sales team.";
    default: return null;
  }
}

function PortalBrand() {
  return (
    <div className="portal-brand">
      <span className="portal-brand-mark" aria-hidden="true">A</span>
      Arvind SmartSpaces
      <small>Payment portal</small>
    </div>
  );
}

function InvalidLink() {
  return (
    <main className="portal-page portal-page-center">
      <section className="portal-card" aria-labelledby="pay-unavailable-title">
        <div className="portal-body text-center">
          <h1 id="pay-unavailable-title">Payment link unavailable</h1>
          <p className="portal-intro">
            This payment link is invalid, expired, or no longer available. Please contact the sales team for assistance.
          </p>
          <Link href="/" className="btn btn-block">
            Go to home
          </Link>
        </div>
      </section>
    </main>
  );
}

export default async function PaymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string; otp?: string; verified?: string }>;
}) {
  await connection();

  const { token } = await params;
  const query = await searchParams;
  if (!/^[a-f0-9]{64}$/.test(token)) return <InvalidLink />;

  const payment = await prisma.payment.findFirst({
    where: { paymentLink: { endsWith: `/pay/${token}` } },
    select: {
      id: true,
      amountDue: true,
      amountPaid: true,
      status: true,
      instrumentType: true,
      eoi: {
        select: {
          eoiNumber: true,
          customerId: true,
          customer: { select: { fullName: true, mobileNumber: true } },
          project: { select: { name: true } },
        },
      },
    },
  });

  if (!payment || unavailablePaymentStatuses.has(payment.status) || payment.instrumentType) {
    return <InvalidLink />;
  }

  const session = await getVerificationSession("payment");
  const sessionValid = isVerificationSession(
    session,
    "payment",
    token,
    payment.id,
    payment.eoi.customerId,
  );
  const errorMessage = getErrorMessage(query.error);

  if (sessionValid) {
    return (
      <main className="portal-page">
        <PortalBrand />
        <section className="portal-card" aria-labelledby="pay-title">
          <header className="portal-header">
            <p className="portal-eyebrow">EOI payment portal</p>
            <h1 id="pay-title">Payment details</h1>
            <p>Your mobile number has been verified.</p>
          </header>

          <div className="portal-steps">
            <ol className="steps" aria-label="Your progress">
              <li className="step is-done">1. Verify mobile</li>
              <li className="step is-current" aria-current="step">2. Review amount</li>
              <li className="step">3. Pay securely</li>
            </ol>
          </div>

          <div className="portal-body">
            <div>
              <p className="portal-summary-label">Amount due</p>
              <p className="portal-amount mt-1">{formatAmount(payment.amountDue)}</p>
            </div>

            <dl className="portal-summary">
              <div><dt className="portal-summary-label">EOI reference</dt><dd className="portal-summary-value">{payment.eoi.eoiNumber}</dd></div>
              <div><dt className="portal-summary-label">Payment status</dt><dd className="portal-summary-value"><StatusChip status={payment.status} /></dd></div>
              <div><dt className="portal-summary-label">Customer</dt><dd className="portal-summary-value">{payment.eoi.customer.fullName}</dd></div>
              <div><dt className="portal-summary-label">Registered mobile</dt><dd className="portal-summary-value">{payment.eoi.customer.mobileNumber}</dd></div>
              <div className="kv-wide"><dt className="portal-summary-label">Project</dt><dd className="portal-summary-value">{payment.eoi.project.name}</dd></div>
              <div><dt className="portal-summary-label">Amount already paid</dt><dd className="portal-summary-value">{formatAmount(payment.amountPaid)}</dd></div>
            </dl>

            <Link href={`/pay/${token}/checkout`} className="btn btn-lg btn-block">
              Continue to Secure Checkout
            </Link>

            <div className="alert">
              <div>
                <p><strong>Secure payment</strong></p>
                <p className="mt-1">
                  You will be redirected to Razorpay Checkout to complete your payment. Your payment status will be updated after verification.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="portal-page">
      <PortalBrand />
      <section className="portal-card" aria-labelledby="pay-verify-title">
        <header className="portal-header">
          <p className="portal-eyebrow">EOI payment portal</p>
          <h1 id="pay-verify-title">Verify your mobile number</h1>
        </header>

        <div className="portal-steps">
          <ol className="steps" aria-label="Your progress">
            <li className="step is-current" aria-current="step">1. Verify mobile</li>
            <li className="step">2. Review amount</li>
            <li className="step">3. Pay securely</li>
          </ol>
        </div>

        <div className="portal-body">
          <p className="portal-intro">
            Enter the mobile number registered with your EOI. Verify your number to view your payment details.
          </p>

          {errorMessage && (
            <div role="alert" className="alert alert-danger">
              {errorMessage}
            </div>
          )}

          {query.otp === "sent" ? (
            <>
              <div className="alert">
                A verification code has been generated. In local development, check the terminal running your Next.js server for the OTP.
              </div>
              <form action={verifyCustomerOtp.bind(null, token)} className="portal-form">
                <label className="field">
                  <span className="field-label">Six-digit OTP</span>
                  <input name="otp" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required placeholder="Enter OTP" />
                </label>
                <button type="submit" className="btn btn-lg btn-block">Verify OTP</button>
              </form>
              <form action={requestCustomerOtp.bind(null, token)} className="portal-form portal-divider">
                <label className="field">
                  <span className="field-label">Registered mobile number</span>
                  <input name="mobileNumber" type="tel" inputMode="numeric" autoComplete="tel" pattern="[0-9]{10,15}" minLength={10} maxLength={15} required placeholder="Enter registered mobile" />
                </label>
                <button type="submit" className="btn btn-secondary btn-lg btn-block">Request a new OTP</button>
              </form>
            </>
          ) : (
            <form action={requestCustomerOtp.bind(null, token)} className="portal-form">
              <label className="field">
                <span className="field-label">Registered mobile number</span>
                <input name="mobileNumber" type="tel" inputMode="numeric" autoComplete="tel" pattern="[0-9]{10,15}" minLength={10} maxLength={15} required placeholder="Enter registered mobile" />
              </label>
              <button type="submit" className="btn btn-lg btn-block">Send verification code</button>
            </form>
          )}
        </div>
      </section>

      <p className="portal-footer">
        Your payment details will be displayed after successful verification.
      </p>
    </main>
  );
}
