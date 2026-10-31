
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";


type RazorpayPaymentFailureResponse = {
  error?: {
    code?: string;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
    metadata?: Record<string, string>;
  };
};

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (
        event: string,
        callback: (response: RazorpayPaymentFailureResponse) => void,
      ) => void;
    };
  }
}


type Props = {
  token: string;
  amountDue: string;
  eoiNumber: string;
  projectName: string;
  error?: string;
};

export default function CheckoutClient({
  token,
  amountDue,
  eoiNumber,
  projectName,
  error,
}: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function startPayment() {
    if (loading) return;

    setLoading(true);
    setMessage("");

    try {
      const scriptLoaded = await new Promise<boolean>((resolve) => {
        if (window.Razorpay) {
          resolve(true);
          return;
        }

        const existing = document.querySelector<HTMLScriptElement>(
          'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
        );

        const script = existing ?? document.createElement("script");
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);

        if (!existing) document.body.appendChild(script);
      });

      if (!scriptLoaded || !window.Razorpay) {
        throw new Error("Could not load Razorpay Checkout. Please try again.");
      }

      const orderResponse = await fetch("/api/payments/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      const order = await orderResponse.json();

      if (!orderResponse.ok) {
        throw new Error(order.error || "Could not create payment order.");
      }

      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: order.name,
        description: order.description,
        order_id: order.orderId,
        theme: { color: "#64283e" },
        handler: async (response: {
          razorpay_payment_id: string;
          razorpay_order_id: string;
          razorpay_signature: string;
        }) => {
          try {
            setMessage("Verifying your payment securely...");

            const verifyResponse = await fetch("/api/payments/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(response),
            });

            const result = await verifyResponse.json();

            if (!verifyResponse.ok || !result.success) {
              setMessage(
                result.error ||
                  "Payment verification is pending. Please contact support before retrying.",
              );
              setLoading(false);
              return;
            }

            router.push(`/pay/${token}/result?outcome=SUCCESS&method=Razorpay`);
          } catch {
            setMessage(
              "We couldn't confirm the payment response. Please contact support and do not pay again until the status is checked.",
            );
            setLoading(false);
          }
        },
        modal: {
          ondismiss: () => {
            setLoading(false);
            setMessage("Checkout closed. You can try again when ready.");
          },
        },
      });

      checkout.on("payment.failed", () => {
        setMessage(
          "Razorpay reported that this attempt failed. You can try again, or contact support if money appears to have been deducted.",
        );
        setLoading(false);
      });

      checkout.open();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to start checkout.",
      );
      setLoading(false);
    }
  }

  return (
    <main className="payment-portal-page min-h-screen bg-slate-50 px-4 py-10 text-slate-900 sm:px-6">
      <div className="mx-auto max-w-xl">
        <a
          href={`/pay/${token}`}
          className="mb-6 inline-block text-sm font-medium text-blue-700 hover:underline"
        >
          ← Back to payment details
        </a>

        <div className="mb-6 text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-700">
            EOI Portal
          </p>
          <h1 className="mt-3 text-3xl font-bold">Secure Checkout</h1>
          <p className="mt-2 text-sm text-slate-500">
            Complete your payment using Razorpay Test Mode.
          </p>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
            <p className="font-semibold text-blue-900">Test environment</p>
            <p className="mt-1 text-sm text-blue-800">
              Use Razorpay&apos;s official test payment details. Test Mode does not
              transfer real money.
            </p>
          </div>

          <div className="mt-6 rounded-xl bg-slate-50 p-5">
            <p className="text-sm text-slate-500">Amount due</p>
            <p className="mt-1 text-3xl font-bold">{amountDue}</p>

            <p className="mt-3 text-xs text-slate-500">EOI reference</p>
            <p className="mt-1 break-all text-sm font-medium">{eoiNumber}</p>

            <p className="mt-3 text-xs text-slate-500">Project</p>
            <p className="mt-1 text-sm font-medium">{projectName}</p>
          </div>

          {error && (
            <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {error === "payment-unavailable"
                ? "This payment is no longer available."
                : "We couldn't open your payment. Please try again."}
            </p>
          )}

          {message && (
            <p role="status" className="mt-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
              {message}
            </p>
          )}

          <button
            type="button"
            onClick={startPayment}
            disabled={loading}
            className="mt-6 w-full rounded-xl bg-blue-700 px-4 py-3 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Please wait..." : `Pay ${amountDue} with Razorpay`}
          </button>

          <p className="mt-4 text-center text-xs text-slate-500">
            Never share your UPI PIN, OTP, or banking password with anyone.
          </p>
        </section>
      </div>
    </main>
  );
}
