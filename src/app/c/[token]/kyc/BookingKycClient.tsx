"use client";

import Link from "next/link";
import { useState } from "react";
import styles from "./Kyc.module.css";
import KycDocumentUpload from "./KycDocumentUpload";

type DigiLockerEvent = { type?: string };
type DigiLockerListener = { onEvent(event: DigiLockerEvent): void };
type DigiLockerSdkApi = {
  EventListener: new () => DigiLockerListener;
  setEventListener(listener: DigiLockerListener): void;
  setAPIKey(apiKey: string): void;
  open(options: {
    session_id: string;
    brand: { name: string; logo_url: string };
    theme: { mode: "light" | "dark"; seed: string };
  }): void;
};

declare global { interface Window { DigilockerSDK?: DigiLockerSdkApi } }

type Applicant = {
  id: string;
  fullName: string;
  isPrimary: boolean;
  residenceType: string;
  panLast4: string | null;
  aadhaarLast4: string | null;
  panVerified: boolean;
  aadhaarVerified: boolean;
  passportVerified: boolean;
  panAcknowledgementVerified: boolean;
  nriStatusVerified: boolean;
  internationalAddressVerified: boolean;
  panFailureReason: string | null;
  aadhaarFailureReason: string | null;
};

export default function BookingKycClient({ token, offerNumber, projectName, applicants: initialApplicants }: {
  token: string;
  offerNumber: string;
  projectName: string;
  applicants: Applicant[];
}) {
  const [applicants, setApplicants] = useState(initialApplicants);
  const [panValues, setPanValues] = useState<Record<string, string>>({});
  const [consents, setConsents] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const allVerified = applicants.every((applicant) => applicant.residenceType === "NRI"
    ? (applicant.panVerified || applicant.panAcknowledgementVerified) && applicant.passportVerified && applicant.nriStatusVerified && applicant.internationalAddressVerified
    : applicant.panVerified && applicant.aadhaarVerified);

  function setMessage(id: string, message: string) {
    setMessages((current) => ({ ...current, [id]: message }));
  }

  async function verifyPan(applicantId: string) {
    setBusy(`${applicantId}:PAN`);
    setMessage(applicantId, "");
    try {
      const response = await fetch("/api/allotment/kyc/pan/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, applicantId, pan: panValues[applicantId] ?? "", consent: Boolean(consents[applicantId]) }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error ?? result.message ?? "PAN verification failed.");
      setApplicants((current) => current.map((applicant) => applicant.id === applicantId ? { ...applicant, panVerified: true } : applicant));
      setMessage(applicantId, "PAN verified successfully.");
    } catch (error) {
      setMessage(applicantId, error instanceof Error ? error.message : "PAN verification failed.");
    } finally {
      setBusy(null);
    }
  }

  async function loadSdk() {
    if (window.DigilockerSDK) return;
    const existing = document.querySelector<HTMLScriptElement>('script[data-digilocker-sdk="true"]');
    if (existing?.dataset.loaded === "true") return;
    await new Promise<void>((resolve, reject) => {
      const script = existing ?? document.createElement("script");
      const onLoad = () => { script.dataset.loaded = "true"; resolve(); };
      const onError = () => { script.remove(); reject(new Error("DigiLocker SDK failed to load.")); };
      script.addEventListener("load", onLoad, { once: true });
      script.addEventListener("error", onError, { once: true });
      if (!existing) {
        script.src = "https://sdk.sandbox.co.in/kyc/digilocker/sdk.js";
        script.async = true;
        script.dataset.digilockerSdk = "true";
        document.body.appendChild(script);
      }
    });
  }

  async function startAadhaar(applicantId: string) {
    setBusy(`${applicantId}:AADHAAR`);
    setMessage(applicantId, "");
    try {
      const response = await fetch("/api/allotment/kyc/digilocker/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, applicantId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not start DigiLocker.");
      if (typeof result.sessionId !== "string" || typeof result.apiKey !== "string" ||
          typeof result.logoUrl !== "string" || !result.logoUrl.startsWith("https://")) {
        throw new Error("DigiLocker configuration is incomplete. Please contact the sales team.");
      }
      await loadSdk();
      const sdk = window.DigilockerSDK;
      if (!sdk) throw new Error("DigiLocker SDK did not load.");
      class EventListener extends sdk.EventListener {
        onEvent(event: { type?: string }) {
          if (event?.type === "in.co.sandbox.kyc.digilocker_sdk.session.completed") {
            void confirmAadhaar(applicantId, result.sessionId);
          } else if (event?.type === "in.co.sandbox.kyc.digilocker_sdk.session.closed") {
            setBusy(null);
            setMessage(applicantId, "DigiLocker was closed before verification finished. You can try again.");
          }
        }
      }
      sdk.setEventListener(new EventListener());
      sdk.setAPIKey(result.apiKey);
      sdk.open({
        session_id: result.sessionId,
        brand: { name: "Arvind SmartSpaces", logo_url: result.logoUrl },
        theme: { mode: "light", seed: "#0F5A5E" },
      });
    } catch (error) {
      setBusy(null);
      setMessage(applicantId, error instanceof Error ? error.message : "Could not start DigiLocker.");
    }
  }

  async function confirmAadhaar(applicantId: string, sessionId: string) {
    try {
      const response = await fetch("/api/allotment/kyc/digilocker/complete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, applicantId, sessionId }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error ?? result.message ?? "Could not confirm Aadhaar.");
      setApplicants((current) => current.map((applicant) => applicant.id === applicantId ? { ...applicant, aadhaarVerified: true } : applicant));
      setMessage(applicantId, "Aadhaar verified successfully.");
    } catch (error) {
      setMessage(applicantId, error instanceof Error ? error.message : "Could not confirm Aadhaar.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <span className={styles.brandMark}>A</span>
        <div><strong>Arvind SmartSpaces</strong><span>{projectName}</span></div>
        <small>{offerNumber}</small>
      </header>
      <div className={styles.progress}><span /><span /><span /></div>
      <div className={styles.stepLabel}>Step 4 · Identity verification</div>
      <section className={styles.intro}>
        <span className={styles.eyebrow}>SECURE CUSTOMER VERIFICATION</span>
        <h1>Complete your KYC</h1>
        <p>Indian applicants verify PAN and Aadhaar. NRI applicants provide PAN or a PAN-applied acknowledgement plus passport/OCI, NRI-status and international-address proof for manual review.</p>
      </section>

      <div className={styles.applicants}>
        {applicants.map((applicant, index) => {
          const panRequirementVerified = applicant.panVerified ||
            (applicant.residenceType === "NRI" && applicant.panAcknowledgementVerified);
          return (
          <article className={styles.card} key={applicant.id}>
            <div className={styles.cardHeading}>
              <div><span className={styles.eyebrow}>{applicant.isPrimary ? "PRIMARY APPLICANT" : `CO-APPLICANT ${index + 1}`}</span><h2>{applicant.fullName}</h2></div>
              <span className={(applicant.residenceType === "NRI" ? (applicant.panVerified || applicant.panAcknowledgementVerified) && applicant.passportVerified && applicant.nriStatusVerified && applicant.internationalAddressVerified : applicant.panVerified && applicant.aadhaarVerified) ? styles.complete : styles.pending}>{(applicant.residenceType === "NRI" ? (applicant.panVerified || applicant.panAcknowledgementVerified) && applicant.passportVerified && applicant.nriStatusVerified && applicant.internationalAddressVerified : applicant.panVerified && applicant.aadhaarVerified) ? "KYC complete" : "Verification pending"}</span>
            </div>
            <section className={styles.verification}>
              <div className={styles.verificationHeading}><h3>1. PAN verification</h3><span>{panRequirementVerified ? "Verified" : "Pending"}</span></div>
              {panRequirementVerified ? (
                <p className={styles.verified}>{applicant.panVerified ? `PAN verified · •••• ${applicant.panLast4 ?? "••••"}` : "PAN-applied acknowledgement manually verified."}</p>
              ) : (
                <>
                  <label className={styles.field}>PAN number
                    <input value={panValues[applicant.id] ?? ""} onChange={(event) => setPanValues((current) => ({ ...current, [applicant.id]: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10) }))} placeholder="ABCDE1234F" maxLength={10} autoComplete="off" />
                  </label>
                  <label className={styles.consent}><input type="checkbox" checked={Boolean(consents[applicant.id])} onChange={(event) => setConsents((current) => ({ ...current, [applicant.id]: event.target.checked }))} /> I consent to PAN verification for this applicant.</label>
                  <button type="button" className={styles.primaryButton} disabled={busy !== null || !consents[applicant.id] || !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panValues[applicant.id] ?? "")} onClick={() => verifyPan(applicant.id)}>
                    {busy === `${applicant.id}:PAN` ? "Verifying…" : "Verify PAN"}
                  </button>
                </>
              )}
            </section>
            {applicant.residenceType === "NRI" ? (
              <section className={styles.verification}>
                <div className={styles.verificationHeading}><h3>2. NRI document checks</h3><span>{applicant.passportVerified && applicant.nriStatusVerified && applicant.internationalAddressVerified ? "Verified" : "Pending"}</span></div>
                <p>Upload the required NRI documents using the secure document upload selector below. A Site Head / RSH must manually review them.</p>
                <ul>
                  <li>Passport or OCI copy: {applicant.passportVerified ? "Verified" : "Pending"}</li>
                  <li>Proof of NRI status: {applicant.nriStatusVerified ? "Verified" : "Pending"}</li>
                  <li>International communication address proof: {applicant.internationalAddressVerified ? "Verified" : "Pending"}</li>
                  <li>PAN or PAN-applied acknowledgement: {applicant.panVerified || applicant.panAcknowledgementVerified ? "Verified" : "Pending"}</li>
                </ul>
              </section>
            ) : (
              <section className={styles.verification}>
                <div className={styles.verificationHeading}><h3>2. Aadhaar via DigiLocker</h3><span>{applicant.aadhaarVerified ? "Verified" : "Pending"}</span></div>
                {applicant.aadhaarVerified ? (
                  <p className={styles.verified}>UIDAI-issued Aadhaar document verified.</p>
                ) : (
                  <>
                    <p>Authorize sharing your Aadhaar document inside DigiLocker. Your Aadhaar number and OTP are not entered on this page.</p>
                    <button type="button" className={styles.secondaryButton} disabled={busy !== null} onClick={() => startAadhaar(applicant.id)}>
                      {busy === `${applicant.id}:AADHAAR` ? "Opening DigiLocker…" : "Continue with DigiLocker"}
                    </button>
                  </>
                )}
              </section>
            )}
            <KycDocumentUpload token={token} applicantId={applicant.id} residenceType={applicant.residenceType} />
            {messages[applicant.id] && <p className={styles.message} role="status">{messages[applicant.id]}</p>}
          </article>
          );
        })}
      </div>

      {allVerified ? (
        <section className={styles.nextCard}>
          <span className={styles.completeIcon}>✓</span>
          <h2>All applicants verified</h2>
          <p>All required identity and residence-specific documents are verified for every applicant. Continue to the e-sign step.</p>
          <Link className={styles.primaryButton} href={`/c/${token}/sign`}>Continue to e-sign <span aria-hidden="true">→</span></Link>
        </section>
      ) : (
        <p className={styles.footerNote}>Complete the required checks for each applicant based on their residence type. If a verification fails, contact your Sales Manager for manual review.</p>
      )}
      <footer className={styles.footer}>Arvind SmartSpaces · Secure customer verification</footer>
    </main>
  );
}
