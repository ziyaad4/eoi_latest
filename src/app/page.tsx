
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "../lib/auth-client";
import { useEffect } from "react";

export default function HomePage() {
  const router = useRouter();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
  let active = true;

  async function checkSession() {
    try {
      const result = await authClient.getSession();

      if (active && result.data) {
        window.location.replace("/dashboard");
      }
    } catch (error) {
      console.error("Session check failed:", error);
    }
  }

  void checkSession();

  return () => {
    active = false;
  };
}, []);

  async function requestOtp() {
    setError("");

    const normalizedPhone = phoneNumber.trim();

    if (!/^\+91\d{10}$/.test(normalizedPhone)) {
      setError("Enter a valid Indian mobile number, including +91.");
      return;
    }

    setLoading(true);

    try {
      const result = await authClient.phoneNumber.sendOtp({
        phoneNumber: normalizedPhone,
      });

      if (result.error) {
        setError(result.error.message || "Unable to send OTP.");
        return;
      }

      setOtpSent(true);
    } catch {
      setError("Unable to send OTP. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function verifyOtp() {
    setError("");

    if (!/^\d{6}$/.test(otp)) {
      setError("Enter the 6-digit OTP.");
      return;
    }

    setLoading(true);

    try {
      const result = await authClient.phoneNumber.verify({
        phoneNumber: phoneNumber.trim(),
        code: otp,
      });

      if (result.error) {
        setError(result.error.message || "OTP verification failed.");
        return;
      }

      router.push("/dashboard");
    } catch {
      setError("OTP verification failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-brand">
        <div className="brand-content">
          <div className="brand-logo">EOI</div>
          <p className="brand-tag">PROPERTY MANAGEMENT</p>
          <h1>
            EOI Capture &amp;
            <br />
            Flat Allotment
          </h1>
          <p className="brand-description">
            Your workspace for managing expressions of interest,
            inventory, approvals, and flat allotments.
          </p>
          <div className="brand-footer">Secure Staff Portal</div>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="mobile-logo">EOI Portal</div>
          <p className="login-eyebrow">STAFF ACCESS</p>
          <h2>{otpSent ? "Verify your number" : "Welcome back"}</h2>
          <p className="login-description">
            {otpSent
              ? `Enter the OTP sent to ${phoneNumber}.`
              : "Sign in using your registered mobile number."}
          </p>

          <form
            className="login-form"
            onSubmit={(event) => {
              event.preventDefault();
              void (otpSent ? verifyOtp() : requestOtp());
            }}
          >
            {!otpSent ? (
              <>
                <label htmlFor="mobile">Registered mobile number</label>
                <div className="mobile-input">
                  <span>+91</span>
                  <input
                    id="mobile"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder="10-digit mobile number"
                    value={phoneNumber.replace(/^\+91/, "")}
                    onChange={(event) => {
                      const digits = event.target.value.replace(/\D/g, "").slice(0, 10);
                      setPhoneNumber(digits ? `+91${digits}` : "");
                    }}
                    required
                  />
                </div>
                <button type="submit" disabled={loading}>
                  {loading ? "Sending OTP..." : "Continue with OTP"}
                </button>
              </>
            ) : (
              <>
                <label htmlFor="otp">6-digit OTP</label>
                <input
                  id="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="Enter OTP"
                  value={otp}
                  onChange={(event) =>
                    setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  required
                />
                <button type="submit" disabled={loading}>
                  {loading ? "Verifying..." : "Verify and sign in"}
                </button>
                <button
                  type="button"
                  className="secondary-login-button"
                  disabled={loading}
                  onClick={() => {
                    setOtpSent(false);
                    setOtp("");
                    setError("");
                  }}
                >
                  Change mobile number
                </button>
              </>
            )}

            {error && <p className="login-error" role="alert">{error}</p>}
          </form>

          <p className="login-notice">
            Access is restricted to authorized staff members.
          </p>
        </div>

        <footer className="login-footer">EOI Management System</footer>
      </section>
    </main>
  );
}
