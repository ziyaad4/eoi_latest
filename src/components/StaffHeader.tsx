"use client";

import { useState } from "react";
import type { StaffRole } from "../generated/prisma/client";
import { authClient } from "../lib/auth-client";
import Icon from "./Icon";

const roleLabels: Record<StaffRole, string> = {
  ADMIN: "Administrator",
  SALES_EXECUTIVE: "Sales executive",
  SALES_MANAGER: "Sales manager",
  SITE_HEAD: "Site Head",
  FINANCE: "Finance",
  GRE: "Guest Relationship Executive",
  RSH: "Regional Sales Head",
};

export default function StaffHeader({ fullName, role }: { fullName: string; role: StaffRole }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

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
        <div className="staff-header-identity">
          <span className="staff-header-identity-name">{fullName}</span>
          <span className="staff-header-identity-role">{roleLabels[role]}</span>
        </div>
        <button type="button" onClick={handleLogout} disabled={loading} className="logout-button">
          <Icon name="logout" size={16} />{loading ? "Signing out…" : "Sign out"}
        </button>
      </div>
      {error && <p className="logout-error" role="alert">{error}</p>}
    </header>
  );
}
