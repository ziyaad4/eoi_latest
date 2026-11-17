"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "../lib/auth-client";

const slides = [
  { src: "/login/aqua-lakefront.jpg", caption: "Arvind Aqua City · Lakefront villas" },
  { src: "/login/aqua-central-lake.jpg", caption: "Arvind Aqua City · The central lake" },
  { src: "/login/aqua-boardwalk.jpg", caption: "Arvind Aqua City · Boardwalk by the water" },
  { src: "/login/aqua-clubhous.jpg", caption: "Arvind Aqua City · Clubhouse on the lake" },
];

export default function HomePage() {
  const router = useRouter();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeSlide, setActiveSlide] = useState(0);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const result = await authClient.getSession();
        if (active && result.data) window.location.replace("/dashboard");
      } catch (error) {
        console.error("Session check failed:", error);
      }
    }
    void checkSession();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % slides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, []);

  async function requestOtp() {
    setError("");
    const digits = phoneNumber.replace(/\D/g, "");
    const localPhone = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
    if (!/^[6-9]\d{9}$/.test(localPhone)) {
      setError("Please enter a valid 10-digit Indian mobile number.");
      return;
    }
    const normalizedPhone = `+91${localPhone}`;
    setPhoneNumber(normalizedPhone);
    setLoading(true);
    try {
      const result = await authClient.phoneNumber.sendOtp({ phoneNumber: normalizedPhone });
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
    const trimmedOtp = otp.trim();
    if (!/^\d{6}$/.test(trimmedOtp)) {
      setError("Please enter the 6-digit OTP.");
      return;
    }
    setLoading(true);
    try {
      const result = await authClient.phoneNumber.verify({
        phoneNumber: phoneNumber.trim(),
        code: trimmedOtp,
      });
      if (result.error) {
        setError(result.error.message || "OTP verification failed.");
        return;
      }
      window.location.replace("/dashboard");
    } catch {
      setError("OTP verification failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const activeCaption = slides[activeSlide].caption;

  return (
    <main className="estate-login">
      <div className="estate-login__backdrop" aria-hidden="true">
        {slides.map((slide, index) => (
          <div
            key={slide.src}
            className={`estate-login__slide${activeSlide === index ? " is-active" : ""}`}
            style={{ backgroundImage: `url("${slide.src}")` }}
          />
        ))}
        <div className="estate-login__shade" />
      </div>

      <section className="estate-login__story" aria-label="Arvind SmartSpaces">
        <div className="estate-login__brand">
          <span className="estate-login__monogram">A</span>
          <span className="estate-login__brand-copy">
            <strong>ARVIND SMARTSPACES</strong>
            <small>Lalbhai Group · Since 1897</small>
          </span>
        </div>

        <div className="estate-login__story-copy">
          <p className="estate-login__overline">ARVIND SMARTSPACES · STAFF WORKSPACE</p>
          <h1>From open land to <em>open doors.</em></h1>
          <p className="estate-login__intro">
            Capture interest, hold inventory and manage every step of the property journey.
          </p>
          <div className="estate-login__cities" aria-label="Operating cities">
            <span>Ahmedabad</span><span>Bengaluru</span><span>Pune</span><span>Vadodara</span>
          </div>
          <p className="estate-login__live">
            <i aria-hidden="true" />
            <span>Now selling · {activeCaption.replace("Arvind Aqua City · ", "")}</span>
          </p>
        </div>

        <div className="estate-login__story-footer">
          <span>PROPERTY OPERATIONS PLATFORM</span>
          <span>SECURE STAFF ACCESS</span>
        </div>
      </section>

      <section className="estate-login__auth" aria-label="Staff sign in">
        <div className="estate-login__card">
          <div className="estate-login__card-brand">
            <span className="estate-login__monogram">A</span>
            <span>ARVIND SMARTSPACES</span>
          </div>
          <p className="estate-login__eyebrow">{otpSent ? "MOBILE VERIFICATION" : "STAFF ACCESS"}</p>
          <h2>{otpSent ? "Enter the code" : "Welcome back"}</h2>
          <p className="estate-login__description">
            {otpSent
              ? `Enter the 6-digit OTP sent to ${phoneNumber}.`
              : "Sign in using your registered mobile number."}
          </p>

          <form
            className="estate-login__form"
            onSubmit={(event) => {
              event.preventDefault();
              void (otpSent ? verifyOtp() : requestOtp());
            }}
          >
            {!otpSent ? (
              <>
                <label htmlFor="mobile">Registered mobile number</label>
                <div className="estate-login__phone">
                  <span>+91</span>
                  <input
                    id="mobile"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    placeholder="10-digit mobile number"
                    value={phoneNumber.replace(/^\+91/, "")}
                    onChange={(event) => {
                      let digits = event.target.value.replace(/\D/g, "");
                      if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
                      else if (digits.length > 10) digits = digits.slice(0, 10);
                      setPhoneNumber(digits ? `+91${digits}` : "");
                      if (error) setError("");
                    }}
                    required
                  />
                </div>
                <button className="estate-login__submit" type="submit" disabled={loading}>
                  {loading ? "Sending OTP..." : "Continue with OTP"}
                  <span aria-hidden="true">→</span>
                </button>
              </>
            ) : (
              <>
                <label htmlFor="otp">6-digit OTP</label>
                <input
                  className="estate-login__otp"
                  id="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="Enter OTP"
                  value={otp}
                  onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  required
                />
                <button className="estate-login__submit" type="submit" disabled={loading}>
                  {loading ? "Verifying..." : "Verify and sign in"}
                  <span aria-hidden="true">→</span>
                </button>
                <button
                  type="button"
                  className="estate-login__change"
                  disabled={loading}
                  onClick={() => { setOtpSent(false); setOtp(""); setError(""); }}
                >
                  ← Change mobile number
                </button>
              </>
            )}
            {error && <p className="estate-login__error" role="alert">{error}</p>}
          </form>

          <p className="estate-login__notice">
            <span aria-hidden="true">●</span> Access is restricted to authorised staff members.
          </p>
        </div>
        <p className="estate-login__copyright">© Arvind SmartSpaces</p>
      </section>

    </main>
  );
}
