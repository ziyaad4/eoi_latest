"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "../../lib/auth-client";

export default function LoginPage() {
  const router = useRouter();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [code, setCode] = useState("");
  const [otpSend, setOtpSend] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      const { data, error } = await authClient.getSession();
      if (active && data && !error) window.location.replace("/dashboard");
    }
    void checkSession();
    return () => { active = false; };
  }, []);

  async function sendOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setLoading(true);
    const result = await authClient.phoneNumber.sendOtp({ phoneNumber: phoneNumber.trim() });
    setLoading(false);
    if (result.error) {
      setMessage(result.error.message || "Could not send the one-time password.");
      return;
    }
    setOtpSend(true);
    setMessage("A one-time password has been sent.");
  }

  async function verifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setLoading(true);
    const result = await authClient.phoneNumber.verify({
      phoneNumber: phoneNumber.trim(),
      code: code.trim(),
    });
    setLoading(false);
    if (result.error) {
      setMessage(result.error.message || "The one-time password could not be verified.");
      return;
    }
    router.replace("/dashboard");
  }

  return (
    <main className="login-page">
      <section className="login-brand">
        <div className="brand-content">
          <div className="brand-logo">E</div>
          <p className="brand-tag">PROPERTY OPERATIONS</p>
          <h1>Every property journey, in one place.</h1>
          <p className="brand-description">
            A connected workspace for customer enquiries, expressions of interest,
            inventory, approvals and payment operations.
          </p>
          <div className="brand-footer">A secure workspace for your team</div>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="mobile-logo">EstateOS</div>
          <p className="login-eyebrow">STAFF ACCESS</p>
          <h2>{otpSend ? "Verify your number" : "Welcome back"}</h2>
          <p className="login-description">
            {otpSend
              ? `Enter the one-time password sent to ${phoneNumber}.`
              : "Sign in with the mobile number registered to your staff account."}
          </p>

          {!otpSend ? (
            <form className="login-form" onSubmit={sendOtp}>
              <label htmlFor="phoneNumber">Registered mobile number</label>
              <input
                id="phoneNumber"
                type="tel"
                autoComplete="tel"
                placeholder="+91XXXXXXXXXX"
                value={phoneNumber}
                onChange={(event) => setPhoneNumber(event.target.value)}
                required
              />
              <button type="submit" disabled={loading}>
                {loading ? "Sending…" : "Send one-time password"}
              </button>
            </form>
          ) : (
            <form className="login-form" onSubmit={verifyOtp}>
              <label htmlFor="code">One-time password</label>
              <input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="Enter your code"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                required
              />
              <button type="submit" disabled={loading || code.length !== 6}>
                {loading ? "Verifying…" : "Verify and sign in"}
              </button>
              <button type="button" className="secondary-login-button" onClick={() => { setOtpSend(false); setCode(""); setMessage(""); }}>
                Change mobile number
              </button>
            </form>
          )}

          {message && <p className="login-feedback" role="status">{message}</p>}
          <p className="login-notice">Access is restricted to authorised staff members.</p>
        </div>
        <footer className="login-footer">EstateOS · Property operations</footer>
      </section>
    </main>
  );
}
