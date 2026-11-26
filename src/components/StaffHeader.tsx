"use client";

import { useState } from "react";
import type { StaffRole } from "../generated/prisma/client";
import { authClient } from "../lib/auth-client";
import Icon from "./Icon";
import StaffPhotoPreview from "./StaffPhotoPreview";
import ThemeToggleButton from "./ThemeToggleButton";

const roleLabels: Record<StaffRole, string> = {
  ADMIN: "Administrator",
  SALES_EXECUTIVE: "Sales executive",
  SALES_MANAGER: "Sales manager",
  SITE_HEAD: "Site Head",
  FINANCE: "Finance",
  GRE: "Guest Relationship Executive",
  RSH: "Regional Sales Head",
};

export default function StaffHeader({
  fullName,
  role,
  image,
}: {
  fullName: string;
  role: StaffRole;
  image?: string | null;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const initials = fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  async function handleLogout() {
    setLoading(true);
    setError("");
    try {
      const result = await authClient.signOut();
      if (result.error) {
        setError("Unable to log out. Please try again.");
        setLoading(false);
        return;
      }
      window.location.replace("/");
    } catch {
      setError("Unable to log out. Please try again.");
      setLoading(false);
    }
  }

  return (
    <header className="staff-header">
      <div className="staff-header-context">
        <span className="staff-header-context-label">PROPERTY OPERATIONS</span>
        <strong>EOI Management</strong>
      </div>
      <div className="staff-header-actions">
        <ThemeToggleButton />
        <div
          className="staff-header-identity"
          style={{ display: "flex", alignItems: "center", gap: "0.625rem" }}
        >
          {image ? (
            <StaffPhotoPreview src={image} alt={fullName} size={34} />
          ) : (
            <span
              aria-hidden="true"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: "34px",
                height: "34px",
                borderRadius: "9999px",
                backgroundColor: "var(--surface-muted)",
                color: "var(--ink)",
                fontSize: "0.75rem",
                fontWeight: 600,
                flexShrink: 0,
              }}
            >
              {initials || "?"}
            </span>
          )}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span className="staff-header-identity-name">{fullName}</span>
            <span className="staff-header-identity-role">{roleLabels[role]}</span>
          </div>
        </div>
        <button type="button" onClick={handleLogout} disabled={loading} className="logout-button">
          <Icon name="logout" size={16} />{loading ? "Signing out…" : "Sign out"}
        </button>
      </div>
      {error && <p className="logout-error" role="alert">{error}</p>}
    </header>
  );
}
