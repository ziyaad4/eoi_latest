"use client";

import { useRef, useState } from "react";

type ImportResult = {
  message?: string;
  error?: string;
  totalRows?: number;
  imported?: number;
  skipped?: number;
  skippedRows?: {
    row: number;
    reason: string;
  }[];
};

export default function InventoryCsvActions() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  async function handleImport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!file) {
      setResult({ error: "Please select a CSV file." });
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/admin/inventory/import", {
        method: "POST",
        body: formData,
      });

      const data: ImportResult = await response.json();
      setResult(data);
    } catch {
      setResult({ error: "Something went wrong during import." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="admin-csv-bar">
      <div className="admin-csv-controls">
        <a
          href="/api/admin/inventory/export"
          className="btn btn-secondary btn-sm"
        >
          Export CSV
        </a>

        <form className="admin-csv-form" onSubmit={handleImport}>
          <input
            ref={inputRef}
            id="inventory-csv"
            type="file"
            accept=".csv,text/csv"
            className="visually-hidden"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setResult(null);
            }}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => inputRef.current?.click()}
          >
            {file ? file.name : "Choose flats CSV"}
          </button>

          <button
            type="submit"
            className="btn btn-sm"
            disabled={!file || loading}
            aria-busy={loading || undefined}
          >
            {loading ? "Importing…" : "Import CSV"}
          </button>
        </form>
      </div>

      {result?.error && (
        <p className="alert alert-danger" role="alert">
          {result.error}
        </p>
      )}

      {result?.message && (
        <div className="alert alert-success" role="status" style={{ display: "grid", gap: 6 }}>
          <strong>{result.message}</strong>
          <span>
            Total rows: {result.totalRows} · Imported: {result.imported} · Skipped: {result.skipped}
          </span>

          {result.skippedRows && result.skippedRows.length > 0 && (
            <details>
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>View skipped rows</summary>
              <ul style={{ marginTop: 6, paddingLeft: 18 }}>
                {result.skippedRows.map((item, index) => (
                  <li key={`${item.row}-${index}`}>
                    Row {item.row}: {item.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
