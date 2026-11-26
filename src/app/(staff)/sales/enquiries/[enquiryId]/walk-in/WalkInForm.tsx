"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import FloatingAlertToast from "@/src/components/FloatingAlertToast";

type WalkInFormProps = {
  enquiryId: string;
  enquiryNumber: string;
  isGre: boolean;
  customer: {
    fullName: string;
    mobileNumber: string;
    email: string | null;
    residenceType: "LOCAL" | "NRI" | "OUTSTATION";
  };
  project: {
    name: string;
    code: string;
  };
};

type InterestedLocation = {
  id: string;
  name: string;
  city: string;
  state: string;
  isActive: boolean;
};

type FormData = {
  professionWithCompany: string;
  dateOfBirth: string;
  age: string;
  address: string;
  pinCode: string;
  city: string;
  state: string;
  nriAlternativeMobile: string;
  investmentAmount: string;
  purposeOfBuying: string;
  possessionTimeline: string;
  realEstateType: string;
  typology: string;
  otherLocations: string;
};

const initialForm: FormData = {
  professionWithCompany: "",
  dateOfBirth: "",
  age: "",
  address: "",
  pinCode: "",
  city: "",
  state: "",
  nriAlternativeMobile: "",
  investmentAmount: "",
  purposeOfBuying: "",
  possessionTimeline: "",
  realEstateType: "",
  typology: "",
  otherLocations: "",
};

function calculateAge(dateOfBirth: string): string {
  if (!dateOfBirth) return "";

  const dob = new Date(`${dateOfBirth}T00:00:00`);
  const today = new Date();

  let age = today.getFullYear() - dob.getFullYear();

  const hasHadBirthday =
    today.getMonth() > dob.getMonth() ||
    (today.getMonth() === dob.getMonth() &&
      today.getDate() >= dob.getDate());

  if (!hasHadBirthday) age--;

  return age >= 0 ? String(age) : "";
}

function saveBadgeClass(status: string) {
  if (status === "Saved") return "badge badge-success";
  if (status === "Saving..." || status === "Unsaved changes") return "badge badge-warning";
  if (status === "Save failed" || status === "Load failed") return "badge badge-danger";
  return "badge badge-info";
}

