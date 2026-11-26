"use client";

import { useState } from "react";

type Project = { id: string; code: string; name: string };
type StaffOption = { id: string; fullName: string };
type CustomerLookup = {
  customerExists: boolean;
  customer?: {
    fullName: string;
    mobileNumber: string;
    email: string | null;
    mobileVerified: boolean;
  };
  sameProjectEnquiry: {
    id: string;
    enquiryNumber: string;
    status: string;
    createdAt: string;
    walkInCompleted: boolean;
  } | null;
  hasOtherProjectEnquiry: boolean;
};

export default function EnquiryForm({
  projects,
  salesExecutives,
  salesManagers = [],
}: {
  projects: Project[];
  salesExecutives: StaffOption[];
  salesManagers?: StaffOption[];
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
  const [createdEnquiry, setCreatedEnquiry] = useState<{ id: string; enquiryNumber: string; status: string } | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [lookup, setLookup] = useState<CustomerLookup | null>(null);
  const [checkingLookup, setCheckingLookup] = useState(false);
  const [requestingOtp, setRequestingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [salesExecutiveId, setSalesExecutiveId] = useState(
  salesExecutives[0]?.id ?? ""
);

  function showError(message: string) { setSuccess(""); setError(message); }
  function showSuccess(message: string) { setError(""); setSuccess(message); }
  function closeNotification() { setError(""); setSuccess(""); }

  async function handleLookup() {
    closeNotification();
    setLookup(null);
    if (!/^\d{10}$/.test(mobileNumber)) {
  showError("Enter a valid 10-digit mobile number.");
  return;
}
    setCheckingLookup(true);
    try {
const params = new URLSearchParams({
  mobileNumber: `+91${mobileNumber.trim()}`,
  projectId,
});      
const response = await fetch(`/api/enquiries/lookup?${params.toString()}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not look up the customer.");
      setLookup(data as CustomerLookup);
      showSuccess(data.customerExists
        ? "Existing customer details loaded successfully."
        : "No existing customer found. You can continue with registration.");
    } catch (err) {
      showError(err instanceof Error ? err.message : "Customer lookup failed.");
    } finally { setCheckingLookup(false); }
  }

  async function handleRequestOtp() {
    closeNotification();
    if (
  !fullName.trim() ||
  !mobileNumber.trim() ||
  !projectId ||
  !salesExecutiveId
) {
      showError("Enter the customer&apos;s name, mobile number and project.");
      return;
    }
    if (!/^\d{10}$/.test(mobileNumber)) {
  showError("Enter a valid 10-digit mobile number.");
  return;
}
    setRequestingOtp(true);
    try {
      const response = await fetch("/api/enquiries/tagging-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request",
          salesExecutiveId,
          fullName: fullName.trim(),
          mobileNumber: `+91${mobileNumber.trim()}`,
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
      if (!response.ok) throw new Error(data.error ?? "Could not request OTP.");
      setOtpRequested(true);
      setOtpVerified(false);
      setOtp("");
      showSuccess("OTP request sent. Ask the customer to share the verification code.");
    } catch (err) {
      showError(err instanceof Error ? err.message : "Could not request OTP.");
    } finally { setRequestingOtp(false); }
  }

  async function handleVerifyOtp() {
    closeNotification();
    if (otp.length !== 6) {
      showError("Please enter the complete 6-digit OTP.");
      return;
    }
    setVerifyingOtp(true);
    try {
      const response = await fetch("/api/enquiries/tagging-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
body: JSON.stringify({
  action: "verify",
  mobileNumber: `+91${mobileNumber.trim()}`,
  projectId,
  otp,
}),      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "OTP verification failed.");
      setOtpVerified(true);
      if (data.enquiry?.id && data.enquiry?.enquiryNumber) {
        setCreatedEnquiry(data.enquiry);
        showSuccess(data.updatedExisting
          ? `Customer verified. Existing enquiry ${data.enquiry.enquiryNumber} was updated.`
          : `Customer verified. Enquiry ${data.enquiry.enquiryNumber} has been created and saved.`);
      } else {
        showSuccess(data.message || "Customer successfully tagged to the project.");
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : "OTP verification failed.");
    } finally { setVerifyingOtp(false); }
  }

  function resetCustomerVerification() {
    setLookup(null);
    setOtp("");
    setOtpRequested(false);
    setOtpVerified(false);
    setCreatedEnquiry(null);
    closeNotification();
  }

  return (
    <form className="new-enquiry-form" onSubmit={(e) => e.preventDefault()}>
      {(error || success) && (
        <div className={`new-enquiry-notice ${error ? "is-error" : "is-success"}`} role={error ? "alert" : "status"} aria-live={error ? "assertive" : "polite"}>
          <span className="new-enquiry-notice-icon" aria-hidden="true">{error ? "!" : "✓"}</span>
          <p>{error || success}</p>
          <button type="button" onClick={closeNotification} aria-label="Dismiss message">×</button>
        </div>
      )}

      <section className="enquiry-form-section">
        <div className="enquiry-section-heading">
          <span className="enquiry-section-index">01</span>
          <div><h2>Customer information</h2><p>Enter the customer&apos;s contact details to check whether they already exist.</p></div>
        </div>
        <div className="enquiry-fields-grid">
          <label className="enquiry-field" htmlFor="customer-full-name"><span>Customer full name <b>*</b></span>
            <input id="customer-full-name" required value={fullName} onChange={e => setFullName(e.target.value)} maxLength={191} placeholder="Enter full name" autoComplete="name"/>
          </label>
          <label className="enquiry-field" htmlFor="customer-mobile">
  <span>Mobile number <b>*</b></span>

  <div className="mobile-input-wrapper">
    <span className="mobile-country-code">+91</span>

    <input
      id="customer-mobile"
      required
      type="tel"
      value={mobileNumber}
      onChange={(e) => {
        const value = e.target.value.replace(/\D/g, "").slice(0, 10);
        setMobileNumber(value);
        resetCustomerVerification();
      }}
      maxLength={10}
      placeholder="Enter 10-digit mobile number"
      autoComplete="tel-national"
    />
  </div>

  <small>Enter the customer's 10-digit mobile number.</small>
</label>
          <label className="enquiry-field enquiry-field-wide" htmlFor="customer-email"><span>Email address <small>Optional</small></span>
            <input id="customer-email" type="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={191} placeholder="customer@example.com" autoComplete="email"/>
          </label>
        </div>
      </section>

      <section className="enquiry-form-section">
        <div className="enquiry-section-heading">
          <span className="enquiry-section-index">02</span>
          <div><h2>Project and customer profile</h2><p>Choose the active project and capture the customer&apos;s profile.</p></div>
        </div>
        <label className="enquiry-field enquiry-field-wide" htmlFor="sales-executive">
  <span>Assign to Sales Executive <b>*</b></span>
  <select
    id="sales-executive"
    required
    value={salesExecutiveId}
    disabled={otpRequested}
    onChange={(e) => setSalesExecutiveId(e.target.value)}
  >
    <option value="">Select Sales Executive</option>
    {salesExecutives.map((executive) => (
      <option key={executive.id} value={executive.id}>
        {executive.fullName}
      </option>
    ))}
  </select>
</label>
        <div className="enquiry-fields-grid">
          <label className="enquiry-field enquiry-field-wide" htmlFor="enquiry-project"><span>Project <b>*</b></span>
            <select id="enquiry-project" required value={projectId} onChange={e => {setProjectId(e.target.value);resetCustomerVerification();}}>
              {projects.map(project => <option key={project.id} value={project.id}>{project.code} — {project.name}</option>)}
            </select>
          </label>
          <label className="enquiry-field" htmlFor="residence-type"><span>Residence type <b>*</b></span>
            <select id="residence-type" required value={residenceType} onChange={e => setResidenceType(e.target.value)}>
              <option value="LOCAL">Local</option><option value="NRI">NRI</option><option value="OUTSTATION">Outstation</option>
            </select>
          </label>
          <label className="enquiry-field" htmlFor="customer-source-type"><span>Customer source type <b>*</b></span>
            <select id="customer-source-type" required value={customerSourceType} onChange={e => setCustomerSourceType(e.target.value)}>
              <option value="DIRECT">Direct</option><option value="PARTNER">Partner</option><option value="REFERENCE">Reference</option>
            </select>
          </label>
          <label className="enquiry-field" htmlFor="source-details"><span>Source details <small>Optional</small></span>
            <input id="source-details" value={sourceDetails} onChange={e => setSourceDetails(e.target.value)} maxLength={500} placeholder="Partner name, reference, etc."/>
          </label>
          <label className="enquiry-field" htmlFor="attending-manager"><span>Sales Manager attending <small>Optional</small></span>
            <input id="attending-manager" value={attendingSmId} onChange={e => setAttendingSmId(e.target.value)} placeholder="Enter Sales Manager ID"/>
          </label>
        </div>
      </section>

      <section className="enquiry-form-section">
        <div className="enquiry-section-heading">
          <span className="enquiry-section-index">03</span>
          <div><h2>Enquiry details</h2><p>Record how the customer reached your team and any useful context.</p></div>
        </div>
        <div className="enquiry-fields-grid">
          <label className="enquiry-field" htmlFor="enquiry-source"><span>Enquiry source <b>*</b></span>
            <select id="enquiry-source" value={source} onChange={e => setSource(e.target.value)}>
              <option value="WALK_IN">Walk-in</option><option value="VIDEO_CALL">Video call</option><option value="PHONE_CALL">Phone call</option><option value="WEBSITE">Website</option><option value="REFERRAL">Referral</option><option value="OTHER">Other</option>
            </select>
          </label>
          <label className="enquiry-field enquiry-field-wide" htmlFor="enquiry-notes"><span>Notes <small>Optional</small></span>
            <textarea id="enquiry-notes" value={notes} onChange={e => setNotes(e.target.value)} maxLength={5000} rows={4} placeholder="Add customer preferences, requirements or other relevant details."/>
          </label>
        </div>
      </section>

      <section className="enquiry-form-section enquiry-verification-section">
        <div className="enquiry-section-heading">
          <span className="enquiry-section-index">04</span>
          <div><h2>Customer lookup and verification</h2><p>Check for existing records, then request and verify the customer&apos;s OTP.</p></div>
        </div>
        <div className="enquiry-verification-card">
          <div className="enquiry-verification-copy"><strong>Check existing customer</strong><p>We will look up the mobile number against the selected project. This check does not create a new enquiry.</p></div>
          <button type="button" className="btn btn-secondary" onClick={handleLookup} disabled={checkingLookup || !/^\d{10}$/.test(mobileNumber) || !projectId}>
            {checkingLookup ? "Checking customer…" : "Check customer"}
          </button>
        </div>

        {lookup && <div className="enquiry-lookup-result" aria-live="polite">
          <div className="enquiry-lookup-result-heading"><strong>{lookup.customerExists ? "Existing customer found" : "New customer"}</strong><span className={lookup.customerExists ? "enquiry-result-tag is-existing" : "enquiry-result-tag is-new"}>{lookup.customerExists ? "Existing record" : "No existing record"}</span></div>
          {lookup.customer && <dl className="enquiry-lookup-grid">
            <div><dt>Name</dt><dd>{lookup.customer.fullName}</dd></div>
            <div><dt>Mobile</dt><dd>{lookup.customer.mobileNumber}</dd></div>
            <div><dt>Email</dt><dd>{lookup.customer.email || "Not provided"}</dd></div>
            <div><dt>Mobile verified</dt><dd>{lookup.customer.mobileVerified ? "Yes" : "No"}</dd></div>
          </dl>}
          {lookup.sameProjectEnquiry ? <p className="enquiry-lookup-warning">An enquiry already exists for this project ({lookup.sameProjectEnquiry.enquiryNumber}, status: {lookup.sameProjectEnquiry.status}).</p> : lookup.customerExists ? <p>No enquiry exists for this project yet.</p> : null}
          {lookup.hasOtherProjectEnquiry && <p className="enquiry-lookup-warning">This customer has an enquiry for another project.</p>}
          <p className="enquiry-lookup-footnote">This is a read-only lookup. OTP tagging and source-validity checks have not been completed yet.</p>
        </div>}

        <div className="enquiry-otp-card">
          <div className="enquiry-verification-copy"><strong>Verify customer mobile</strong><p>Request a one-time password, then enter the six-digit code shared by the customer.</p></div>
          {!otpRequested ? <button type="button" className="btn" onClick={handleRequestOtp} disabled={
  !fullName.trim() ||
  !/^\d{10}$/.test(mobileNumber) ||
  !projectId ||
  !salesExecutiveId ||
  requestingOtp
}>
            {requestingOtp ? "Requesting OTP…" : "Request OTP"}
          </button> : <div className="enquiry-otp-entry">
            <label className="enquiry-field" htmlFor="customer-otp"><span>6-digit OTP <b>*</b></span>
              <input id="customer-otp" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={e => {setOtp(e.target.value.replace(/\D/g, "").slice(0,6));setOtpVerified(false);}} placeholder="Enter verification code"/>
            </label>
            <button type="button" className={otpVerified ? "btn btn-secondary" : "btn"} disabled={otp.length !== 6 || otpVerified || verifyingOtp} onClick={handleVerifyOtp}>
              {verifyingOtp ? "Saving enquiry…" : otpVerified ? "OTP verified ✓" : "Verify OTP & save enquiry"}
            </button>
          </div>}
          {otpVerified && <p className="enquiry-verified-note">Customer mobile verified and tagged to the selected project.</p>}
          {createdEnquiry && <div className="enquiry-created-confirmation" role="status">
            <div><strong>Enquiry saved successfully</strong><span>{createdEnquiry.enquiryNumber} · {createdEnquiry.status.replaceAll("_", " ")}</span></div>
<span className="enquiry-assignment-confirmation">
  Assigned to {
    salesExecutives.find(
      (executive) => executive.id === salesExecutiveId
    )?.fullName
  }
</span> 
<a
      href={`/sales/enquiries/${createdEnquiry.id}/walk-in`}
      className="btn"
    >
      Open Walk-in Form
    </a>
         </div>}
        </div>
      </section>

      <div className="new-enquiry-footer">
        <p>After the customer shares the OTP, verifying it will save the enquiry and tag the customer to this project.</p>
        <span className="new-enquiry-status-note">{createdEnquiry ? "Enquiry saved" : otpVerified ? "Mobile verified" : "Mobile verification pending"}</span>
      </div>
    </form>
  );
}
type SalesExecutive = {
  id: string;
  fullName: string;
};
