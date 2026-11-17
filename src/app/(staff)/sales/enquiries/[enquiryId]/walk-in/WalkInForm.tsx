
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type WalkInFormProps = {
  enquiryId: string;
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

export default function WalkInForm({
  enquiryId,
  customer,
  project,
  isGre
  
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

  // Load saved form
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
            professionWithCompany:
              saved.professionWithCompany ?? "",
            dateOfBirth: saved.dateOfBirth
              ? new Date(saved.dateOfBirth).toISOString().slice(0, 10)
              : "",
            age: saved.age != null ? String(saved.age) : "",
            address: saved.address ?? "",
            pinCode: saved.pinCode ?? "",
            city: saved.city ?? "",
            state: saved.state ?? "",
            nriAlternativeMobile:
              saved.nriAlternativeMobile ?? "",
            investmentAmount:
              saved.investmentAmount != null
                ? String(saved.investmentAmount)
                : "",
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

    loadForm();

    return () => {
      cancelled = true;
    };
  }, [enquiryId]);

  // Look up the PIN code after the user enters all six digits.
  useEffect(() => {
    if (!isLoaded || isNRI) return;

    const pinCode = form.pinCode.trim();

    if (!pinCode) {
      setPinCodeStatus("");
      return;
    }

    // Keep previously saved or manually corrected City and State values.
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
        const response = await fetch(
          `/api/postal-pincode/${pinCode}`,
          { signal: controller.signal }
        );
        const result = await response.json();

        if (!response.ok) {
          setPinCodeStatus(
            result.message || "Unable to find this PIN code."
          );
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
        setPinCodeStatus("City and State filled automatically. You can edit them if needed.");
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

  // Update form fields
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


  // Save draft manually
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

  // Auto-save after one second of inactivity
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
}, [
  form,
  selectedLocationIds,
  enquiryId,
  isLoaded,
  hasChanges,
  isSubmitting,
]);
  // Submit form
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
      setNotification(
        `Please complete: ${missingFields.join(", ")}`
      );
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

      // Redirect to enquiry detail page
      setTimeout(() => {
  router.push(
    isGre
      ? "/gre/tagging"
      : `/sales/enquiries/${enquiryId}`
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

  const inputClass =
    "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

  const labelClass =
    "mb-1.5 block text-sm font-medium text-gray-700";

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
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-gray-900">
            Walk-in Customer Form
          </h1>

          <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-medium text-blue-700">
            {saveStatus}
          </span>
        </div>

        <p className="mt-1 text-sm text-gray-500">
          Enquiry ID: {enquiryId}
        </p>
      </div>

      {/* Notification */}
      {notification && (
        <div
          className={`flex items-center justify-between rounded-lg border p-4 text-sm ${
            notificationType === "success"
              ? "border-green-200 bg-green-50 text-green-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
          role="alert"
        >
          <span>{notification}</span>

          <button
            type="button"
            onClick={() => setNotification("")}
            className="ml-3 font-semibold"
            aria-label="Close notification"
          >
            ✕
          </button>
        </div>
      )}

      {!isLoaded && (
        <div className="rounded-lg border border-gray-200 bg-white p-5 text-sm text-gray-600">
          {saveStatus === "Load failed"
            ? "Unable to load saved information. Please refresh the page."
            : "Loading Walk-in Form..."}
        </div>
      )}

      {/* Customer Information */}
      <section className="rounded-xl border border-gray-200 bg-white p-6">
        <h2 className="mb-5 text-lg font-semibold text-gray-900">
          Customer Information
        </h2>

        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <label className={labelClass}>Project Name</label>
            <input
              value={project.name}
              readOnly
              className={`${inputClass} bg-gray-50`}
            />
          </div>

          <div>
            <label className={labelClass}>Customer Name</label>
            <input
              value={customer.fullName}
              readOnly
              className={`${inputClass} bg-gray-50`}
            />
          </div>

          <div>
            <label className={labelClass}>Mobile Number</label>
            <input
              value={customer.mobileNumber}
              readOnly
              className={`${inputClass} bg-gray-50`}
            />
          </div>

          <div>
            <label className={labelClass}>Email ID</label>
            <input
              value={customer.email ?? ""}
              readOnly
              className={`${inputClass} bg-gray-50`}
            />
          </div>

          <div>
            <label className={labelClass}>Residential Status</label>
            <input
              value={customer.residenceType}
              readOnly
              className={`${inputClass} bg-gray-50`}
            />
          </div>
        </div>
      </section>

      {/* Local / Outstation Fields */}
      {!isNRI && (
        <section className="rounded-xl border border-gray-200 bg-white p-6">
          <h2 className="mb-5 text-lg font-semibold text-gray-900">
            Personal Information
          </h2>

          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label className={labelClass}>
                Profession with Company Name
              </label>
              <input
                className={inputClass}
                value={form.professionWithCompany}
                onChange={(e) =>
                  updateField("professionWithCompany", e.target.value)
                }
                disabled={!isLoaded || isSubmitting}
              />
            </div>

            <div>
  <label className={labelClass}>Date of Birth *</label>
  <input required
    type="date"
    className={inputClass}
    value={form.dateOfBirth}
    onChange={(e) => {
      const dob = e.target.value;

      updateField("dateOfBirth", dob);
      updateField("age", calculateAge(dob));
    }}
    disabled={!isLoaded || isSubmitting}
  />
</div>

<div>
  <label className={labelClass}>Age</label>
  <input
    type="number"
    min="1"
    max="120"
    className={inputClass}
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

            <div>
              <label className={labelClass}>Pin Code *</label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                className={inputClass}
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
                <p className="mt-1.5 text-xs text-gray-500" role="status">
                  {pinCodeStatus}
                </p>
              )}
            </div>

            <div>
              <label className={labelClass}>City / District</label>
              <input
                className={inputClass}
                value={form.city}
                onChange={(e) => updateField("city", e.target.value)}
                disabled={!isLoaded || isSubmitting}
              />
            </div>

            <div>
              <label className={labelClass}>State</label>
              <input
                className={inputClass}
                value={form.state}
                onChange={(e) => updateField("state", e.target.value)}
                disabled={!isLoaded || isSubmitting}
              />
            </div>

            <div className="md:col-span-2">
              <label className={labelClass}>Address</label>
              <textarea
                rows={3}
                className={inputClass}
                value={form.address}
                onChange={(e) => updateField("address", e.target.value)}
                disabled={!isLoaded || isSubmitting}
              />
            </div>
          </div>
        </section>
      )}

      {/* NRI Fields */}
      {isNRI && (
        <section className="rounded-xl border border-gray-200 bg-white p-6">
          <h2 className="mb-5 text-lg font-semibold text-gray-900">
            NRI Information
          </h2>

          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label className={labelClass}>
                Indian Mobile Number
              </label>
              <input
                value={customer.mobileNumber}
                readOnly
                className={`${inputClass} bg-gray-50`}
              />
            </div>

            <div>
              <label className={labelClass}>
                NRI Alternative Mobile Number *
              </label>
              <input
                type="tel"
                className={inputClass}
                value={form.nriAlternativeMobile}
                onChange={(e) =>
                  updateField("nriAlternativeMobile", e.target.value)
                }
                disabled={!isLoaded || isSubmitting}
              />
            </div>

            <div>
              <label className={labelClass}>International Market</label>
              <input
                readOnly
                value=""
                placeholder="Will be detected from country code"
                className={`${inputClass} bg-gray-50`}
              />
            </div>

            <div>
  <label className={labelClass}>Date of Birth *</label>
  <input
    type="date"
    className={inputClass}
    value={form.dateOfBirth}
    onChange={(e) => {
      const dob = e.target.value;

      updateField("dateOfBirth", dob);
      updateField("age", calculateAge(dob));
    }}
    disabled={!isLoaded || isSubmitting}
  />
</div>

<div>
  <label className={labelClass}>Age</label>
  <input
    type="number"
    min="1"
    max="120"
    className={inputClass}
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

      {/* Investment Preferences */}
      <section className="rounded-xl border border-gray-200 bg-white p-6">
        <h2 className="mb-5 text-lg font-semibold text-gray-900">
          Investment Preferences
        </h2>

        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <label className={labelClass}>Investment Amount</label>
            <input
              type="number"
              min="0"
              className={inputClass}
              value={form.investmentAmount}
              onChange={(e) =>
                updateField("investmentAmount", e.target.value)
              }
              disabled={!isLoaded || isSubmitting}
            />
          </div>

          <div>
            <label className={labelClass}>Possession Timeline</label>
            <select
              className={inputClass}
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

          <div>
            <label className={labelClass}>Type of Real Estate *</label>
            <select
              className={inputClass}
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

          <div>
            <label className={labelClass}>Typology *</label>
            <select
              className={inputClass}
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

          <div className="md:col-span-2">
            <label className={labelClass}>Purpose of Buying</label>
            <textarea
              rows={3}
              className={inputClass}
              value={form.purposeOfBuying}
              onChange={(e) =>
                updateField("purposeOfBuying", e.target.value)
              }
              disabled={!isLoaded || isSubmitting}
            />
          </div>

          <div className="md:col-span-2">
            <label className={labelClass}>
              Other Locations Interested In
            </label>
            <input
              type="search"
              className={inputClass}
              placeholder="Search by location, city or state..."
              value={locationSearch}
              onChange={(e) => setLocationSearch(e.target.value)}
              disabled={!isLoaded || isSubmitting}
            />

            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto rounded-lg border border-gray-200 p-3">
              {filteredLocations.length > 0 ? (
                filteredLocations.map((location) => (
                  <label
                    key={location.id}
                    className="flex cursor-pointer items-start gap-3 rounded-md p-2 hover:bg-gray-50"
                  >
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      checked={selectedLocationIds.includes(location.id)}
                      onChange={() => updateSelectedLocations(location.id)}
                      disabled={!isLoaded || isSubmitting}
                    />
                    <span className="text-sm text-gray-700">
                      <span className="font-medium">{location.name}</span>
                      <span className="block text-xs text-gray-500">
                        {location.city}, {location.state}
                        {!location.isActive ? " · Inactive (previously selected)" : ""}
                      </span>
                    </span>
                  </label>
                ))
              ) : (
                <p className="p-2 text-sm text-gray-500">
                  {availableLocations.length === 0
                    ? "No active locations have been added yet."
                    : "No matching locations found."}
                </p>
              )}
            </div>

            <p className="mt-2 text-xs text-gray-500">
              {selectedLocationIds.length} location(s) selected. You can select multiple locations.
            </p>
          </div>
        </div>
      </section>

      {/* Action Buttons */}
      <div className="flex flex-wrap justify-end gap-3">
        <button
          type="button"
          onClick={handleSaveDraft}
          disabled={!isLoaded || isSubmitting}
          className="rounded-lg border border-gray-300 px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Save Draft
        </button>

        <button
          type="button"
          onClick={handleSubmit}
          disabled={!isLoaded || isSubmitting}
          className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting ? "Submitting..." : "Submit Walk-in Form"}
        </button>
      </div>
    </div>
  );
}
