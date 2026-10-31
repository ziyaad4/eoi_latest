
"use client";

import { useState } from "react";

type Project = {
  id: string;
  code: string;
  name: string;
};

type CustomerLookup = {
  customerExists: boolean;
  customer?: {
    fullName: string;
    mobileNumber: string;
    email: string | null;
    mobileVerified: boolean;
  };
  sameProjectEnquiry: {
    enquiryNumber: string;
    status: string;
    createdAt: string;
  } | null;
  hasOtherProjectEnquiry: boolean;
};

export default function EnquiryForm({
  projects,
}: {
  projects: Project[];
}) {
  const [fullName, setFullName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [email, setEmail] = useState("");
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [source, setSource] = useState("WALK_IN");
  const [residenceType, setResidenceType] = useState("LOCAL");
  const [customerSourceType, setCustomerSourceType] = useState("DIRECT");
  const [sourceDetails, setSourceDetails] = useState("");
  const [attendingSmId, setAttendingSmId] = useState("");
  const [otp, setOtp] = useState("");
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [lookup, setLookup] = useState<CustomerLookup | null>(null);
  const [checkingLookup, setCheckingLookup] = useState(false);

  function showError(message: string) {
    setSuccess("");
    setError(message);
  }

  function showSuccess(message: string) {
    setError("");
    setSuccess(message);
  }

  function closeNotification() {
    setError("");
    setSuccess("");
  }

  async function handleLookup() {
    closeNotification();
    setLookup(null);

    if (!mobileNumber.trim() || !projectId) {
      showError("Enter a mobile number and select a project first.");
      return;
    }

    setCheckingLookup(true);

    try {
      const params = new URLSearchParams({
        mobileNumber: mobileNumber.trim(),
        projectId,
      });

      const response = await fetch(
        `/api/enquiries/lookup?${params.toString()}`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error ?? "Could not look up the customer.");
      }

      setLookup(data as CustomerLookup);
      showSuccess(
        data.customerExists
          ? "Existing customer details loaded successfully."
          : "No existing customer found. You can continue with registration."
      );
    } catch (err) {
      showError(
        err instanceof Error ? err.message : "Customer lookup failed."
      );
    } finally {
      setCheckingLookup(false);
    }
  }

  async function handleRequestOtp() {
    closeNotification();

    if (!fullName.trim() || !mobileNumber.trim() || !projectId) {
      showError("Enter the customer's name, mobile number and project.");
      return;
    }

    try {
      const response = await fetch("/api/enquiries/tagging-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request",
          fullName: fullName.trim(),
          mobileNumber: mobileNumber.trim(),
          email: email.trim(),
          projectId,
          residenceType,
          customerSourceType,
          sourceDetails: sourceDetails.trim(),
          attendingSmId: attendingSmId.trim(),
          source,
          notes: notes.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error ?? "Could not request OTP.");
      }

      setOtpRequested(true);
      setOtpVerified(false);
      setOtp("");
    } catch (err) {
      showError(
        err instanceof Error ? err.message : "Could not request OTP."
      );
    }
  }

  async function handleVerifyOtp() {
    closeNotification();

    if (otp.length !== 6) {
      showError("Please enter the complete 6-digit OTP.");
      return;
    }

    try {
      const response = await fetch("/api/enquiries/tagging-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          mobileNumber: mobileNumber.trim(),
          projectId,
          otp,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error ?? "OTP verification failed.");
      }

      setOtpVerified(true);

      showSuccess(
        data.message || "Customer successfully tagged to the project."
      );
    } catch (err) {
      showError(
        err instanceof Error ? err.message : "OTP verification failed."
      );
    }
  }

  const inputStyle = {
    width: "100%",
    padding: 12,
    border: "1px solid #ddd",
    borderRadius: 8,
    marginTop: 6,
    boxSizing: "border-box" as const,
  };

  return (
    <>
      {/* Floating notification overlay */}
      {(error || success) && (
        <div
          onClick={closeNotification}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9998,
            background: "rgba(0, 0, 0, 0.12)",
            backdropFilter: "blur(4px)",
            WebkitBackdropFilter: "blur(4px)",
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-start",
            padding: "24px 16px",
          }}
        >
          <div
            role={error ? "alert" : "status"}
            aria-live={error ? "assertive" : "polite"}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 420,
              padding: 16,
              borderRadius: 12,
              background: error ? "#FEECEC" : "#E8F7ED",
              border: `1px solid ${error ? "#F5B5B5" : "#A8DDB8"}`,
              boxShadow: "0 8px 30px rgba(0,0,0,0.18)",
              color: error ? "#991B1B" : "#166534",
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 12,
              animation: "notificationSlideIn 0.25s ease-out",
            }}
          >
            <div style={{ flex: 1 }}>
              <strong>
                {error ? "Something went wrong" : "Success"}
              </strong>

              <p style={{ margin: "6px 0 0", fontSize: 14 }}>
                {error || success}
              </p>
            </div>

            <button
              type="button"
              aria-label="Close notification"
              onClick={closeNotification}
              style={{
                border: 0,
                background: "transparent",
                color: "inherit",
                fontSize: 24,
                cursor: "pointer",
                lineHeight: 1,
                padding: 0,
              }}
            >
              ×
            </button>
          </div>
        </div>
      )}

      <style jsx>{`
        @keyframes notificationSlideIn {
          from {
            opacity: 0;
            transform: translateY(-15px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>

      <form
        onSubmit={(e) => e.preventDefault()}
        style={{
          display: "grid",
          gap: 20,
          padding: 24,
          border: "1px solid #e5e5e5",
          borderRadius: 12,
        }}
      >
        <label>
          Customer full name *
          <input
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            maxLength={191}
            style={inputStyle}
            placeholder="Enter full name"
          />
        </label>

        <label>
          Mobile number *
          <input
            required
            type="tel"
            value={mobileNumber}
            onChange={(e) => {
              setMobileNumber(e.target.value);
              setLookup(null);
              setOtp("");
              setOtpRequested(false);
              setOtpVerified(false);
              closeNotification();
            }}
            maxLength={20}
            style={inputStyle}
            placeholder="Enter mobile number"
          />
        </label>

        <label>
          Email address
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={191}
            style={inputStyle}
            placeholder="customer@example.com"
          />
        </label>

        <label>
          Project *
          <select
            required
            value={projectId}
            onChange={(e) => {
              setProjectId(e.target.value);
              setLookup(null);
              setOtp("");
              setOtpRequested(false);
              setOtpVerified(false);
              closeNotification();
            }}
            style={inputStyle}
          >
            {projects.length === 0 && (
              <option value="">No active projects available</option>
            )}

            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.code} — {project.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          Residence type *
          <select
            required
            value={residenceType}
            onChange={(e) => setResidenceType(e.target.value)}
            style={inputStyle}
          >
            <option value="LOCAL">Local</option>
            <option value="NRI">NRI</option>
            <option value="OUTSTATION">Outstation</option>
          </select>
        </label>

        <label>
          Customer source type *
          <select
            required
            value={customerSourceType}
            onChange={(e) => setCustomerSourceType(e.target.value)}
            style={inputStyle}
          >
            <option value="DIRECT">Direct</option>
            <option value="PARTNER">Partner</option>
            <option value="REFERENCE">Reference</option>
          </select>
        </label>

        <label>
          Source details
          <input
            value={sourceDetails}
            onChange={(e) => setSourceDetails(e.target.value)}
            maxLength={500}
            style={inputStyle}
            placeholder="Partner name, reference, etc."
          />
        </label>

        <label>
          Sales Manager attending
          <input
            value={attendingSmId}
            onChange={(e) => setAttendingSmId(e.target.value)}
            style={inputStyle}
            placeholder="Enter Sales Manager ID"
          />
        </label>

        <label>
          Enquiry source *
          <select
            value={source}
            onChange={(e) => setSource(e.target.value)}
            style={inputStyle}
          >
            <option value="WALK_IN">Walk-in</option>
            <option value="VIDEO_CALL">Video call</option>
            <option value="PHONE_CALL">Phone call</option>
            <option value="WEBSITE">Website</option>
            <option value="REFERRAL">Referral</option>
            <option value="OTHER">Other</option>
          </select>
        </label>

        <label>
          Notes
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={5000}
            rows={4}
            style={inputStyle}
            placeholder="Additional enquiry details"
          />
        </label>

        <button
          type="button"
          onClick={handleLookup}
          disabled={
            checkingLookup || !mobileNumber.trim() || !projectId
          }
          style={{
            padding: 12,
            border: "1px solid #8b2635",
            borderRadius: 8,
            background: "white",
            color: "#8b2635",
            fontWeight: 600,
            cursor: checkingLookup ? "wait" : "pointer",
          }}
        >
          {checkingLookup ? "Checking customer..." : "Check Customer"}
        </button>

        {lookup && (
          <section
            aria-live="polite"
            style={{
              padding: 16,
              border: "1px solid #ddd",
              borderRadius: 8,
              display: "grid",
              gap: 8,
            }}
          >
            <strong>
              {lookup.customerExists
                ? "Existing customer found"
                : "New customer"}
            </strong>

            {lookup.customer && (
              <>
                <p>Name: {lookup.customer.fullName}</p>
                <p>Mobile: {lookup.customer.mobileNumber}</p>
                <p>Email: {lookup.customer.email || "Not provided"}</p>
                <p>
                  Mobile verified:{" "}
                  {lookup.customer.mobileVerified ? "Yes" : "No"}
                </p>
              </>
            )}

            {lookup.sameProjectEnquiry ? (
              <p>
                An enquiry already exists for this project (
                {lookup.sameProjectEnquiry.enquiryNumber}, status:{" "}
                {lookup.sameProjectEnquiry.status}).
              </p>
            ) : lookup.customerExists ? (
              <p>No enquiry exists for this project yet.</p>
            ) : null}

            {lookup.hasOtherProjectEnquiry && (
              <p>This customer has an enquiry for another project.</p>
            )}

            <p style={{ color: "#666", margin: 0 }}>
              This is a read-only lookup. OTP tagging and source-validity
              checks have not been completed yet.
            </p>
          </section>
        )}

        <button
          type="button"
          disabled={
            !fullName.trim() ||
            !mobileNumber.trim() ||
            !projectId ||
            otpRequested ||
            projects.length === 0
          }
          onClick={handleRequestOtp}
          style={{
            padding: 12,
            border: 0,
            borderRadius: 8,
            background: "#8b2635",
            color: "white",
            fontWeight: 600,
            cursor: "pointer",
            opacity:
              !fullName.trim() ||
              !mobileNumber.trim() ||
              !projectId ||
              otpRequested
                ? 0.6
                : 1,
          }}
        >
          Request OTP
        </button>

        {otpRequested && (
          <div style={{ display: "grid", gap: 12 }}>
            <label>
              Enter OTP *
              <input
                required
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) => {
                  setOtp(
                    e.target.value.replace(/\D/g, "").slice(0, 6)
                  );
                  setOtpVerified(false);
                }}
                style={inputStyle}
                placeholder="Enter 6-digit OTP"
              />
            </label>

            <button
              type="button"
              disabled={otp.length !== 6 || otpVerified}
              onClick={handleVerifyOtp}
              style={{
                padding: 12,
                border: 0,
                borderRadius: 8,
                background: otpVerified ? "#18794e" : "#8b2635",
                color: "white",
                fontWeight: 600,
                cursor: "pointer",
                opacity:
                  otp.length !== 6 || otpVerified ? 0.6 : 1,
              }}
            >
              {otpVerified ? "OTP Verified ✓" : "Verify OTP"}
            </button>
          </div>
        )}
      </form>
    </>
  );
}
