
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function CreateEoiButton({
  enquiryId,
}: {
  enquiryId: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function createEoi() {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/enquiries/${encodeURIComponent(enquiryId)}/eoi`,
        { method: "POST" }
      );

      const data = await response.json();

      if (response.status === 409 && data.eoiId) {
        router.push(`/sales/eois/${data.eoiId}`);
        return;
      }

      if (!response.ok) {
        setError(data.error || "Unable to create the EOI.");
        return;
      }

      router.push(`/sales/eois/${data.eoi.id}`);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-6">
      <button
        type="button"
        onClick={createEoi}
        disabled={loading}
        className="rounded-lg bg-blue-700 px-5 py-2.5 font-medium text-white hover:bg-blue-800 disabled:opacity-60"
      >
        {loading ? "Creating EOI..." : "Create EOI"}
      </button>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
