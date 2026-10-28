
"use client";

import { useState } from "react";
import { authClient } from "../lib/auth-client";

export default function StaffHeader() {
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
      <div className="staff-header-brand">
        <span className="staff-header-logo">EOI</span>
        <div>
          <strong>EOI Management</strong>
          <span>Capture &amp; Flat Allotment</span>
        </div>
      </div>

      <div className="staff-header-actions">
        <button
          type="button"
          onClick={handleLogout}
          disabled={loading}
          className="logout-button"
        >
          {loading ? "Signing out..." : "Logout"}
        </button>
      </div>

      {error && (
        <p className="logout-error" role="alert">
          {error}
        </p>
      )}
    </header>
  );
}
