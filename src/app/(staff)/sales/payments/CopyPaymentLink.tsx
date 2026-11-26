"use client";

import { useState } from "react";

export default function CopyPaymentLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="payment-record-details">
      <div className="payment-link-head">
        <strong>Payment link</strong>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={copyLink}
        >
          {copied ? "Copied!" : "Copy link"}
        </button>
      </div>
      <a href={url} target="_blank" rel="noreferrer" className="payment-link-url">
        {url}
      </a>
    </div>
  );
}
