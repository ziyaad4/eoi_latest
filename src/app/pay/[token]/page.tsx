
import { connection } from "next/server";
import Link from "next/link";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

import { PaymentStatus } from "../../../generated/prisma/client";
import { prisma } from "../../../lib/prisma";

import {
  requestCustomerOtp,
  verifyCustomerOtp,
} from "./actions";

export const instant = false;

const OTP_COOKIE = "eoi_customer_otp";
const SESSION_COOKIE = "eoi_customer_session";

const unavailablePaymentStatuses = new Set<PaymentStatus>([
  PaymentStatus.PAID,
  PaymentStatus.FAILED,
  PaymentStatus.EXPIRED,
  PaymentStatus.REFUNDED,
]);

type SignedPayload = Record<string, unknown>;

function getSecret() {
  const secret = process.env.CUSTOMER_OTP_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("CUSTOMER_OTP_SECRET must be configured.");
  }

  return secret;
}

function sign(value: string) {
  return createHmac("sha256", getSecret())
    .update(value)
    .digest("hex");
}

function decodeSignedPayload(value: string): SignedPayload | null {
  const separator = value.lastIndexOf(".");

  if (separator < 1) {
    return null;
  }

  const encoded = value.slice(0, separator);
  const signature = value.slice(separator + 1);

  if (!/^[a-f0-9]{64}$/.test(signature)) {
    return null;
  }

  const expected = sign(encoded);

  if (
    !timingSafeEqual(
      Buffer.from(signature, "hex"),
      Buffer.from(expected, "hex"),
    )
  ) {
    return null;
  }

  try {
    const payload: unknown = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    );

    if (
      typeof payload !== "object" ||
      payload === null ||
      Array.isArray(payload)
    ) {
      return null;
    }

    return payload as SignedPayload;
  } catch {
    return null;
  }
}

function formatAmount(amount: unknown) {
  const numericAmount = Number(amount);

  if (!Number.isFinite(numericAmount)) {
    return "Amount unavailable";
  }

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(numericAmount);
}

function getErrorMessage(error: string | undefined) {
  switch (error) {
    case "invalid-mobile":
      return "Enter a valid mobile number.";

    case "verification-failed":
      return "We could not verify those details. Check your registered mobile number and try again.";

    case "invalid-otp":
      return "The OTP is incorrect. Please try again.";

    case "otp-expired":
      return "Your OTP or customer session has expired. Request a new verification code.";

    case "otp-locked":
      return "Too many incorrect attempts. Request a new verification code.";

    case "payment-unavailable":
      return "This payment link is no longer available.";

    default:
      return null;
  }
}

function InvalidLink() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-900">
          Payment link unavailable
        </h1>

        <p className="mt-3 text-sm leading-6 text-slate-600">
          This payment link is invalid, expired, or no longer available.
          Please contact the sales team for assistance.
        </p>

        <Link
          href="/"
          className="mt-6 inline-block rounded-lg bg-slate-900 px-5 py-3 text-sm font-medium text-white"
        >
          Go to home
        </Link>
      </section>
    </main>
  );
}

