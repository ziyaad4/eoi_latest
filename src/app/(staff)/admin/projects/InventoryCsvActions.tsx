
"use client";

import { useState } from "react";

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
    <div className="inventory-csv-actions">
      <a
        href="/api/admin/inventory/export"
        className="inventory-csv-export"
      >
        Export CSV
      </a>

      <form className="inventory-csv-form" onSubmit={handleImport}>
        <label htmlFor="inventory-csv">Import flats CSV</label>

        <input
          id="inventory-csv"
          type="file"
          accept=".csv,text/csv"
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            setResult(null);
          }}
          required
        />

        <button type="submit" disabled={!file || loading}>
          {loading ? "Importing..." : "Import CSV"}
        </button>
      </form>

      {result?.error && (
        <p role="alert">{result.error}</p>
      )}

      {result?.message && (
        <div role="status">
          <p>{result.message}</p>
          <p>Total rows: {result.totalRows}</p>
          <p>Imported: {result.imported}</p>
          <p>Skipped: {result.skipped}</p>

          {result.skippedRows && result.skippedRows.length > 0 && (
            <details>
              <summary>View skipped rows</summary>

              <ul>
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
