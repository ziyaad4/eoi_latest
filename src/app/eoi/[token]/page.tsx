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
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-5">
      <section className="max-w-lg rounded-2xl border bg-white p-8 text-center">
        <h1 className="text-2xl font-semibold">EOI link unavailable</h1>
        <p className="mt-3 text-slate-600">This link is invalid or unavailable. Please contact the sales team.</p>
        <Link className="mt-5 inline-block underline" href="/">Return home</Link>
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
      <section className="eoi-card">
        <header className="eoi-header">
          <p className="text-sm text-slate-300">Customer EOI portal</p>
          <h1 className="mt-2 text-2xl font-semibold">Expression of Interest</h1>
          <p className="mt-2 text-sm text-slate-300">{eoi.project.code} — {eoi.project.name}</p>
        </header>

        <div className="eoi-content space-y-6">
          <div className="grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
            <div><p className="text-xs text-slate-500">EOI reference</p><p className="mt-1 font-semibold">{eoi.eoiNumber}</p></div>
            <div><p className="text-xs text-slate-500">EOI amount</p><p className="mt-1 text-xl font-bold">{money(eoi.amount)}</p></div>
          </div>

          {errorMessage && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {errorMessage}
            </p>
          )}

          {!verified ? (
            <div className="space-y-5">
              <p className="text-sm leading-6 text-slate-600">
                Verify the mobile number registered with your enquiry to review and submit this EOI.
              </p>

              {query.otp === "sent" && (
                <>
                  <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
                    An OTP has been generated. In local development, check the terminal running Next.js for the code. Production SMS delivery must be configured.
                  </p>
                  <form action={verifyEoiOtp.bind(null, token)} className="space-y-4">
                    <label className="block text-sm font-medium">
                      Six-digit OTP
                      <input name="otp" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required className="mt-2 w-full rounded-lg border px-4 py-3" />
                    </label>
                    <button className="w-full rounded-lg bg-slate-900 px-4 py-3 font-semibold text-white">Verify OTP</button>
                  </form>
                </>
              )}

              <form action={requestEoiOtp.bind(null, token)} className="space-y-4 border-t pt-5">
                <label className="block text-sm font-medium">
                  Registered mobile number
                  <input name="mobileNumber" type="tel" inputMode="numeric" autoComplete="tel" pattern="[0-9]{10,15}" minLength={10} maxLength={15} required className="mt-2 w-full rounded-lg border px-4 py-3" placeholder="Enter registered mobile number" />
                </label>
                <button className="w-full rounded-lg bg-slate-900 px-4 py-3 font-semibold text-white">
                  {query.otp === "sent" ? "Request new OTP" : "Send verification code"}
                </button>
              </form>
            </div>
          ) : (
            <>
              <div>
                <h2 className="text-lg font-semibold">Review your details</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Your registered name, email, and mobile are shown for confirmation. Your registered details cannot be changed here.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium">Full name<input readOnly value={eoi.customer.fullName} className="mt-2 w-full rounded-lg border bg-slate-100 px-4 py-3 text-slate-600" /></label>
                <label className="block text-sm font-medium">Registered mobile<input readOnly value={eoi.customer.mobileNumber} className="mt-2 w-full rounded-lg border bg-slate-100 px-4 py-3 text-slate-600" /></label>
                <label className="block text-sm font-medium">Email ID<input readOnly value={eoi.customer.email ?? "Not provided"} className="mt-2 w-full rounded-lg border bg-slate-100 px-4 py-3 text-slate-600" /></label>
                <label className="block text-sm font-medium">Alternative email (optional)<input name="alternateEmail" form="eoi-submit" type="email" maxLength={191} className="mt-2 w-full rounded-lg border px-4 py-3" placeholder="Alternative email" /></label>
                <label className="block text-sm font-medium">Alternative mobile (optional)<input name="alternateMobile" form="eoi-submit" type="tel" inputMode="tel" maxLength={20} className="mt-2 w-full rounded-lg border px-4 py-3" placeholder="Alternative mobile" /></label>
                <label className="block text-sm font-medium">
                  Preferred apartment size
                  <select name="preferredUnitType" form="eoi-submit" defaultValue="" className="mt-2 w-full rounded-lg border bg-white px-4 py-3">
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

          <p className="text-xs leading-5 text-slate-500">
            Keep this link private. If you need help, contact your sales representative.
          </p>
        </div>
      </section>
    </main>
  );
}