export default async function PaymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{
    error?: string;
    otp?: string;
    verified?: string;
  }>;
}) {
  // Request-time rendering: this page uses cookies and database data.
  await connection();

  const { token } = await params;
  const query = await searchParams;

  if (!/^[a-f0-9]{64}$/.test(token)) {
    return <InvalidLink />;
  }

  const payment = await prisma.payment.findFirst({
    where: {
      paymentLink: {
        endsWith: `/pay/${token}`,
      },
    },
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
          customer: {
            select: {
              fullName: true,
              mobileNumber: true,
            },
          },
          project: {
            select: {
              name: true,
            },
          },
        },
      },
    },
  });

  if (
    !payment ||
    unavailablePaymentStatuses.has(payment.status) ||
    payment.instrumentType
  ) {
    return <InvalidLink />;
  }

  const cookieStore = await cookies();
  const rawSession = cookieStore.get(SESSION_COOKIE)?.value;
  const session = rawSession
    ? decodeSignedPayload(rawSession)
    : null;

  const sessionValid =
    session !== null &&
    session.token === token &&
    session.paymentId === payment.id &&
    session.customerId === payment.eoi.customerId &&
    typeof session.expiresAt === "number" &&
    Date.now() < session.expiresAt;

  const errorMessage = getErrorMessage(query.error);

  if (sessionValid) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6">
        <section className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <header className="bg-slate-900 px-6 py-7 text-white sm:px-8">
            <p className="text-sm text-slate-300">
              EOI payment portal
            </p>

            <h1 className="mt-2 text-2xl font-semibold">
              Payment details
            </h1>

            <p className="mt-2 text-sm text-slate-300">
              Your mobile number has been verified.
            </p>
          </header>

          <div className="space-y-6 p-6 sm:p-8">
            <div>
              <p className="text-sm text-slate-500">
                Amount due
              </p>

              <p className="mt-1 text-3xl font-bold text-slate-900">
                {formatAmount(payment.amountDue)}
              </p>
            </div>

            <div className="grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
              <div>
                <p className="text-xs text-slate-500">
                  EOI reference
                </p>

                <p className="mt-1 break-all font-medium text-slate-900">
                  {payment.eoi.eoiNumber}
                </p>
              </div>

              <div>
                <p className="text-xs text-slate-500">
                  Payment status
                </p>

                <p className="mt-1 font-medium text-slate-900">
                  {payment.status.replaceAll("_", " ")}
                </p>
              </div>

              <div>
                <p className="text-xs text-slate-500">
                  Customer
                </p>

                <p className="mt-1 font-medium text-slate-900">
                  {payment.eoi.customer.fullName}
                </p>
              </div>

              <div>
                <p className="text-xs text-slate-500">
                  Registered mobile
                </p>

                <p className="mt-1 font-medium text-slate-900">
                  {payment.eoi.customer.mobileNumber}
                </p>
              </div>

              <div className="sm:col-span-2">
                <p className="text-xs text-slate-500">
                  Project
                </p>

                <p className="mt-1 font-medium text-slate-900">
                  {payment.eoi.project.name}
                </p>
              </div>

              <div>
                <p className="text-xs text-slate-500">
                  Amount already paid
                </p>

                <p className="mt-1 font-medium text-slate-900">
                  {formatAmount(payment.amountPaid)}
                </p>
              </div>
            </div>

            <Link
  href={`/pay/${token}/checkout`}
  className="block w-full rounded-xl bg-slate-900 px-4 py-3 text-center font-semibold text-white transition hover:bg-slate-700"
>
  Continue to Secure Checkout
</Link>

<div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
  <p className="font-medium text-blue-900">
    Secure payment
  </p>

  <p className="mt-1 text-sm leading-6 text-blue-800">
    You will be redirected to Razorpay Checkout to complete your
    payment. Your payment status will be updated after verification.
  </p>
</div>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4 sm:p-6">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm font-medium text-slate-500">
          EOI payment portal
        </p>

        <h1 className="mt-2 text-2xl font-semibold text-slate-900">
          Verify your mobile number
        </h1>

        <p className="mt-3 text-sm leading-6 text-slate-600">
          Enter the mobile number registered with your EOI. Verify
          your number to view your payment details.
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {errorMessage}
          </div>
        )}

        {query.otp === "sent" ? (
          <>
            <div className="mt-5 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
              A verification code has been generated. In local
              development, check the terminal running your Next.js
              server for the OTP.
            </div>

            <form
              action={verifyCustomerOtp.bind(null, token)}
              className="mt-6 space-y-4"
            >
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-700">
                  Six-digit OTP
                </span>

                <input
                  name="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  minLength={6}
                  maxLength={6}
                  required
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-200"
                  placeholder="Enter OTP"
                />
              </label>

              <button
                type="submit"
                className="w-full rounded-lg bg-slate-900 px-4 py-3 font-medium text-white transition hover:bg-slate-700"
              >
                Verify OTP
              </button>
            </form>

            <form
              action={requestCustomerOtp.bind(null, token)}
              className="mt-4 border-t border-slate-200 pt-4"
            >
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-slate-700">
                  Registered mobile number
                </span>

                <input
                  name="mobileNumber"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  pattern="[0-9]{10,15}"
                  minLength={10}
                  maxLength={15}
                  required
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-200"
                  placeholder="Enter registered mobile"
                />
              </label>

              <button
                type="submit"
                className="mt-3 w-full rounded-lg border border-slate-300 px-4 py-3 font-medium text-slate-700 hover:bg-slate-50"
              >
                Request a new OTP
              </button>
            </form>
          </>
        ) : (
          <form
            action={requestCustomerOtp.bind(null, token)}
            className="mt-6 space-y-5"
          >
            <label className="block">
              <span className="mb-2 block text-sm font-medium text-slate-700">
                Registered mobile number
              </span>

              <input
                name="mobileNumber"
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                pattern="[0-9]{10,15}"
                minLength={10}
                maxLength={15}
                required
                className="w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-200"
                placeholder="Enter registered mobile"
              />
            </label>

            <button
              type="submit"
              className="w-full rounded-lg bg-slate-900 px-4 py-3 font-medium text-white transition hover:bg-slate-700"
            >
              Send verification code
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-xs leading-5 text-slate-500">
          Your payment details will be displayed after successful verification.
        </p>
      </section>
    </main>
  );
}