export default function WalkInForm({
  enquiryId,
  enquiryNumber,
  customer,
  project,
  isGre,
}: WalkInFormProps) {
  const router = useRouter();
  const isNRI = customer.residenceType === "NRI";

  const [form, setForm] = useState<FormData>(initialForm);
  const [availableLocations, setAvailableLocations] = useState<InterestedLocation[]>([]);
  const [selectedLocationIds, setSelectedLocationIds] = useState<string[]>([]);
  const [locationSearch, setLocationSearch] = useState("");
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [saveStatus, setSaveStatus] = useState("Loading...");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notification, setNotification] = useState("");
  const [notificationType, setNotificationType] =
    useState<"success" | "error">("success");
  const [pinCodeStatus, setPinCodeStatus] = useState("");

  const revision = useRef(0);

  useEffect(() => {
    let cancelled = false;

    async function loadForm() {
      try {
        const response = await fetch(`/api/walk-in/${enquiryId}`);

        if (!response.ok) {
          throw new Error("Failed to load form");
        }

        const result = await response.json();
        const saved = result.form;
        if (!cancelled) {
          const savedLocationDetails =
            saved?.selectedLocations?.map(
              (item: { location: InterestedLocation }) => item.location
            ) ?? [];

          const locationMap = new Map<string, InterestedLocation>(
            [
              ...(result.availableLocations ?? []),
              ...savedLocationDetails,
            ].map((location: InterestedLocation) => [location.id, location] as const)
          );

          setAvailableLocations(Array.from(locationMap.values()));
          setSelectedLocationIds(
            saved?.selectedLocations?.map(
              (item: { locationId: string }) => item.locationId
            ) ?? []
          );
        }

        if (cancelled) return;

        if (saved) {
          setForm({
            professionWithCompany: saved.professionWithCompany ?? "",
            dateOfBirth: saved.dateOfBirth
              ? new Date(saved.dateOfBirth).toISOString().slice(0, 10)
              : "",
            age: saved.age != null ? String(saved.age) : "",
            address: saved.address ?? "",
            pinCode: saved.pinCode ?? "",
            city: saved.city ?? "",
            state: saved.state ?? "",
            nriAlternativeMobile: saved.nriAlternativeMobile ?? "",
            investmentAmount:
              saved.investmentAmount != null ? String(saved.investmentAmount) : "",
            purposeOfBuying: saved.purposeOfBuying ?? "",
            possessionTimeline: saved.possessionTimeline ?? "",
            realEstateType: saved.realEstateType ?? "",
            typology: saved.typology ?? "",
            otherLocations: saved.otherLocations ?? "",
          });
        }

        setHasChanges(false);
        setIsLoaded(true);
        setSaveStatus(saved ? "Saved" : "Not saved yet");
      } catch (error) {
        if (cancelled) return;

        console.error("Walk-in form loading error:", error);
        setSaveStatus("Load failed");
      }
    }

    void loadForm();

    return () => {
      cancelled = true;
    };
  }, [enquiryId]);

  useEffect(() => {
    if (!isLoaded || isNRI) return;

    const pinCode = form.pinCode.trim();

    if (!pinCode) {
      setPinCodeStatus("");
      return;
    }

    if (form.city.trim() && form.state.trim()) {
      return;
    }

    if (!/^\d{6}$/.test(pinCode)) {
      setPinCodeStatus("Enter a 6-digit PIN code.");
      return;
    }

    const controller = new AbortController();

    const timer = setTimeout(async () => {
      setPinCodeStatus("Looking up PIN code...");

      try {
        const response = await fetch(`/api/postal-pincode/${pinCode}`, {
          signal: controller.signal,
        });
        const result = await response.json();

        if (!response.ok) {
          setPinCodeStatus(result.message || "Unable to find this PIN code.");
          return;
        }

        setForm((previous) => ({
          ...previous,
          city: result.city,
          state: result.state,
        }));
        revision.current += 1;
        setHasChanges(true);
        setSaveStatus("Unsaved changes");
        setPinCodeStatus(
          "City and State filled automatically. You can edit them if needed."
        );
      } catch (error) {
        if (controller.signal.aborted) return;

        console.error("PIN code lookup error:", error);
        setPinCodeStatus("Lookup failed. Please enter City and State manually.");
      }
    }, 400);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [form.pinCode, form.city, form.state, isLoaded, isNRI]);

  function updateField(field: keyof FormData, value: string) {
    revision.current += 1;

    setForm((previous) => ({
      ...previous,
      [field]: value,
      ...(field === "pinCode" ? { city: "", state: "" } : {}),
    }));

    setHasChanges(true);
    setSaveStatus("Unsaved changes");
  }

  function updateSelectedLocations(locationId: string) {
    revision.current += 1;

    setSelectedLocationIds((previous) =>
      previous.includes(locationId)
        ? previous.filter((id) => id !== locationId)
        : [...previous, locationId]
    );

    setHasChanges(true);
    setSaveStatus("Unsaved changes");
  }

  async function handleSaveDraft() {
    if (!isLoaded || isSubmitting) return;

    try {
      setSaveStatus("Saving...");

      const currentRevision = revision.current;

      const response = await fetch(`/api/walk-in/${enquiryId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...form,
          selectedLocationIds,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Failed to save draft");
      }

      if (revision.current === currentRevision) {
        setHasChanges(false);
        setSaveStatus("Saved");
      } else {
        setSaveStatus("Unsaved changes");
      }

      setNotificationType("success");
      setNotification("Draft saved successfully.");
    } catch (error) {
      console.error(error);
      setSaveStatus("Save failed");
      setNotificationType("error");
      setNotification("Unable to save draft. Please try again.");
    }
  }

  useEffect(() => {
    if (!isLoaded || !hasChanges || isSubmitting) return;

    const timer = setTimeout(async () => {
      const currentRevision = revision.current;

      try {
        setSaveStatus("Saving...");

        const response = await fetch(`/api/walk-in/${enquiryId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            ...form,
            selectedLocationIds,
          }),
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result.message || `Failed to save draft (HTTP ${response.status})`
          );
        }

        if (revision.current === currentRevision) {
          setHasChanges(false);
          setSaveStatus("Saved");
        } else {
          setSaveStatus("Unsaved changes");
        }
      } catch (error) {
        console.error("Auto-save error:", error);
        setSaveStatus("Save failed");
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [form, selectedLocationIds, enquiryId, isLoaded, hasChanges, isSubmitting]);

  async function handleSubmit() {
    if (!isLoaded || isSubmitting) return;

    const missingFields: string[] = [];

    if (!form.dateOfBirth && !form.age) {
      missingFields.push("Date of Birth or Age");
    }

    if (!isNRI && !/^\d{6}$/.test(form.pinCode.trim())) {
      missingFields.push(
        form.pinCode.trim() ? "Valid 6-digit Pin Code" : "Pin Code"
      );
    }

    if (isNRI && !form.nriAlternativeMobile.trim()) {
      missingFields.push("NRI Alternative Mobile Number");
    }

    if (!form.realEstateType) {
      missingFields.push("Type of Real Estate");
    }

    if (!form.typology) {
      missingFields.push("Typology");
    }

    if (missingFields.length > 0) {
      setNotificationType("error");
      setNotification(`Please complete: ${missingFields.join(", ")}`);
      return;
    }

    setIsSubmitting(true);
    setNotification("");

    try {
      const response = await fetch(`/api/walk-in/${enquiryId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...form,
          selectedLocationIds,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        const missing = result.missingFields;

        throw new Error(
          missing?.length
            ? `Please complete: ${missing.join(", ")}`
            : result.message || "Submission failed"
        );
      }

      setHasChanges(false);
      setSaveStatus("Saved");
      setNotificationType("success");
      setNotification("Walk-in Form submitted successfully!");

      setTimeout(() => {
        router.push(
          isGre ? "/gre/tagging" : `/sales/enquiries/${enquiryId}`
        );
        router.refresh();
      }, 1200);
    } catch (error) {
      console.error("Walk-in submission error:", error);

      setNotificationType("error");
      setNotification(
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again."
      );

      setIsSubmitting(false);
    }
  }

  const filteredLocations = availableLocations.filter((location) => {
    const isVisible = location.isActive || selectedLocationIds.includes(location.id);
    const searchText = locationSearch.trim().toLowerCase();
    const matchesSearch =
      !searchText ||
      `${location.name} ${location.city} ${location.state}`
        .toLowerCase()
        .includes(searchText);

    return isVisible && matchesSearch;
  });

  return (
    <div className="walkin-container">
      <FloatingAlertToast
        message={notification || null}
        variant={notificationType}
      />

      <div className="walkin-topbar">
        <Link
          href={isGre ? "/gre/tagging" : `/sales/enquiries/${enquiryId}`}
          className="finance-back-link"
          style={{ marginBottom: 0 }}
        >
          ← {isGre ? "Back to customer tagging" : "Back to enquiry"}
        </Link>
        <span className="field-hint">
          {enquiryNumber} · {customer.residenceType}
        </span>
      </div>

      <header className="walkin-header">
        <div>
          <p className="sales-eyebrow">WALK-IN DISCOVERY</p>
          <h1>Walk-in Customer Form</h1>
          <p className="sales-subtitle">
            Capture customer profile, residential details, and property preferences for {project.code} — {project.name}.
          </p>
        </div>

        <div className="walkin-header-meta">
          <span className={saveBadgeClass(saveStatus)}>{saveStatus}</span>
          <span className="field-hint" style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem" }}>
            ID: {enquiryId}
          </span>
        </div>
      </header>

      {!isLoaded && (
        <div className="walkin-card">
          <p className="field-hint">
            {saveStatus === "Load failed"
              ? "Unable to load saved information. Please refresh the page."
              : "Loading Walk-in Form…"}
          </p>
        </div>
      )}

      {/* 1. Customer Information */}
      <section className="walkin-card">
        <div className="walkin-card-head">
          <span className="walkin-step-tag">01</span>
          <div>
            <h2>Customer Information</h2>
            <p className="field-hint">Verified lead details synced from the enquiry record</p>
          </div>
        </div>

        <div className="walkin-field-grid">
          <div className="field">
            <label className="field-label" htmlFor="walkin-project-name">
              Project Name
            </label>
            <input id="walkin-project-name" value={project.name} readOnly />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="walkin-customer-name">
              Customer Name
            </label>
            <input id="walkin-customer-name" value={customer.fullName} readOnly />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="walkin-mobile">
              Mobile Number
            </label>
            <input id="walkin-mobile" value={customer.mobileNumber} readOnly />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="walkin-email">
              Email ID
            </label>
            <input id="walkin-email" value={customer.email ?? ""} readOnly />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="walkin-residence-type">
              Residential Status
            </label>
            <input id="walkin-residence-type" value={customer.residenceType} readOnly />
          </div>
        </div>
      </section>

      {/* 2A. Local / Outstation Personal Information */}
      {!isNRI && (
        <section className="walkin-card">
          <div className="walkin-card-head">
            <span className="walkin-step-tag">02</span>
            <div>
              <h2>Personal Information</h2>
              <p className="field-hint">Occupation, age, and residential address details</p>
            </div>
          </div>

          <div className="walkin-field-grid">
            <div className="field">
              <label className="field-label" htmlFor="walkin-profession">
                Profession with Company Name
              </label>
              <input
                id="walkin-profession"
                placeholder="e.g. Senior Engineer at Acme Corp"
                value={form.professionWithCompany}
                onChange={(e) =>
                  updateField("professionWithCompany", e.target.value)
                }
                disabled={!isLoaded || isSubmitting}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="walkin-dob">
                Date of Birth *
              </label>
              <input
                id="walkin-dob"
                required
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => {
                  const dob = e.target.value;
                  updateField("dateOfBirth", dob);
                  updateField("age", calculateAge(dob));
                }}
                disabled={!isLoaded || isSubmitting}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="walkin-age">
                Age
              </label>
              <input
                id="walkin-age"
                type="number"
                min="1"
                max="120"
                value={form.age}
                onChange={(e) => updateField("age", e.target.value)}
                readOnly={Boolean(form.dateOfBirth)}
                disabled={!isLoaded || isSubmitting}
                placeholder={
                  form.dateOfBirth
                    ? "Calculated from date of birth"
                    : "Enter age if DOB is unavailable"
                }
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="walkin-pincode">
                Pin Code *
              </label>
              <input
                id="walkin-pincode"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                placeholder="6-digit PIN code"
                value={form.pinCode}
                onChange={(e) =>
                  updateField(
                    "pinCode",
                    e.target.value.replace(/\D/g, "").slice(0, 6)
                  )
                }
                maxLength={6}
                disabled={!isLoaded || isSubmitting}
              />
              {pinCodeStatus && (
                <span className="field-hint" role="status">
                  {pinCodeStatus}
                </span>
              )}
            </div>

            <div className="field">
              <label className="field-label" htmlFor="walkin-city">
                City / District
              </label>
              <input
                id="walkin-city"
                value={form.city}
                onChange={(e) => updateField("city", e.target.value)}
                disabled={!isLoaded || isSubmitting}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="walkin-state">
                State
              </label>
              <input
                id="walkin-state"
                value={form.state}
                onChange={(e) => updateField("state", e.target.value)}
                disabled={!isLoaded || isSubmitting}
              />
            </div>

            <div className="field walkin-span-2">
              <label className="field-label" htmlFor="walkin-address">
                Address
              </label>
              <textarea
                id="walkin-address"
                rows={3}
                placeholder="Street address, building, locality"
                value={form.address}
                onChange={(e) => updateField("address", e.target.value)}
                disabled={!isLoaded || isSubmitting}
              />
            </div>
          </div>
        </section>
      )}

      {/* 2B. NRI Information */}
      {isNRI && (
        <section className="walkin-card">
          <div className="walkin-card-head">
            <span className="walkin-step-tag">02</span>
            <div>
              <h2>NRI Information</h2>
              <p className="field-hint">Overseas contact and personal details</p>
            </div>
          </div>

          <div className="walkin-field-grid">
            <div className="field">
              <label className="field-label" htmlFor="walkin-nri-indian-mobile">
                Indian Mobile Number
              </label>
              <input
                id="walkin-nri-indian-mobile"
                value={customer.mobileNumber}
                readOnly
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="walkin-nri-alt-mobile">
                NRI Alternative Mobile Number *
              </label>
              <input
                id="walkin-nri-alt-mobile"
                type="tel"
                value={form.nriAlternativeMobile}
                onChange={(e) =>
                  updateField("nriAlternativeMobile", e.target.value)
                }
                disabled={!isLoaded || isSubmitting}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="walkin-nri-market">
                International Market
              </label>
              <input
                id="walkin-nri-market"
                readOnly
                value=""
                placeholder="Will be detected from country code"
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="walkin-nri-dob">
                Date of Birth *
              </label>
              <input
                id="walkin-nri-dob"
                type="date"
                value={form.dateOfBirth}
                onChange={(e) => {
                  const dob = e.target.value;
                  updateField("dateOfBirth", dob);
                  updateField("age", calculateAge(dob));
                }}
                disabled={!isLoaded || isSubmitting}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="walkin-nri-age">
                Age
              </label>
              <input
                id="walkin-nri-age"
                type="number"
                min="1"
                max="120"
                value={form.age}
                onChange={(e) => updateField("age", e.target.value)}
                readOnly={Boolean(form.dateOfBirth)}
                disabled={!isLoaded || isSubmitting}
                placeholder={
                  form.dateOfBirth
                    ? "Calculated from date of birth"
                    : "Enter age if DOB is unavailable"
                }
              />
            </div>
          </div>
        </section>
      )}

      {/* 3. Investment Preferences */}
      <section className="walkin-card">
        <div className="walkin-card-head">
          <span className="walkin-step-tag">03</span>
          <div>
            <h2>Investment Preferences</h2>
            <p className="field-hint">Budget, timeline, configuration, and preferred locations</p>
          </div>
        </div>

        <div className="walkin-field-grid">
          <div className="field">
            <label className="field-label" htmlFor="walkin-investment">
              Investment Amount (₹)
            </label>
            <input
              id="walkin-investment"
              type="number"
              min="0"
              placeholder="e.g. 8500000"
              value={form.investmentAmount}
              onChange={(e) =>
                updateField("investmentAmount", e.target.value)
              }
              disabled={!isLoaded || isSubmitting}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="walkin-timeline">
              Possession Timeline
            </label>
            <select
              id="walkin-timeline"
              value={form.possessionTimeline}
              onChange={(e) =>
                updateField("possessionTimeline", e.target.value)
              }
              disabled={!isLoaded || isSubmitting}
            >
              <option value="">Select timeline</option>
              <option value="Immediate">Immediate</option>
              <option value="Within 6 months">Within 6 months</option>
              <option value="Within 1 year">Within 1 year</option>
              <option value="1-2 years">1-2 years</option>
              <option value="2+ years">2+ years</option>
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="walkin-property-type">
              Type of Real Estate *
            </label>
            <select
              id="walkin-property-type"
              value={form.realEstateType}
              onChange={(e) =>
                updateField("realEstateType", e.target.value)
              }
              disabled={!isLoaded || isSubmitting}
            >
              <option value="">Select property type</option>
              <option value="Apartment">Apartment</option>
              <option value="Plot">Plot</option>
              <option value="Retail">Retail</option>
              <option value="Office">Office</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="walkin-typology">
              Typology *
            </label>
            <select
              id="walkin-typology"
              value={form.typology}
              onChange={(e) => updateField("typology", e.target.value)}
              disabled={!isLoaded || isSubmitting}
            >
              <option value="">Select typology</option>
              <option value="1 BHK">1 BHK</option>
              <option value="2 BHK">2 BHK</option>
              <option value="3 BHK">3 BHK</option>
              <option value="4 BHK">4 BHK</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div className="field walkin-span-2">
            <label className="field-label" htmlFor="walkin-purpose">
              Purpose of Buying
            </label>
            <textarea
              id="walkin-purpose"
              rows={3}
              placeholder="Self-use, long-term investment, family upgrade…"
              value={form.purposeOfBuying}
              onChange={(e) =>
                updateField("purposeOfBuying", e.target.value)
              }
              disabled={!isLoaded || isSubmitting}
            />
          </div>

          <div className="field walkin-span-2">
            <label className="field-label" htmlFor="walkin-location-search">
              Other Locations Interested In
            </label>
            <input
              id="walkin-location-search"
              type="search"
              placeholder="Search by location, city or state…"
              value={locationSearch}
              onChange={(e) => setLocationSearch(e.target.value)}
              disabled={!isLoaded || isSubmitting}
            />

            <div className="walkin-locations-list">
              {filteredLocations.length > 0 ? (
                filteredLocations.map((location) => {
                  const checked = selectedLocationIds.includes(location.id);
                  return (
                    <label
                      key={location.id}
                      className={`walkin-location-option${checked ? " is-selected" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => updateSelectedLocations(location.id)}
                        disabled={!isLoaded || isSubmitting}
                      />
                      <span>
                        <strong>{location.name}</strong>
                        <small>
                          {location.city}, {location.state}
                          {!location.isActive ? " · Inactive (previously selected)" : ""}
                        </small>
                      </span>
                    </label>
                  );
                })
              ) : (
                <p className="field-hint" style={{ padding: "8px 4px" }}>
                  {availableLocations.length === 0
                    ? "No active locations have been added yet."
                    : "No matching locations found."}
                </p>
              )}
            </div>

            <span className="field-hint">
              {selectedLocationIds.length} location(s) selected. You can select multiple locations.
            </span>
          </div>
        </div>
      </section>

      {/* Action Footer */}
      <div className="walkin-actions-bar">
        <span className="field-hint">
          Changes auto-save after 1 second of inactivity.
        </span>

        <div className="walkin-actions-group">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleSaveDraft}
            disabled={!isLoaded || isSubmitting}
          >
            Save Draft
          </button>

          <button
            type="button"
            className="btn"
            onClick={handleSubmit}
            disabled={!isLoaded || isSubmitting}
            aria-busy={isSubmitting || undefined}
          >
            {isSubmitting ? "Submitting…" : "Submit Walk-in Form"}
          </button>
        </div>
      </div>
    </div>
  );
}
