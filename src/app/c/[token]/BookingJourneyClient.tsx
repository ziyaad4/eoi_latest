"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import {
  sendCustomerBookingOtpAction,
  verifyCustomerBookingOtpAction,
  saveCustomerApplicantsAction,
} from "./actions";
import styles from "./BookingJourney.module.css";

type Applicant = {
  id?: string;
  fullName: string;
  mobileNumber: string;
  email: string;
  relationship: string;
  dateOfBirth: string;
  address: string;
  pinCode: string;
  city: string;
  state: string;
  residenceType: string;
  fatherOrSpouseName: string;
  profession: string;
  designation: string;
  companyName: string;
  industry: string;
  alternativeNumber: string;
  alternativeEmail: string;
  permanentAddress: string;
  correspondenceAddress: string;
  internationalCorrespondenceAddress: string;
  maritalStatus: string;
  anniversaryDate: string;
  childrenCount: string;
  ethnicity: string;
  nationality: string;
  poaHolderName: string;
  passportNumber: string;
  ociNumber: string;
  isPrimary: boolean;
  isVerifiedContact: boolean;
};

type Context = {
  offerNumber: string;
  projectName: string;
  unitDetails?: {
    code: string;
    towerName: string | null;
    floor: number | null;
    type: string;
    areaSqFt: string | null;
    facing: string | null;
  } | null;
  customerName: string;
  maskedMobile: string;
  customerEmail: string | null;
  prefill?: {
    residenceType: string;
    dateOfBirth: string;
    address: string;
    pinCode: string;
    city: string;
    state: string;
    profession: string;
    alternativeNumber: string;
    alternativeEmail: string;
  };
  termsVersion: string;
  termsContent: string;
  otpVerified: boolean;
  applicantsSaved: boolean;
  challengeId: string | null;
  costSheet: {
    id: string;
    revision: number;
    totalAmountPaise: string;
    bookingAmountPaise: string;
    eoiPrepaymentPaise: string;
    dueNowPaise: string;
    lines: Array<{ label: string; amountPaise: string }>;
  } | null;
};

function money(paise: string) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(paise) / 100);
}

