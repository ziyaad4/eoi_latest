"use client";

import { useState } from "react";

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

declare global {
  interface Window {
    DigilockerSDK?: DigiLockerSdkApi;
  }
}

type Props = {
  token: string;
  customerName: string;
  eoiNumber: string;
  panVerified: boolean;
  aadhaarVerified: boolean;
  hasDateOfBirth: boolean;
  mockMode: boolean;
  dateOfBirth: string;
  nameReconciliationStatus: string | null;
};

export default function KycClient(props: Props) {
  const [pan, setPan] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState<"pan" | "aadhaar" | null>(null);
  const [message, setMessage] = useState("");
  const [panDone, setPanDone] = useState(props.panVerified);
  const [aadhaarDone, setAadhaarDone] = useState(props.aadhaarVerified);
  const [mockPanName, setMockPanName] = useState(props.customerName);
  const [mockPanDob, setMockPanDob] = useState(props.dateOfBirth);
  const [mockAadhaarName, setMockAadhaarName] = useState(props.customerName);

  async function verifyPan() {
    setBusy("pan");
    setMessage("");
    try {
      const response = await fetch("/api/kyc/pan/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: props.token, pan, consent }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error ?? result.message ?? "PAN verification failed.");
      setPanDone(true);
      setMessage("PAN verified successfully.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "PAN verification failed.");
    } finally {
      setBusy(null);
    }
  }

  async function startDigilocker() {
    setBusy("aadhaar");
    setMessage("");
    try {
      const response = await fetch("/api/kyc/digilocker/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: props.token }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not start DigiLocker.");
      if (
        typeof result.sessionId !== "string" ||
        typeof result.apiKey !== "string" ||
        typeof result.logoUrl !== "string" ||
        !result.logoUrl.startsWith("https://")
      ) {
        throw new Error("DigiLocker configuration is incomplete. Please contact the sales team.");
      }

      if (!window.DigilockerSDK) {
        const existing = document.querySelector<HTMLScriptElement>('script[data-digilocker-sdk="true"]');
        if (existing?.dataset.loaded === "true") {
          // The script has already fired its load event; check the global below.
        } else {
          await new Promise<void>((resolve, reject) => {
            const script = existing ?? document.createElement("script");
            const onLoad = () => {
              script.dataset.loaded = "true";
              resolve();
            };
            const onError = () => {
              script.remove();
              reject(new Error("DigiLocker SDK failed to load."));
            };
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
      }

      const sdk = window.DigilockerSDK;
      if (!sdk) throw new Error("DigiLocker SDK loaded without exposing DigilockerSDK.");

      class EventListener extends sdk.EventListener {
        onEvent(event: { type?: string }) {
          if (event?.type === "in.co.sandbox.kyc.digilocker_sdk.session.completed") {
            void confirmDigilocker(result.sessionId);
          } else if (event?.type === "in.co.sandbox.kyc.digilocker_sdk.session.closed") {
            setBusy(null);
            setMessage("DigiLocker was closed before verification finished. You can try again.");
          }
        }
      }

      sdk.setEventListener(new EventListener());
      sdk.setAPIKey(result.apiKey);
      sdk.open({
        session_id: result.sessionId,
        brand: { name: "Arvind SmartSpaces", logo_url: result.logoUrl },
        theme: { mode: "light", seed: "#234C3D" },
      });
    } catch (error) {
      setBusy(null);
      setMessage(error instanceof Error ? error.message : "Could not start DigiLocker.");
    }
  }

  async function confirmDigilocker(sessionId: string) {
    try {
      const response = await fetch("/api/kyc/digilocker/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: props.token, sessionId }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error ?? result.message ?? "Could not confirm Aadhaar verification.");
      setAadhaarDone(true);
      setMessage(result.message ?? "Aadhaar verification completed.");
      if (result.completed) window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not confirm DigiLocker verification.");
    } finally {
      setBusy(null);
    }
  }

  async function verifyMock(type: "PAN" | "AADHAAR") {
    setBusy(type === "PAN" ? "pan" : "aadhaar");
    setMessage("");
    try {
      const response = await fetch("/api/kyc/mock/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: props.token, type, verifiedName: type === "PAN" ? mockPanName : mockAadhaarName, verifiedDob: type === "PAN" ? mockPanDob : undefined, consent: type === "PAN" ? consent : undefined }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Mock verification failed.");
      if (type === "PAN") setPanDone(Boolean(result.verified)); else setAadhaarDone(Boolean(result.verified));
      setMessage(result.message ?? "Mock verification saved.");
      if (result.completed || result.manualReview) window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Mock verification failed.");
    } finally { setBusy(null); }
  }


  const allDone = !props.mockMode && panDone && aadhaarDone && props.nameReconciliationStatus !== "REVIEW_REQUIRED";

  return (
    <main className="portal-page portal-page-center">
      <section className="portal-card" aria-labelledby="kyc-title">
        <div className="portal-body">
          <p className="portal-eyebrow">Arvind SmartSpaces · Secure customer verification</p>
          <h1 id="kyc-title">Complete your KYC</h1>
          <p className="portal-intro">EOI {props.eoiNumber} · {props.customerName}</p>

          <div className="portal-summary">
            <div><span className="portal-summary-label">PAN verification</span><strong>{panDone ? "Verified" : "Pending"}</strong></div>
            <div><span className="portal-summary-label">Aadhaar via DigiLocker</span><strong>{aadhaarDone ? "Verified" : "Pending"}</strong></div>
          </div>

          {props.mockMode && (
            <section className="portal-divider" aria-label="Mock KYC simulation">
              <p className="alert alert-warning"><strong>DEVELOPMENT MOCK MODE</strong> — no PAN/Aadhaar number is collected and no Sandbox/Live provider is called. Simulated results are not real identity verification and cannot authorize allotment.</p>
              {props.nameReconciliationStatus === "MOCK_REVIEW_REQUIRED" && <p className="alert alert-warning">Simulation outcome: name reconciliation would require manual review. This does not create a real KYC review or complete the EOI.</p>}
              {props.nameReconciliationStatus === "MOCK_MATCHED" && <p className="alert alert-success">Simulation outcome: the EOI name matched one document. Real KYC is still pending and the EOI has not advanced.</p>}
              <h2 className="portal-section-title">Simulate PAN verification</h2>
              <label className="field"><span className="field-label">Simulated PAN verified name</span><input value={mockPanName} onChange={(e) => setMockPanName(e.target.value)} maxLength={191} /></label>
              <label className="field"><span className="field-label">Simulated PAN DOB</span><input type="date" value={mockPanDob} onChange={(e) => setMockPanDob(e.target.value)} /></label>
              <label className="eoi-radio-option"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>I consent to this simulated PAN verification.</span></label>
              <button className="btn btn-block" type="button" disabled={busy !== null || !consent || !mockPanName.trim() || !mockPanDob} onClick={() => verifyMock("PAN")}>{busy === "pan" ? "Simulating…" : "Simulate PAN verification"}</button>
              <h2 className="portal-section-title">Simulate Aadhaar verification</h2>
              <label className="field"><span className="field-label">Simulated Aadhaar verified name</span><input value={mockAadhaarName} onChange={(e) => setMockAadhaarName(e.target.value)} maxLength={191} /></label>
              <button className="btn btn-block" type="button" disabled={busy !== null || !mockAadhaarName.trim()} onClick={() => verifyMock("AADHAAR")}>{busy === "aadhaar" ? "Simulating…" : "Simulate Aadhaar verification"}</button>
            </section>
          )}
          {!props.mockMode && !allDone ? (
            <>
              <section className="portal-divider">
                <h2 className="portal-section-title">1. Verify PAN</h2>
                {!panDone ? (
                  <>
                    <p className="portal-intro">Enter your PAN. Your name and date of birth will be checked against the details already recorded for this EOI.</p>
                    {!props.hasDateOfBirth && <p role="alert" className="alert alert-danger">Date of birth is missing from your Walk-in Form. Please contact the sales team before continuing.</p>}
                    <label className="field">
                      <span className="field-label">PAN number</span>
                      <input value={pan} onChange={(event) => setPan(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10))} placeholder="ABCDE1234F" autoComplete="off" maxLength={10} />
                    </label>
                    <label className="eoi-radio-option">
                      <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
                      <span>I consent to PAN verification for this EOI.</span>
                    </label>
                    <button className="btn btn-block" type="button" disabled={busy !== null || !props.hasDateOfBirth || !consent || !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)} onClick={verifyPan}>
                      {busy === "pan" ? "Verifying…" : "Verify PAN"}
                    </button>
                  </>
                ) : <p className="alert alert-success">PAN verification completed.</p>}
              </section>

              <section className="portal-divider">
                <h2 className="portal-section-title">2. Verify Aadhaar with DigiLocker</h2>
                <p className="portal-intro">Continue to DigiLocker and authorize sharing your UIDAI-issued Aadhaar document with Arvind SmartSpaces. Your Aadhaar OTP is entered only on DigiLocker.</p>
                {!aadhaarDone ? (
                  <button className="btn btn-block" type="button" disabled={busy !== null} onClick={startDigilocker}>
                    {busy === "aadhaar" ? "Opening DigiLocker…" : "Continue with DigiLocker"}
                  </button>
                ) : <p className="alert alert-success">Aadhaar document verified.</p>}
              </section>
            </>
          ) : (
            <div className="alert alert-success">
              <strong>KYC completed.</strong>
              <p>Both PAN and Aadhaar have been verified. Your EOI is now ready for the allotment stage.</p>
            </div>
          )}

          {message && <p role="status" className="alert">{message}</p>}
          <p className="portal-footer">Arvind SmartSpaces does not ask you to enter your Aadhaar number or Aadhaar OTP on this page.</p>
        </div>
      </section>
    </main>
  );
}
