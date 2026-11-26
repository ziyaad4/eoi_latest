"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

export default function FloatingAlertToast({
  message,
  variant,
  durationMs = 3500,
}: {
  message: string | null;
  variant: "success" | "error";
  durationMs?: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    setDismissed(false);
  }, [message, variant]);

  useEffect(() => {
    if (!message || dismissed) return;
    const timer = window.setTimeout(() => {
      setDismissed(true);
      router.replace(pathname, { scroll: false });
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [message, dismissed, durationMs, router, pathname]);

  if (!message || dismissed) return null;

  const isSuccess = variant === "success";

  return (
    <div
      role={isSuccess ? "status" : "alert"}
      aria-live="polite"
      style={{
        position: "fixed",
        top: "20px",
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 10000,
        display: "flex",
        alignItems: "center",
        gap: "12px",
        minWidth: "min(92vw, 340px)",
        maxWidth: "min(92vw, 540px)",
        padding: "13px 16px",
        borderRadius: "12px",
        border: `1px solid ${isSuccess ? "var(--success-border)" : "var(--danger-border)"}`,
        backgroundColor: isSuccess ? "var(--success-bg)" : "var(--danger-bg)",
        color: isSuccess ? "var(--success-text)" : "var(--danger-text)",
        boxShadow: "0 12px 30px rgba(15, 23, 42, 0.16)",
        fontSize: "0.9rem",
        fontWeight: 600,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: "22px",
          height: "22px",
          borderRadius: "9999px",
          backgroundColor: isSuccess ? "var(--success-text)" : "var(--danger-text)",
          color: "#ffffff",
          fontSize: "0.75rem",
          fontWeight: 700,
          flexShrink: 0,
        }}
      >
        {isSuccess ? "✓" : "!"}
      </span>

      <span style={{ flex: 1, lineHeight: 1.45 }}>{message}</span>

      <button
        type="button"
        onClick={() => {
          setDismissed(true);
          router.replace(pathname, { scroll: false });
        }}
        aria-label="Dismiss notification"
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: "26px",
          height: "26px",
          minHeight: "26px",
          padding: 0,
          border: "none",
          borderRadius: "6px",
          background: "transparent",
          color: "inherit",
          fontSize: "1rem",
          lineHeight: 1,
          cursor: "pointer",
          flexShrink: 0,
        }}
      >
        ✕
      </button>
    </div>
  );
}
