"use client";

import { useState } from "react";
import styles from "./Kyc.module.css";

export default function KycDocumentUpload({ token, applicantId, residenceType }: { token: string; applicantId: string; residenceType: string }) {
  const [documentType, setDocumentType] = useState("PAN");
  const documentOptions = residenceType === "NRI"
    ? [
        ["PAN", "PAN card"],
        ["PASSPORT", "Passport"],
        ["OCI", "OCI copy"],
        ["PAN_ACKNOWLEDGEMENT", "PAN-applied acknowledgement"],
        ["NRI_STATUS_PROOF", "NRI status proof"],
        ["INTERNATIONAL_ADDRESS_PROOF", "International address proof"],
        ["APPLICANT_PHOTO", "Passport photo / selfie"],
        ["ADDRESS_PROOF", "Other address proof"],
        ["OTHER", "Other supporting document"],
      ]
    : [
        ["PAN", "PAN card"],
        ["AADHAAR", "Aadhaar document"],
        ["APPLICANT_PHOTO", "Passport photo / selfie"],
        ["ADDRESS_PROOF", "Address proof"],
        ["OTHER", "Other supporting document"],
      ];
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function upload() {
    if (!file) {
      setError("Choose a PDF, JPG or PNG file first.");
      return;
    }
    setPending(true);
    setError("");
    setMessage("");
    try {
      const form = new FormData();
      form.set("token", token);
      form.set("applicantId", applicantId);
      form.set("documentType", documentType);
      form.set("file", file);
      const response = await fetch("/api/allotment/kyc/documents/upload", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not upload the document.");
      setMessage(result.message);
      setFile(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not upload the document.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={styles.uploadPanel}>
      <h4>Upload a document for manual review</h4>
      <p>Use this if an automated check cannot complete. Accepted formats: PDF, JPG or PNG, up to 10 MB.</p>
      <select value={documentType} onChange={(event) => setDocumentType(event.target.value)}>
        {documentOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      <button type="button" className={styles.secondaryButton} onClick={upload} disabled={pending || !file}>{pending ? "Uploading securely…" : "Upload for review"}</button>
      {message && <p className={styles.uploadMessage} role="status">{message}</p>}
      {error && <p className={styles.uploadError} role="alert">{error}</p>}
    </div>
  );
}
