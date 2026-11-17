"use client";

import { useState, useTransition } from "react";
import { createBookingLinkAction } from "./actions";
import styles from "./CostSheet.module.css";

export default function CreateBookingLinkButton({ offerId, costSheetId }: { offerId: string; costSheetId: string }) {
  const [result, setResult] = useState<{ linkUrl?: string; message: string; emailSent?: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  function createLink() {
    setResult(null);
    setCopied(false);
    startTransition(async () => {
      const response = await createBookingLinkAction(offerId, costSheetId);
      setResult(response);
    });
  }

  async function copyLink() {
    if (!result?.linkUrl) return;
    try {
      await navigator.clipboard.writeText(result.linkUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className={styles.linkAction}>
      <button type="button" className={styles.primaryButton} disabled={pending} onClick={createLink}>
        {pending ? "Creating secure link…" : "Create customer booking link"}
      </button>
      {result && <p className={result.linkUrl ? styles.successMessage : styles.errorMessage} role="status">{result.message}</p>}
      {result?.linkUrl && (
        <div className={styles.linkResult}>
          <input aria-label="Customer booking link" readOnly value={result.linkUrl} onFocus={(event) => event.currentTarget.select()} />
          <button type="button" className={styles.secondaryButton} onClick={copyLink}>{copied ? "Copied" : "Copy link"}</button>
        </div>
      )}
    </div>
  );
}
