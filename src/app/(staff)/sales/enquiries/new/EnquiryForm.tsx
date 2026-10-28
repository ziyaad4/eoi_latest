
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Project = {
  id: string;
  code: string;
  name: string;
};

export default function EnquiryForm({
  projects,
}: {
  projects: Project[];
}) {
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [email, setEmail] = useState("");
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [source, setSource] = useState("WALK_IN");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!fullName.trim() || !mobileNumber.trim() || !projectId) {
      setError("Enter the customer's name, mobile number and project.");
      return;
    }

    setSaving(true);

    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          mobileNumber,
          email,
          projectId,
          source,
          notes,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error ?? "Could not create the enquiry.");
      }

      router.push(`/sales/enquiries/${data.enquiry.id}`);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong.",
      );
    } finally {
      setSaving(false);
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
    <form
      onSubmit={handleSubmit}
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
          onChange={(e) => setMobileNumber(e.target.value)}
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
          onChange={(e) => setProjectId(e.target.value)}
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

      {error && (
        <p role="alert" style={{ color: "#b42318" }}>
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={saving || projects.length === 0}
        style={{
          padding: 13,
          border: 0,
          borderRadius: 8,
          background: "#8b2635",
          color: "white",
          fontWeight: 600,
          cursor: saving ? "wait" : "pointer",
        }}
      >
        {saving ? "Creating enquiry..." : "Create enquiry"}
      </button>
    </form>
  );
}