export default function BookingJourneyClient({ token, context }: { token: string; context: Context }) {
  const [step, setStep] = useState<"VERIFY" | "APPLICANTS" | "SAVED">(context.applicantsSaved ? "SAVED" : context.otpVerified ? "APPLICANTS" : "VERIFY");
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [challengeId, setChallengeId] = useState(context.challengeId);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [acceptCostSheet, setAcceptCostSheet] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [pinLookupStatus, setPinLookupStatus] = useState<Record<number, string>>({});
  const [photoUploading, setPhotoUploading] = useState<Record<number, boolean>>({});
  const [photoStatus, setPhotoStatus] = useState<Record<number, string>>({});
  const [pending, startTransition] = useTransition();
  const [applicants, setApplicants] = useState<Applicant[]>([{
    fullName: context.customerName,
    mobileNumber: "",
    email: context.customerEmail ?? "",
    relationship: "SELF",
    dateOfBirth: context.prefill?.dateOfBirth ?? "",
    address: context.prefill?.address ?? "",
    pinCode: context.prefill?.pinCode ?? "",
    city: context.prefill?.city ?? "",
    state: context.prefill?.state ?? "",
    residenceType: context.prefill?.residenceType ?? "LOCAL",
    fatherOrSpouseName: "",
    profession: context.prefill?.profession ?? "",
    designation: "",
    companyName: "",
    industry: "",
    alternativeNumber: context.prefill?.alternativeNumber ?? "",
    alternativeEmail: context.prefill?.alternativeEmail ?? "",
    permanentAddress: context.prefill?.address ?? "",
    correspondenceAddress: context.prefill?.address ?? "",
    internationalCorrespondenceAddress: "",
    maritalStatus: "",
    anniversaryDate: "",
    childrenCount: "",
    ethnicity: "",
    nationality: "",
    poaHolderName: "",
    passportNumber: "",
    ociNumber: "",
    isPrimary: true,
    isVerifiedContact: true,
  }]);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const controllers: AbortController[] = [];

    applicants.forEach((applicant, index) => {
      if (applicant.residenceType === "NRI") return;
      const pin = applicant.pinCode.trim();
      if (!/^\d{6}$/.test(pin) || (applicant.city.trim() && applicant.state.trim())) return;

      const controller = new AbortController();
      controllers.push(controller);

      const timer = setTimeout(async () => {
        setPinLookupStatus((prev) => ({ ...prev, [index]: "Looking up PIN..." }));
        try {
          const res = await fetch(`/api/postal-pincode/${pin}`, { signal: controller.signal });
          const data = await res.json();
          if (!res.ok) {
            setPinLookupStatus((prev) => ({ ...prev, [index]: data.message || "PIN not found" }));
            return;
          }
          setApplicants((curr) =>
            curr.map((item, i) => (i === index ? { ...item, city: data.city, state: data.state } : item)),
          );
          setPinLookupStatus((prev) => ({ ...prev, [index]: "" }));
        } catch {
          if (!controller.signal.aborted) {
            setPinLookupStatus((prev) => ({ ...prev, [index]: "Enter city & state manually" }));
          }
        }
      }, 350);
      timers.push(timer);
    });

    return () => {
      timers.forEach(clearTimeout);
      controllers.forEach((c) => c.abort());
    };
  }, [applicants]);

  function sendOtp() {
    setError("");
    setNotice("");
    startTransition(async () => {
      const result = await sendCustomerBookingOtpAction(token);
      if (result.success) {
        setOtpSent(true);
        setNotice(result.message);
      } else setError(result.message);
    });
  }

  function verifyOtp() {
    setError("");
    setNotice("");
    startTransition(async () => {
      const result = await verifyCustomerBookingOtpAction(token, otp);
      if (result.success && result.challengeId) {
        setChallengeId(result.challengeId);
        setStep("APPLICANTS");
        setNotice(result.message);
      } else setError(result.message);
    });
  }

  function updateApplicant(index: number, key: keyof Applicant, value: string) {
    setApplicants((current) =>
      current.map((applicant, i) => {
        if (i !== index) return applicant;
        if (key === "pinCode") {
          const digits = value.replace(/\D/g, "").slice(0, 6);
          return { ...applicant, pinCode: digits, city: "", state: "" };
        }
        return { ...applicant, [key]: value };
      }),
    );
  }

  function addApplicant() {
    if (applicants.length >= 4) return;
    setApplicants((current) => [...current, {
      fullName: "", mobileNumber: "", email: "", relationship: "",
      dateOfBirth: "", address: "", pinCode: "", city: "", state: "",
      residenceType: "LOCAL", fatherOrSpouseName: "", profession: "", designation: "", companyName: "", industry: "",
      alternativeNumber: "", alternativeEmail: "", permanentAddress: "", correspondenceAddress: "",
      internationalCorrespondenceAddress: "", maritalStatus: "", anniversaryDate: "", childrenCount: "",
      ethnicity: "", nationality: "", poaHolderName: "", passportNumber: "", ociNumber: "", isPrimary: false, isVerifiedContact: false,
    }]);
  }

  function removeApplicant(index: number) {
    if (applicants[index]?.isVerifiedContact) return;
    setApplicants((current) => current.filter((_, i) => i !== index));
  }

  function makePrimary(index: number) {
    setApplicants((current) => current.map((applicant, i) => ({ ...applicant, isPrimary: i === index })));
  }

  function moveApplicant(index: number, direction: -1 | 1) {
    setApplicants((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function uploadApplicantPhoto(index: number, file: File | null) {
    if (!file) return;
    setPhotoUploading((prev) => ({ ...prev, [index]: true }));
    setPhotoStatus((prev) => ({ ...prev, [index]: "" }));
    try {
      const form = new FormData();
      form.set("token", token);
      form.set("documentType", "APPLICANT_PHOTO");
      form.set("file", file);
      if (applicants[index]?.id) {
        form.set("applicantId", applicants[index].id!);
      }
      const response = await fetch("/api/allotment/kyc/documents/upload", {
        method: "POST",
        body: form,
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Could not upload photo.");
      }
      setPhotoStatus((prev) => ({
        ...prev,
        [index]: `Uploaded: ${file.name}`,
      }));
    } catch (err) {
      setPhotoStatus((prev) => ({
        ...prev,
        [index]: err instanceof Error ? err.message : "Photo upload failed.",
      }));
    } finally {
      setPhotoUploading((prev) => ({ ...prev, [index]: false }));
    }
  }

  function saveApplicants() {
    setError("");
    setNotice("");
    if (!challengeId) {
      setError("Verify your mobile number before continuing.");
      return;
    }
    startTransition(async () => {
      const result = await saveCustomerApplicantsAction({
        token,
        challengeId,
        applicants: applicants.map((applicant) => ({
          ...applicant,
          email: applicant.email || undefined,
        })),
        acceptCostSheet,
        acceptTerms,
      });
      if (result.success) {
        setNotice(result.message);
        setStep("SAVED");
      } else setError(result.message);
    });
  }

  const isDefaultDraftTerms = context.termsVersion === "v1.0-default";

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.brandRow}>
          <span className={styles.brandMark}>A</span>
          <div><strong>Arvind SmartSpaces</strong><span>{context.projectName}</span></div>
        </div>
        <span className={styles.offerRef}>{context.offerNumber}</span>
        <div className={styles.progress} aria-label="Booking progress">
          <span className={step === "VERIFY" ? styles.progressCurrent : styles.progressDone} />
          <span className={step === "APPLICANTS" || step === "SAVED" ? styles.progressCurrent : ""} />
          <span className={step === "SAVED" ? styles.progressDone : ""} />
        </div>
        <div className={styles.stepLabel}>{step === "VERIFY" ? "Step 1 of 3 · Verify mobile" : step === "APPLICANTS" ? "Step 2 of 3 · Booking details" : "Step 3 of 3 · Details saved"}</div>
      </header>

      <div className={styles.content}>
        <div className={styles.photo}>
          <Image src="/login/aqua-central-lake.jpg" alt={`${context.projectName} property`} fill priority sizes="(max-width: 720px) 100vw, 620px" />
          <span>{context.projectName}</span>
        </div>

        {step === "VERIFY" && (
          <section className={styles.task}>
            <span className={styles.eyebrow}>SECURE BOOKING LINK</span>
            <h1>Let’s verify it’s you</h1>
            <p>We’ll send a one-time code to the mobile number registered with your EOI.</p>
            <div className={styles.lockedField}>
              <span><i aria-hidden="true">⌑</i> Registered mobile number</span>
              <strong>{context.maskedMobile}</strong>
              <small>Locked to your verified EOI record</small>
            </div>
            {otpSent && (
              <label className={styles.field}>
                Verification code
                <input value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="Enter 6-digit OTP" />
              </label>
            )}
            {notice && <p className={styles.successMessage} role="status">{notice}</p>}
            {error && <p className={styles.errorMessage} role="alert">{error}</p>}
            <div className={styles.actions}>
              {!otpSent ? (
                <button className={styles.primaryButton} type="button" onClick={sendOtp} disabled={pending}>{pending ? "Sending code…" : "Send verification code"}</button>
              ) : (
                <>
                  <button className={styles.secondaryButton} type="button" onClick={sendOtp} disabled={pending}>Resend code</button>
                  <button className={styles.primaryButton} type="button" onClick={verifyOtp} disabled={pending || otp.length !== 6}>{pending ? "Verifying…" : "Verify and continue"}</button>
                </>
              )}
            </div>
          </section>
        )}

        {step === "APPLICANTS" && (
          <section className={styles.task}>
            <span className={styles.eyebrow}>BOOKING FORM</span>
            <h1>Who will own this home?</h1>
            <p>Confirm the primary applicant and add any co-applicants. Up to four applicants can be recorded.</p>

            {context.unitDetails && (
              <section className={styles.costSheetSummaryCard} aria-label="Locked unit details">
                <div className={styles.costSheetSummaryHead}>
                  <div>
                    <span className={styles.eyebrow}>LOCKED UNIT DETAILS</span>
                    <h2>
                      {context.unitDetails.towerName ? `${context.unitDetails.towerName} · ` : ""}
                      Unit {context.unitDetails.code}
                    </h2>
                  </div>
                  <strong className={styles.costSheetTotal}>{context.unitDetails.type}</strong>
                </div>
                <div className={styles.costSheetLines}>
                  <div className={styles.costSheetLine}>
                    <span>Project name</span>
                    <strong>{context.projectName}</strong>
                  </div>
                  <div className={styles.costSheetLine}>
                    <span>Floor</span>
                    <strong>{context.unitDetails.floor ?? "—"}</strong>
                  </div>
                  <div className={styles.costSheetLine}>
                    <span>Area &amp; facing</span>
                    <strong>
                      {context.unitDetails.areaSqFt ? `${context.unitDetails.areaSqFt} sq ft` : "—"}
                      {context.unitDetails.facing ? ` · ${context.unitDetails.facing}` : ""}
                    </strong>
                  </div>
                </div>
              </section>
            )}

            {context.costSheet && (
              <section className={styles.costSheetSummaryCard} aria-label="Approved cost sheet summary">
                <div className={styles.costSheetSummaryHead}>
                  <div>
                    <span className={styles.eyebrow}>APPROVED COST SHEET · REV {context.costSheet.revision}</span>
                    <h2>Payment &amp; booking breakdown</h2>
                  </div>
                  <strong className={styles.costSheetTotal}>{money(context.costSheet.totalAmountPaise)}</strong>
                </div>
                <div className={styles.costSheetLines}>
                  {context.costSheet.lines.map((line, i) => (
                    <div key={`${line.label}-${i}`} className={styles.costSheetLine}>
                      <span>{line.label}</span>
                      <strong>
                        {BigInt(line.amountPaise) < 0n ? "−" : ""}
                        {money(BigInt(line.amountPaise) < 0n ? (-BigInt(line.amountPaise)).toString() : line.amountPaise)}
                      </strong>
                    </div>
                  ))}
                </div>
                <div className={styles.costSheetDueBar}>
                  <span>Booking amount due now</span>
                  <strong>{money(context.costSheet.dueNowPaise)}</strong>
                </div>
              </section>
            )}

            <div className={styles.applicants}>
              {applicants.map((applicant, index) => (
                <section className={styles.applicantCard} key={applicant.id ?? index}>
                  <div className={styles.applicantHeading}>
                    <h2>{applicant.isPrimary ? "Primary applicant" : `Applicant ${index + 1}`}</h2>
                    <div className={styles.applicantControls}>
                      {applicants.length > 1 && (
                        <>
                          <button type="button" className={styles.moveButton} onClick={() => moveApplicant(index, -1)} disabled={index === 0} aria-label={`Move ${applicant.fullName || `applicant ${index + 1}`} up`}>↑ Move up</button>
                          <button type="button" className={styles.moveButton} onClick={() => moveApplicant(index, 1)} disabled={index === applicants.length - 1} aria-label={`Move ${applicant.fullName || `applicant ${index + 1}`} down`}>↓ Move down</button>
                        </>
                      )}
                      {applicant.isPrimary ? <span className={styles.primaryTag}>Primary</span> : <button type="button" className={styles.moveButton} onClick={() => makePrimary(index)}>Make primary</button>}
                      {applicant.isVerifiedContact ? <span className={styles.primaryTag}>OTP-verified EOI contact</span> : <button type="button" className={styles.removeButton} onClick={() => removeApplicant(index)}>Remove</button>}
                    </div>
                  </div>

                  <div className={styles.twoFields}>
                    <label className={styles.field}>Full name
                      <input value={applicant.fullName} readOnly={applicant.isVerifiedContact} onChange={(event) => updateApplicant(index, "fullName", event.target.value)} />
                      {applicant.isVerifiedContact && <small><span aria-hidden="true">⌑</span> Locked to the verified customer record</small>}
                    </label>
                    <label className={styles.field}>Date of birth <b>*</b>
                      <input type="date" value={applicant.dateOfBirth} onChange={(event) => updateApplicant(index, "dateOfBirth", event.target.value)} required />
                    </label>
                  </div>

                  {applicant.isVerifiedContact ? (
                    <div className={styles.twoFields}>
                      <label className={styles.field}>Mobile number
                        <input value={context.maskedMobile} readOnly />
                        <small><span aria-hidden="true">⌑</span> Verified mobile number cannot be changed</small>
                      </label>
                      <label className={styles.field}>Email
                        <input value={applicant.email || "Not provided"} readOnly />
                        <small><span aria-hidden="true">⌑</span> Locked to the customer record</small>
                      </label>
                    </div>
                  ) : (
                    <>
                      <div className={styles.twoFields}>
                        <label className={styles.field}>Relationship to primary applicant <b>*</b>
                          <select value={applicant.relationship} onChange={(event) => updateApplicant(index, "relationship", event.target.value)}>
                            <option value="">Select relationship</option><option>Spouse</option><option>Parent</option><option>Child</option><option>Sibling</option><option>Other</option>
                          </select>
                        </label>
                        <label className={styles.field}>Mobile number <b>*</b>
                          <input value={applicant.mobileNumber} onChange={(event) => updateApplicant(index, "mobileNumber", event.target.value)} inputMode="tel" placeholder="+91 98765 43210" />
                        </label>
                      </div>
                      <label className={styles.field}>Email
                        <input type="email" value={applicant.email} onChange={(event) => updateApplicant(index, "email", event.target.value)} placeholder="coapplicant@example.com" />
                      </label>
                    </>
                  )}

                  <label className={styles.field}>Passport / applicant photo (selfie or upload)
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                      disabled={Boolean(photoUploading[index])}
                      onChange={(event) => void uploadApplicantPhoto(index, event.target.files?.[0] ?? null)}
                    />
                    {photoUploading[index] ? (
                      <small>Uploading photo…</small>
                    ) : photoStatus[index] ? (
                      <small>{photoStatus[index]}</small>
                    ) : (
                      <small>JPG or PNG up to 10 MB</small>
                    )}
                  </label>

                  <label className={styles.field}>Current residential address
                    <textarea rows={2} value={applicant.address} onChange={(event) => updateApplicant(index, "address", event.target.value)} placeholder="House / flat no., building, street, locality" />
                  </label>
                  <div className={styles.threeFields}>
                    <label className={styles.field}>PIN code
                      <input value={applicant.pinCode} onChange={(event) => updateApplicant(index, "pinCode", event.target.value)} inputMode="numeric" maxLength={6} placeholder="6-digit PIN" />
                      {pinLookupStatus[index] && <small>{pinLookupStatus[index]}</small>}
                    </label>
                    <label className={styles.field}>City
                      <input value={applicant.city} onChange={(event) => updateApplicant(index, "city", event.target.value)} placeholder="City" />
                    </label>
                    <label className={styles.field}>State
                      <input value={applicant.state} onChange={(event) => updateApplicant(index, "state", event.target.value)} placeholder="State" />
                    </label>
                  </div>

                  <details className={styles.additionalDetails} open>
                    <summary>Additional booking form details (BRD Section 13.4)</summary>
                    <div className={styles.additionalDetailsBody}>
                      <div className={styles.twoFields}>
                        <label className={styles.field}>Residence type
                          <select value={applicant.residenceType} onChange={(event) => updateApplicant(index, "residenceType", event.target.value)}>
                            <option value="LOCAL">Indian — Local</option><option value="OUTSTATION">Indian — Outstation</option><option value="NRI">NRI</option>
                          </select>
                        </label>
                        <label className={styles.field}>Father’s / Spouse’s name
                          <input value={applicant.fatherOrSpouseName} onChange={(event) => updateApplicant(index, "fatherOrSpouseName", event.target.value)} maxLength={191} />
                        </label>
                      </div>
                      <div className={styles.threeFields}>
                        <label className={styles.field}>Profession<input value={applicant.profession} onChange={(event) => updateApplicant(index, "profession", event.target.value)} maxLength={191} /></label>
                        <label className={styles.field}>Designation<input value={applicant.designation} onChange={(event) => updateApplicant(index, "designation", event.target.value)} maxLength={191} /></label>
                        <label className={styles.field}>Industry<input value={applicant.industry} onChange={(event) => updateApplicant(index, "industry", event.target.value)} maxLength={100} /></label>
                      </div>
                      <label className={styles.field}>Company / Firm name<input value={applicant.companyName} onChange={(event) => updateApplicant(index, "companyName", event.target.value)} maxLength={191} /></label>
                      <div className={styles.threeFields}>
                        <label className={styles.field}>Alternative number<input value={applicant.alternativeNumber} onChange={(event) => updateApplicant(index, "alternativeNumber", event.target.value)} maxLength={20} /></label>
                        <label className={styles.field}>Alternative email<input type="email" value={applicant.alternativeEmail} onChange={(event) => updateApplicant(index, "alternativeEmail", event.target.value)} maxLength={191} /></label>
                        <label className={styles.field}>Marital status<select value={applicant.maritalStatus} onChange={(event) => updateApplicant(index, "maritalStatus", event.target.value)}><option value="">Select</option><option>Single</option><option>Married</option><option>Other</option></select></label>
                      </div>
                      <label className={styles.field}>Permanent address {applicant.residenceType === "NRI" ? "(as per passport)" : "(as per Aadhaar)"}
                        <textarea rows={2} value={applicant.permanentAddress} onChange={(event) => updateApplicant(index, "permanentAddress", event.target.value)} />
                      </label>
                      <label className={styles.field}>Correspondence address<textarea rows={2} value={applicant.correspondenceAddress} onChange={(event) => updateApplicant(index, "correspondenceAddress", event.target.value)} /></label>
                      {applicant.residenceType === "NRI" && <>
                        <label className={styles.field}>International correspondence address<textarea rows={2} value={applicant.internationalCorrespondenceAddress} onChange={(event) => updateApplicant(index, "internationalCorrespondenceAddress", event.target.value)} /></label>
                        <div className={styles.threeFields}>
                          <label className={styles.field}>Passport number<input value={applicant.passportNumber} onChange={(event) => updateApplicant(index, "passportNumber", event.target.value)} maxLength={30} autoComplete="off" /></label>
                          <label className={styles.field}>OCI number (if any)<input value={applicant.ociNumber} onChange={(event) => updateApplicant(index, "ociNumber", event.target.value)} maxLength={30} autoComplete="off" /></label>
                          <label className={styles.field}>Nationality<input value={applicant.nationality} onChange={(event) => updateApplicant(index, "nationality", event.target.value)} maxLength={100} /></label>
                        </div>
                      </>}
                      <div className={styles.threeFields}>
                        <label className={styles.field}>Anniversary date<input type="date" value={applicant.anniversaryDate} onChange={(event) => updateApplicant(index, "anniversaryDate", event.target.value)} /></label>
                        <label className={styles.field}>Number of children<input type="number" min="0" max="20" step="1" value={applicant.childrenCount} onChange={(event) => updateApplicant(index, "childrenCount", event.target.value)} /></label>
                        <label className={styles.field}>Ethnicity<input value={applicant.ethnicity} onChange={(event) => updateApplicant(index, "ethnicity", event.target.value)} maxLength={100} /></label>
                      </div>
                      <label className={styles.field}>Name of POA holder, if any<input value={applicant.poaHolderName} onChange={(event) => updateApplicant(index, "poaHolderName", event.target.value)} maxLength={191} /></label>
                    </div>
                  </details>
                </section>
              ))}
            </div>
            {applicants.length < 4 && <button type="button" className={styles.addApplicant} onClick={addApplicant}>＋ Add co-applicant ({applicants.length}/4)</button>}

            <section className={styles.consentCard}>
              <h2>Review and consent</h2>
              {isDefaultDraftTerms && (
                <p role="note" className={styles.draftNote}>
                  Preview terms active ({context.termsVersion}) — custom project terms can be updated in Project Settings.
                </p>
              )}
              <details><summary>Read booking terms · {context.termsVersion}</summary><div className={styles.terms}>{context.termsContent}</div></details>
              <label className={styles.consent}><input type="checkbox" checked={acceptCostSheet} onChange={(event) => setAcceptCostSheet(event.target.checked)} /> I have reviewed and accept the cost sheet and booking amount.</label>
              <label className={styles.consent}><input type="checkbox" checked={acceptTerms} onChange={(event) => setAcceptTerms(event.target.checked)} /> I have read and agree to the booking terms and conditions.</label>
            </section>

            {notice && <p className={styles.successMessage} role="status">{notice}</p>}
            {error && <p className={styles.errorMessage} role="alert">{error}</p>}
            <div className={styles.actions}>
              <button className={styles.secondaryButton} type="button" onClick={() => setStep("VERIFY")}>Back</button>
              <button className={styles.primaryButton} type="button" onClick={saveApplicants} disabled={pending || !acceptCostSheet || !acceptTerms}>{pending ? "Saving details…" : "Save and continue"}</button>
            </div>
          </section>
        )}

        {step === "SAVED" && (
          <section className={styles.successScreen}>
            <span className={styles.successIcon}>✓</span>
            <span className={styles.eyebrow}>BOOKING DETAILS SAVED</span>
            <h1>Thank you, {context.customerName.split(" ")[0]}</h1>
            <p>Your applicant details and consent have been recorded. Continue to the booking payment to proceed.</p>
            {context.costSheet && (
              <div className={styles.dueCard}>
                <span>Booking amount due now</span>
                <strong>{money(context.costSheet.dueNowPaise)}</strong>
                <small>Offer {context.offerNumber} · Cost sheet revision {context.costSheet.revision}</small>
              </div>
            )}
            <Link className={styles.primaryButton} href={`/c/${token}/payment`}>Continue to payment <span aria-hidden="true">→</span></Link>
            {error && <p className={styles.errorMessage} role="alert">{error}</p>}
          </section>
        )}
      </div>

      <footer className={styles.footer}>
        <span>Arvind SmartSpaces · Secure booking journey</span>
        <span>Need help? Contact your Sales Manager.</span>
      </footer>
    </main>
  );
}
