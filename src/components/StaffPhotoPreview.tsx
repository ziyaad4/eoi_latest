"use client";

import { useEffect, useState } from "react";

export default function StaffPhotoPreview({
  src,
  alt,
  size = 36,
}: {
  src: string;
  alt: string;
  size?: number;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={`View full photo of ${alt}`}
        aria-label={`View full photo of ${alt}`}
        style={{
          padding: 0,
          border: "none",
          background: "transparent",
          cursor: "zoom-in",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: "9999px",
          flexShrink: 0,
        }}
      >
        <img
          src={src}
          alt={alt}
          width={size}
          height={size}
          style={{
            width: `${size}px`,
            height: `${size}px`,
            borderRadius: "9999px",
            objectFit: "cover",
            display: "block",
          }}
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Full photo of ${alt}`}
          onClick={() => setOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            backgroundColor: "rgba(15, 23, 42, 0.82)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "1.5rem",
            cursor: "zoom-out",
          }}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{
              position: "relative",
              maxWidth: "min(90vw, 560px)",
              maxHeight: "85vh",
              backgroundColor: "#0f172a",
              borderRadius: "0.75rem",
              padding: "0.75rem",
              boxShadow: "0 20px 45px rgba(0, 0, 0, 0.45)",
              cursor: "default",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "1rem",
                marginBottom: "0.5rem",
                color: "#f8fafc",
                fontSize: "0.9rem",
                fontWeight: 600,
              }}
            >
              <span>{alt}</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close photo preview"
                style={{
                  border: "1px solid rgba(248, 250, 252, 0.25)",
                  background: "rgba(255, 255, 255, 0.1)",
                  color: "#f8fafc",
                  borderRadius: "0.375rem",
                  padding: "0.2rem 0.6rem",
                  fontSize: "0.8rem",
                  cursor: "pointer",
                }}
              >
                Close
              </button>
            </div>
            <img
              src={src}
              alt={alt}
              style={{
                display: "block",
                maxWidth: "100%",
                maxHeight: "72vh",
                borderRadius: "0.5rem",
                objectFit: "contain",
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}
