
import { connection } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PaymentStatus } from "../../../../generated/prisma/client";
import { prisma } from "../../../../lib/prisma";

export const instant = false;

const SESSION_COOKIE = "eoi_customer_session";

const unavailablePaymentStatuses = new Set<PaymentStatus>([
  PaymentStatus.PAID,
  PaymentStatus.FAILED,
  PaymentStatus.EXPIRED,
  PaymentStatus.REFUNDED,
]);

function decodeSession(value: string) {
  const separator = value.lastIndexOf(".");

  if (separator < 1) return null;

  const encoded = value.slice(0, separator);
  const signature = value.slice(separator + 1);
  const secret = process.env.CUSTOMER_OTP_SECRET;

  if (!secret || secret.length < 32 || !/^[a-f0-9]{64}$/.test(signature)) {
    return null;
  }

  const expected = createHmac("sha256", secret)
    .update(encoded)
    .digest("hex");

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

    return payload as Record<string, unknown>;
  } catch {
    return null;
  }
}

function formatAmount(amount: unknown) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

export default async function DemoPaymentResultPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ outcome?: string; method?: string }>;
}) {
  await connection();

  const { token } = await params;
  const query = await searchParams;

  if (!/^[a-f0-9]{64}$/.test(token)) {
    redirect("/pay");
  }

  const validOutcomes = ["SUCCESS", "FAILED", "PENDING"] as const;
  const validMethods = ["UPI", "Card", "Net Banking"] as const;

  const outcome = validOutcomes.find((item) => item === query.outcome);
  const method = validMethods.find((item) => item === query.method);

  if (!outcome || !method) {
    redirect(`/pay/${token}/checkout`);
  }

  const cookieStore = await cookies();
  const rawSession = cookieStore.get(SESSION_COOKIE)?.value;
  const session = rawSession ? decodeSession(rawSession) : null;

  if (
    !session ||
    session.token !== token ||
    typeof session.paymentId !== "string" ||
    typeof session.customerId !== "string" ||
    typeof session.expiresAt !== "number" ||
    Date.now() >= session.expiresAt
  ) {
    redirect(`/pay/${token}?error=otp-expired`);
  }

  const payment = await prisma.payment.findFirst({
    where: {
      id: session.paymentId,
      paymentLink: { endsWith: `/pay/${token}` },
    },
    select: {
      amountDue: true,
      status: true,
      instrumentType: true,
      eoi: {
        select: {
          customerId: true,
          eoiNumber: true,
        },
      },
    },
  });

  if (
  !payment ||
  payment.eoi.customerId !== session.customerId ||
  payment.instrumentType
) {
  redirect(`/pay/${token}?error=payment-unavailable`);
}

  const resultDetails = {
  SUCCESS: {
    title: "Demo payment successful",
    message:
      payment.status === PaymentStatus.PAID
        ? "The success outcome was simulated and the payment record has been marked as PAID for testing. No real payment was collected."
        : "The selected outcome was SUCCESS, but the database payment status is not PAID. Please verify the payment record.",
  },
  FAILED: {
    title: "Demo payment failed",
    message:
      payment.status === PaymentStatus.FAILED
        ? "The failure outcome was simulated and the payment record has been marked as FAILED. No real payment was attempted."
        : "The selected outcome was FAILED. The current payment status is shown above.",
  },
  PENDING: {
    title: "Demo payment pending",
    message:
      "The pending outcome was simulated. The current payment status is shown above.",
  },
}[outcome];

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4 sm:p-6">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-widest text-blue-700">
          EOI Portal · Demo
        </p>

        <h1 className="mt-3 text-2xl font-bold text-slate-900">
          {resultDetails.title}
        </h1>

        <div className="mt-6 rounded-xl bg-slate-50 p-5">
          <p className="text-sm text-slate-500">Simulation amount</p>
          <p className="mt-1 text-3xl font-bold">
            {formatAmount(payment.amountDue)}
          </p>

          <p className="mt-4 text-xs text-slate-500">EOI reference</p>
          <p className="mt-1 break-all font-medium">
            {payment.eoi.eoiNumber}
          </p>

          <p className="mt-4 text-xs text-slate-500">Selected method</p>
          <p className="mt-1 font-medium">{method}</p>

          <p className="mt-4 text-xs text-slate-500">Actual payment status</p>
          <p className="mt-1 font-medium">
            {payment.status.replaceAll("_", " ")}
          </p>
        </div>

        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="font-semibold text-amber-900">
            Demo result only
          </p>
          <p className="mt-1 text-sm leading-6 text-amber-800">
            {resultDetails.message}
          </p>
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Link
            href={`/pay/${token}/checkout`}
            className="rounded-lg bg-slate-900 px-4 py-3 text-center text-sm font-semibold text-white hover:bg-slate-700"
          >
            Try another outcome
          </Link>

          <Link
            href={`/pay/${token}`}
            className="rounded-lg border border-slate-300 px-4 py-3 text-center text-sm font-semibold hover:bg-slate-50"
          >
            Payment details
          </Link>
        </div>
      </section>
    </main>
  );
}
