import { salesforceApiPath, salesforceApiRequest, SalesforceApiError } from "../api-client";

export const paiseToRupees = (paise: bigint | null | undefined) => (paise == null ? null : Number(paise) / 100);
export const decimalToNumber = (val: { toString(): string } | string | number | null | undefined) => {
  if (val == null) return null;
  const n = Number(val.toString());
  return Number.isFinite(n) ? n : null;
};
export const isoDate = (date: Date | null | undefined) => (date ? date.toISOString().slice(0, 10) : null);

export async function upsertSalesforceRecord(sobject: string, externalIdField: string, externalIdValue: string, payload: Record<string, unknown>): Promise<void> {
  const trimmedId = externalIdValue?.trim();
  if (!trimmedId) {
    throw new Error(`Missing external ID (${externalIdField}) for ${sobject} upsert.`);
  }
  const path = salesforceApiPath(`/sobjects/${sobject}/${externalIdField}/${encodeURIComponent(trimmedId)}`);
  const bodyPayload = { ...payload };
  delete bodyPayload[externalIdField];

  const response = await salesforceApiRequest(path, { method: "PATCH", body: JSON.stringify(bodyPayload) });
  if (!response.ok) {
    let detail = "";
    try {
      const parsed = (await response.json()) as Array<{ errorCode?: string; message?: string; fields?: string[] }>;
      if (Array.isArray(parsed) && parsed[0]) {
        detail = ` [${parsed[0].errorCode ?? ""}] ${parsed[0].message ?? ""}${parsed[0].fields?.length ? ` (fields: ${parsed[0].fields.join(",")})` : ""}`;
      }
    } catch {}
    throw new SalesforceApiError(`Salesforce ${sobject} upsert failed (HTTP ${response.status})${detail}`, response.status);
  }
}
