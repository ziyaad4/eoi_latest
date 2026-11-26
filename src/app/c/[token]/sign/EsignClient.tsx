"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { startBookingEsignAction } from "./actions";
import styles from "./Sign.module.css";

type Applicant = { id: string; fullName: string; isPrimary: boolean; panVerified: boolean; aadhaarVerified: boolean; esignSigned: boolean };

export default function EsignClient({ token, offerNumber, projectName, applicants, returned, providerConfigured, sandboxEnabled }: {
  token: string;
  offerNumber: string;
  projectName: string;
  applicants: Applicant[];
  returned: boolean;
  providerConfigured: boolean;
  sandboxEnabled: boolean;
}) {
  const [names, setNames] = useState<Record<string, string>>(
    Object.fromEntries(applicants.map((applicant) => [applicant.id, applicant.fullName])),
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(returned ? "You have returned from the signing provider. Refresh this page after all applicants have signed." : "");
  const [pending, startTransition] = useTransition();
  const kycComplete = applicants.every((applicant) => applicant.panVerified && applicant.aadhaarVerified);
  const allSigned = applicants.every((applicant) => applicant.esignSigned);
  const canSign = providerConfigured || sandboxEnabled;

  function startSigning() {
    setError("");
    setNotice("");
    startTransition(async () => {
      const result = await startBookingEsignAction(token, names);
      if (!result.success || !result.signingUrl) {
        setError(result.message ?? "Could not start signing.");
        return;
      }
      window.location.assign(result.signingUrl);
    });
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}><span className={styles.brandMark}>A</span><div><strong>Arvind SmartSpaces</strong><span>{projectName}</span></div><small>{offerNumber}</small></header>
      <div className={styles.progress}><span /><span /><span /></div>
      <div className={styles.stepLabel}>Step 5 · E-sign and agreement</div>
      <section className={styles.card}>
        <span className={styles.eyebrow}>BOOKING AGREEMENT</span>
        <h1>Review and sign</h1>
        <p>Each applicant must complete the e-sign step. Enter the full legal name exactly as shown in the booking form.</p>
        <div className={styles.signers}>
          {applicants.map((applicant) => (
            <div className={styles.signer} key={applicant.id}>
              <div><strong>{applicant.fullName}</strong><small>{applicant.isPrimary ? "Primary applicant" : "Co-applicant"}</small></div>
              {applicant.esignSigned ? <span className={styles.signed}>Signed</span> : <span className={styles.pending}>Awaiting signature</span>}
              {!applicant.esignSigned && <label>Full legal name<input value={names[applicant.id] ?? ""} onChange={(event) => setNames((current) => ({ ...current, [applicant.id]: event.target.value }))} /></label>}
            </div>
          ))}
        </div>
        {!kycComplete && <p className={styles.warning}>All applicants must complete PAN and Aadhaar verification before signing.</p>}
        {!providerConfigured && !sandboxEnabled && !allSigned && <p className={styles.warning}>The external e-sign provider is not configured yet. The Sales Manager will need to arrange signing once the provider credentials and callback endpoint are configured.</p>}
        {sandboxEnabled && !allSigned && <p className={styles.notice}>Sandbox e-sign mode is active for local testing. Clicking the button below records the signature and completes the agreement.</p>}
        {notice && <p className={styles.notice} role="status">{notice}</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
        {allSigned ? (
          <div className={styles.complete}>
            <span>✓</span><strong>All applicants have signed.</strong>
            <Link className={styles.primaryButton} href={`/c/${token}/result`}>View booking confirmation</Link>
          </div>
        ) : (
          <div className={styles.actions}>
            <Link className={styles.secondaryButton} href={`/c/${token}/kyc`}>Back to KYC</Link>
            <button className={styles.primaryButton} type="button" onClick={startSigning} disabled={pending || !kycComplete || !canSign}>
              {pending ? "Signing…" : sandboxEnabled ? "Complete sandbox e-sign" : applicants.some((applicant) => applicant.esignSigned) ? "Continue signing" : "Start e-sign"}
            </button>
          </div>
        )}
      </section>
      <footer className={styles.footer}>Arvind SmartSpaces · Secure signing journey</footer>
    </main>
  );
}
