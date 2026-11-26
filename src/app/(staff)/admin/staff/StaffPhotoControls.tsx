"use client";

import { useRef, useState } from "react";

export function StaffPhotoDropzone({
  id,
  name,
  helpId,
}: {
  id: string;
  name: string;
  helpId: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>("");

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setPreviewUrl(null);
      setFileName("");
      return;
    }
    setFileName(file.name);
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
  }

  function handleClear() {
    if (inputRef.current) {
      inputRef.current.value = "";
    }
    setPreviewUrl(null);
    setFileName("");
  }

  return (
    <div className="staff-photo-picker">
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        aria-describedby={helpId}
        onChange={handleChange}
        className="visually-hidden"
      />
      <div className="staff-photo-picker-box">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="Selected staff preview"
            className="staff-photo-picker-thumb"
          />
        ) : (
          <span className="staff-photo-picker-placeholder" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
          </span>
        )}
        <div className="staff-photo-picker-meta">
          <span className="staff-photo-picker-name">
            {fileName || "No photo selected"}
          </span>
          <span id={helpId} className="field-hint">
            JPG, PNG, or WEBP up to 10 MB
          </span>
        </div>
        <div className="staff-photo-picker-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => inputRef.current?.click()}
          >
            {fileName ? "Change" : "Choose photo"}
          </button>
          {fileName && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleClear}
            >
              Clear
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function StaffRowPhotoButton({
  staffId,
  staffName,
  hasPhoto,
}: {
  staffId: string;
  staffName: string;
  hasPhoto: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [submitting, setSubmitting] = useState(false);

  function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    if (event.target.files?.[0]) {
      setSubmitting(true);
      formRef.current?.requestSubmit();
    }
  }

  return (
    <>
      <input type="hidden" name="staffId" value={staffId} />
      <input
        ref={inputRef}
        id={`photo-${staffId}`}
        name="photo"
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        aria-label={`Photo for ${staffName}`}
        onChange={handleFileSelected}
        className="visually-hidden"
      />
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={submitting}
        aria-busy={submitting || undefined}
        onClick={(event) => {
          const form = event.currentTarget.closest("form");
          if (form) formRef.current = form;
          inputRef.current?.click();
        }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <circle cx="12" cy="13" r="4" />
        </svg>
        {submitting ? "Uploading…" : hasPhoto ? "Change photo" : "Upload photo"}
      </button>
    </>
  );
}
