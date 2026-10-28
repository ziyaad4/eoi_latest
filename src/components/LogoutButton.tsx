
"use client";

import { useState } from "react";
import { authClient } from "../lib/auth-client";

export default function LogoutButton() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogout() {
    setLoading(true);
    setError("");

    try {
      const result = await authClient.signOut();

      if (result.error) {
        setError("Logout failed. Please try again.");
        setLoading(false);
        return;
      }

      window.location.replace("/");
    } catch {
      setError("Logout failed. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleLogout}
        disabled={loading}
        className="logout-button"
      >
        {loading ? "Signing out..." : "Logout"}
      </button>

      {error && (
        <p role="alert" className="logout-error">
          {error}
        </p>
      )}
    </div>
  );
}
