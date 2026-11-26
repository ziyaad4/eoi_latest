"use client";

import { useState } from "react";

function formatShortRef(ref: string) {
  if (ref.length <= 18) return ref;
  return `${ref.slice(0, 12)}…${ref.slice(-6)}`;
}

export default function CopyRefButton({
  value,
  label,
}: {
  value: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <span className="payment-ref-chip">
      <code>{label ?? formatShortRef(value)}</code>
      <button
        type="button"
        className="payment-ref-copy-btn"
        onClick={handleCopy}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </span>
  );
}
