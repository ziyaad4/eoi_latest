import { connection } from "next/server";
import Link from "next/link";
import { EOIStatus, PaymentStatus } from "../../../generated/prisma/client";
import { prisma } from "../../../lib/prisma";
import {
  getVerificationSession,
  isVerificationSession,
} from "../../../lib/verification";
import { requestEoiOtp, verifyEoiOtp, submitCustomerEoi } from "./actions";

export const instant = false;

function message(error?: string) {
  const messages: Record<string, string> = {
    "invalid-mobile": "Enter a valid registered mobile number.",
    "verification-failed": "We could not verify the link and registered mobile number.",
    "invalid-otp": "The OTP is incorrect. Try again.",
    "otp-expired": "The OTP expired. Request a new code.",
    "otp-locked": "Too many incorrect attempts. Request a new OTP.",
    "otp-provider-unavailable": "OTP delivery is not configured for production yet. Please contact the sales team.",
    "link-unavailable": "This EOI link is unavailable. Please contact the sales team.",
    "invalid-form": "Please check your alternate contact details and accept the terms.",
    "session-expired": "Your verification session expired. Please verify your mobile again.",
    "mobile-not-verified": "Verify your registered mobile before continuing.",
    "invalid-amount": "The EOI amount is not configured. Contact the sales team.",
    "payment-exists": "A payment has already been recorded for this EOI.",
  };
  return error ? messages[error] ?? null : null;
}

function money(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n)
    ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(n)
    : "To be confirmed";
}

function InvalidLink() {
  return (
    <main className="portal-page portal-page-center">
      <section className="portal-card" aria-labelledby="eoi-unavailable-title">
        <div className="portal-body text-center">
          <h1 id="eoi-unavailable-title">EOI link unavailable</h1>
          <p className="portal-intro">This link is invalid or unavailable. Please contact the sales team.</p>
          <Link className="btn btn-secondary btn-block" href="/">Return home</Link>
        </div>
      </section>
    </main>
  );
}

