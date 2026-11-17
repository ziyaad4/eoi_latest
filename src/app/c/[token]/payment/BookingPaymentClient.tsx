"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./Payment.module.css";

type RazorpayPaymentSuccess = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

type Props = {
  token: string;
  offerNumber: string;
  projectName: string;
  customerEmail: string | null;
  dueNowPaise: string;
  totalAmountPaise: string;
  eoiPrepaymentPaise: string;
  successPath?: string;
};

function money(paise: string) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(paise) / 100);
}

async function loadRazorpay() {
  if (window.Razorpay) return true;
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load secure payment checkout."));
    document.body.appendChild(script);
  });
  return Boolean(window.Razorpay);
}

export default function BookingPaymentClient(props: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const successPath = props.successPath ?? `/c/${props.token}/kyc`;

  useEffect(() => {
    void loadRazorpay().catch(() => setError("Secure checkout could not be loaded. Check your connection and try again."));
  }, []);

  async function finalizeWithoutPayment() {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/allotment/payment/finalize", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: props.token }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not finalize booking.");
      router.push(successPath);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not finalize booking.");
    } finally {
      setPending(false);
    }
  }

  async function payNow() {
    setPending(true);
    setError("");
    setNotice("");
    try {
      const loaded = await loadRazorpay();
      if (!loaded || !window.Razorpay) throw new Error("Secure checkout is unavailable. Please try again.");
      const response = await fetch("/api/allotment/payment/create-order", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: props.token }),
      });
      const order = await response.json();
      if (!response.ok) throw new Error(order.error || "Could not start payment.");
      if (order.alreadyPaid) {
        router.push(successPath);
        return;
      }
      const checkout = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        name: order.name,
        description: order.description,
        order_id: order.orderId,
        prefill: { email: props.customerEmail ?? "" },
        theme: { color: "#0F5A5E" },
        handler: async (paymentResponse: RazorpayPaymentSuccess) => {
          const verification = await fetch("/api/allotment/payment/verify", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ token: props.token, ...(paymentResponse as Record<string, unknown>) }),
          });
          const result = await verification.json();
          if (!verification.ok) {
            setError(result.error || "Payment verification is pending. Do not pay again; refresh this page in a moment.");
            setPending(false);
            return;
          }
          router.push(successPath);
        },
        modal: {
          ondismiss: () => {
            setPending(false);
            setNotice("Checkout was closed. You can retry while your booking link and unit hold remain valid.");
          },
        },
      });
      checkout.on("payment.failed", (failure) => {
        const description = typeof failure === "object" && failure !== null && "error" in failure
          ? String((failure as { error?: { description?: string } }).error?.description ?? "")
          : "";
        setError(description || "Payment failed. Please retry or contact your Sales Manager.");
        setPending(false);
      });
      checkout.open();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start payment.");
      setPending(false);
    }
  }

  const dueNow = BigInt(props.dueNowPaise);
  return (
    <section className={styles.card}>
      <span className={styles.eyebrow}>BOOKING PAYMENT</span>
      <h1>Confirm your booking</h1>
      <p>Review the amount due now and complete your payment through Razorpay’s secure checkout.</p>
      <div className={styles.summary}>
        <div><span>Agreement value</span><strong>{money(props.totalAmountPaise)}</strong></div>
        <div><span>Less EOI prepayment</span><strong>−{money(props.eoiPrepaymentPaise)}</strong></div>
        <div className={styles.due}><span>Due now</span><strong>{money(props.dueNowPaise)}</strong></div>
      </div>
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {dueNow > 0n ? (
        <button className={styles.primaryButton} type="button" onClick={payNow} disabled={pending}>
          {pending ? "Preparing secure checkout…" : `Pay ${money(props.dueNowPaise)}`}
        </button>
      ) : (
        <button className={styles.primaryButton} type="button" onClick={finalizeWithoutPayment} disabled={pending}>
          {pending ? "Confirming…" : "Continue"}
        </button>
      )}
      <small>Offer {props.offerNumber} · {props.projectName}</small>
      <small>Payments are processed securely by Razorpay. Arvind SmartSpaces does not store your card or UPI credentials.</small>
    </section>
  );
}
