"use client";

import { useState, useTransition } from "react";
import { createBalancePaymentLinkAction } from "./actions";
import styles from "./PaymentEntry.module.css";

export default function BalancePaymentLinkButton({ offerId }: { offerId: string }) {
  const [result, setResult] = useState<{ linkUrl: string; message: string } | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  function createLink() {
    setError("");
    setResult(null);
    startTransition(async () => {
      const response = await createBalancePaymentLinkAction(offerId);
      if (!response.success) {
        setError(response.message);
        return;
      }
      setResult({ linkUrl: response.linkUrl, message: response.message });
    });
  }

  async function copyLink() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.linkUrl);
      setCopied(true);
    } catch {
      setError("Could not copy automatically. Select and copy the link above.");
    }
  }

  return (
    <div className={styles.balanceLink}>
      <button type="button" className={styles.secondaryButton} onClick={createLink} disabled={pending}>
        {pending ? "Creating secure link…" : "Create balance payment link"}
      </button>
      {error && <p role="alert">{error}</p>}
      {result && (
        <div className={styles.linkResult}>
          <strong>{result.message}</strong>
          <input readOnly value={result.linkUrl} aria-label="Balance payment link" onFocus={(event) => event.currentTarget.select()} />
          <button type="button" onClick={copyLink}>{copied ? "Copied" : "Copy link"}</button>
        </div>
      )}
    </div>
  );
}