export default async function CustomerEoiPage({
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

  const eoi = await prisma.eOI.findUnique({
    where: { customerFormToken: token },
    select: {
      id: true,
      eoiNumber: true,
      status: true,
      amount: true,
      submittedAt: true,
      customerId: true,
      customer: { select: { fullName: true, mobileNumber: true, email: true } },
      project: {
        select: {
          name: true,
          code: true,
          status: true,
          units: {
            where: { status: "AVAILABLE" },
            select: { type: true, areaSqFt: true },
            distinct: ["type"],
          },
        },
      },
      payment: { select: { status: true, instrumentType: true } },
    },
  });

  if (!eoi || eoi.project.status !== "ACTIVE" ||
      eoi.status === EOIStatus.CANCELLED ||
      eoi.payment?.instrumentType ||
      eoi.payment?.status === PaymentStatus.PAID) {
    return <InvalidLink />;
  }

  const session = await getVerificationSession("eoi");
  const verified = isVerificationSession(
    session,
    "eoi",
    token,
    eoi.id,
    eoi.customerId,
  );
  const errorMessage = message(query.error);
  const unitTypes = [...new Set(eoi.project.units.map((unit) => unit.type.trim()).filter(Boolean))].sort();

  return (
    <main className="eoi-page">
      <div className="portal-brand portal-brand-wide">
        <span className="portal-brand-mark" aria-hidden="true">E</span>
        EstateOS
        <small>Customer portal</small>
      </div>

      <section className="eoi-card" aria-labelledby="eoi-title">
        <header className="eoi-header">
          <p className="portal-eyebrow">Customer EOI portal</p>
          <h1 id="eoi-title">Expression of Interest</h1>
          <p>{eoi.project.code} — {eoi.project.name}</p>
        </header>

        <div className="portal-steps">
          <ol className="steps" aria-label="Your progress">
            <li className={`step ${verified ? "is-done" : "is-current"}`} aria-current={verified ? undefined : "step"}>1. Verify mobile</li>
            <li className={`step ${verified ? "is-current" : ""}`} aria-current={verified ? "step" : undefined}>2. Review and consent</li>
            <li className="step">3. Payment</li>
          </ol>
        </div>

        <div className="eoi-content">
          <dl className="portal-summary">
            <div>
              <dt className="portal-summary-label">EOI reference</dt>
              <dd className="portal-summary-value">{eoi.eoiNumber}</dd>
            </div>
            <div>
              <dt className="portal-summary-label">EOI amount</dt>
              <dd className="portal-amount">{money(eoi.amount)}</dd>
            </div>
          </dl>

          {errorMessage && (
            <p role="alert" className="alert alert-danger">
              {errorMessage}
            </p>
          )}

          {!verified ? (
            <div className="portal-form">
              <p className="portal-intro">
                Verify the mobile number registered with your enquiry to review and submit this EOI.
              </p>

              {query.otp === "sent" && (
                <>
                  <p className="alert">
                    An OTP has been generated. In local development, check the terminal running Next.js for the code. Production SMS delivery must be configured.
                  </p>
                  <form action={verifyEoiOtp.bind(null, token)} className="portal-form">
                    <label className="field">
                      <span className="field-label">Six-digit OTP</span>
                      <input name="otp" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required />
                    </label>
                    <button type="submit" className="btn btn-lg btn-block">Verify OTP</button>
                  </form>
                </>
              )}

              <form action={requestEoiOtp.bind(null, token)} className="portal-form portal-divider">
                <label className="field">
                  <span className="field-label">Registered mobile number</span>
                  <input name="mobileNumber" type="tel" inputMode="numeric" autoComplete="tel" pattern="[0-9]{10,15}" minLength={10} maxLength={15} required placeholder="Enter registered mobile number" />
                </label>
                <button type="submit" className={`btn btn-lg btn-block${query.otp === "sent" ? " btn-secondary" : ""}`}>
                  {query.otp === "sent" ? "Request new OTP" : "Send verification code"}
                </button>
              </form>
            </div>
          ) : (
            <>
              <div>
                <h2 className="portal-section-title">Review your details</h2>
                <p className="portal-intro mt-1">
                  Your registered name, email, and mobile are shown for confirmation. Your registered details cannot be changed here.
                </p>
              </div>

              <div className="field-grid">
                <label className="field"><span className="field-label">Full name</span><input readOnly value={eoi.customer.fullName} /></label>
                <label className="field"><span className="field-label">Registered mobile</span><input readOnly value={eoi.customer.mobileNumber} /></label>
                <label className="field"><span className="field-label">Email ID</span><input readOnly value={eoi.customer.email ?? "Not provided"} /></label>
                <label className="field"><span className="field-label">Alternative email (optional)</span><input name="alternateEmail" form="eoi-submit" type="email" maxLength={191} placeholder="Alternative email" /></label>
                <label className="field"><span className="field-label">Alternative mobile (optional)</span><input name="alternateMobile" form="eoi-submit" type="tel" inputMode="tel" maxLength={20} placeholder="Alternative mobile" /></label>
                <label className="field">
                  <span className="field-label">Preferred apartment size</span>
                  <select name="preferredUnitType" form="eoi-submit" defaultValue="">
                    <option value="">Select preference (optional)</option>
                    {unitTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                  </select>
                </label>
              </div>

              <form id="eoi-submit" action={submitCustomerEoi.bind(null, token)} className="eoi-consent-form">
                <fieldset className="eoi-terms">
                  <legend>Terms and Conditions</legend>
                  <p>Please review the terms before continuing.</p>
                  <label className="eoi-radio-option">
                    <input type="radio" name="consent" value="yes" required />
                    <span>I accept the Terms and Conditions.</span>
                  </label>
                  <label className="eoi-radio-option">
                    <input type="radio" name="consent" value="no" required />
                    <span>I do not accept the Terms and Conditions.</span>
                  </label>
                  <p className="eoi-terms-note">By accepting, you confirm that the details provided are correct.</p>
                </fieldset>
                <button type="submit" className="eoi-submit-button">Accept and continue to payment</button>
              </form>
            </>
          )}
        </div>
      </section>

      <p className="portal-footer portal-footer-wide">
        Keep this link private. If you need help, contact your sales representative.
      </p>
    </main>
  );
}
