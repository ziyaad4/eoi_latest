import { connection } from "next/server";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PaymentStatus } from "../../../../generated/prisma/client";
import { prisma } from "../../../../lib/prisma";
import { getVerificationSession, isVerificationSession } from "../../../../lib/verification";
import ReceiptActions from "./ReceiptActions";

export const instant = false;

function formatAmount(amount: unknown) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

export default async function PaymentResultPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ outcome?: string; method?: string }>;
}) {
  await connection();

  const { token } = await params;
  const query = await searchParams;
  if (!/^[a-f0-9]{64}$/.test(token)) redirect("/pay");

  const validOutcomes = ["SUCCESS", "FAILED", "PENDING"] as const;
  const validMethods = ["UPI", "Card", "Net Banking", "Razorpay"] as const;
  const outcome = validOutcomes.find((item) => item === query.outcome);
  const method = validMethods.find((item) => item === query.method);
  if (!outcome || !method) redirect(`/pay/${token}/checkout`);

  const session = await getVerificationSession("payment");
  if (!session || session.token !== token) {
    redirect(`/pay/${token}?error=otp-expired`);
  }

  const payment = await prisma.payment.findFirst({
    where: {
      id: session.resourceId,
      paymentLink: { endsWith: `/pay/${token}` },
    },
    select: {
      amountDue: true,
      amountPaid: true,
      status: true,
      instrumentType: true,
      gatewayPaymentId: true,
      paidAt: true,
      eoi: {
        select: {
          customerId: true,
          eoiNumber: true,
          customer: { select: { fullName: true, email: true, mobileNumber: true } },
          project: { select: { name: true } },
        },
      },
    },
  });

  if (
    !payment ||
    !isVerificationSession(session, "payment", token, session.resourceId, payment.eoi.customerId) ||
    payment.eoi.customerId !== session.customerId
  ) {
    redirect(`/pay/${token}?error=payment-unavailable`);
  }

  const isRealRazorpayPayment = method === "Razorpay";
  const isPaid = payment.status === PaymentStatus.PAID;
  const isSuccessful = outcome === "SUCCESS" && isPaid;

  const title = isRealRazorpayPayment
    ? isSuccessful
      ? "Payment successful"
      : "Payment status requires attention"
    : outcome === "SUCCESS"
      ? "Demo payment successful"
      : outcome === "FAILED"
        ? "Demo payment failed"
        : "Demo payment pending";

  const description = isRealRazorpayPayment
    ? isSuccessful
      ? "Your payment has been verified successfully with Razorpay and recorded against your EOI. No further payment is required."
      : "Razorpay returned a payment response, but the recorded payment status is not PAID. Please contact the sales team before trying another payment."
    : outcome === "SUCCESS"
      ? isPaid
        ? "The success outcome was simulated and the payment record has been marked as PAID for testing. No real payment was collected."
        : "The selected outcome was SUCCESS, but the database payment status is not PAID. Please verify the payment record."
      : outcome === "FAILED"
        ? "The failure outcome was simulated. No real payment was attempted."
        : "The pending outcome was simulated. No real payment was attempted.";

  const paymentMethod = payment.instrumentType
    ? payment.instrumentType.replaceAll("_", " ")
    : method;

  return (
    <main className="payment-portal-page flex min-h-screen items-center justify-center bg-slate-50 p-4 sm:p-6 print:min-h-0 print:bg-white print:p-0">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 print:max-w-none print:border-0 print:p-0 print:shadow-none">
        <p className="text-sm font-semibold uppercase tracking-widest text-blue-700">EOI Portal · Payment receipt</p>
        <div className={`mt-4 rounded-xl p-4 ${isSuccessful ? "border border-green-200 bg-green-50" : "border border-amber-200 bg-amber-50"} print:border-0 print:bg-white print:p-0`}>
          <h1 className={`text-2xl font-bold ${isSuccessful ? "text-green-900" : "text-amber-900"}`}>{title}</h1>
          <p className={`mt-2 text-sm leading-6 ${isSuccessful ? "text-green-800" : "text-amber-800"}`}>{description}</p>
        </div>

        <div className="mt-6 rounded-xl bg-slate-50 p-5 print:bg-white print:p-0">
          <p className="text-sm text-slate-500">Customer</p>
          <p className="mt-1 font-medium">{payment.eoi.customer.fullName}</p>
          {payment.eoi.customer.email && <p className="mt-1 text-sm text-slate-600">{payment.eoi.customer.email}</p>}
          <p className="mt-1 text-sm text-slate-600">{payment.eoi.customer.mobileNumber}</p>

          <p className="mt-4 text-sm text-slate-500">Project</p>
          <p className="mt-1 font-medium">{payment.eoi.project.name}</p>
          <p className="mt-4 text-sm text-slate-500">Amount due</p>
          <p className="mt-1 text-3xl font-bold">{formatAmount(payment.amountDue)}</p>
          <p className="mt-4 text-xs text-slate-500">Amount paid</p>
          <p className="mt-1 font-medium">{formatAmount(payment.amountPaid)}</p>
          <p className="mt-4 text-xs text-slate-500">EOI reference</p>
          <p className="mt-1 break-all font-medium">{payment.eoi.eoiNumber}</p>
          <p className="mt-4 text-xs text-slate-500">Payment method</p>
          <p className="mt-1 font-medium">{paymentMethod}</p>
          <p className="mt-4 text-xs text-slate-500">Payment status</p>
          <p className="mt-1 font-medium">{payment.status.replaceAll("_", " ")}</p>
          {payment.gatewayPaymentId && (
            <>
              <p className="mt-4 text-xs text-slate-500">Gateway payment reference</p>
              <p className="mt-1 break-all font-medium">{payment.gatewayPaymentId}</p>
            </>
          )}
          {payment.paidAt && (
            <>
              <p className="mt-4 text-xs text-slate-500">Paid on</p>
              <p className="mt-1 font-medium">{payment.paidAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</p>
            </>
          )}
          {isSuccessful && (
            <p className="mt-5 border-t border-slate-200 pt-4 text-xs text-slate-500">
              This receipt confirms the payment recorded against the EOI in the EOI Portal.
            </p>
          )}
        </div>

        {isSuccessful && (
          <>
            <ReceiptActions
              customerName={payment.eoi.customer.fullName}
              customerMobile={payment.eoi.customer.mobileNumber}
              eoiNumber={payment.eoi.eoiNumber}
              projectName={payment.eoi.project.name}
              amountPaid={formatAmount(payment.amountPaid)}
              paymentReference={payment.gatewayPaymentId ?? ""}
              paidOn={payment.paidAt?.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) ?? "Not available"}
            />
            <p className="mt-4 text-center text-xs text-slate-500 print:hidden">
              {payment.eoi.customer.email
                ? `Receipt email is sent automatically when Gmail SMTP is configured: ${payment.eoi.customer.email}`
                : "No customer email is saved, so an email receipt cannot be sent."}
            </p>
          </>
        )}

        <div className="mt-6 print:hidden">
          {isPaid ? (
            <Link href="/" className="block rounded-lg bg-slate-900 px-4 py-3 text-center text-sm font-semibold text-white hover:bg-slate-700">
              Return to home
            </Link>
          ) : (
            <Link href={`/pay/${token}/checkout`} className="block rounded-lg bg-slate-900 px-4 py-3 text-center text-sm font-semibold text-white hover:bg-slate-700">
              Return to checkout
            </Link>
          )}
        </div>
      </section>
    </main>
  );
}
