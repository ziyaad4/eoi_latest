export type NameReconciliationResult = {
  matched: boolean;
  matchedDocument: "PAN" | "AADHAAR" | null;
};


export function normalizeIdentityName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .trim();
}


export function reconcileIdentityNames(
  eoiName: string,
  panName: string | null | undefined,
  aadhaarName: string | null | undefined,
): NameReconciliationResult {
  const target = normalizeIdentityName(eoiName);
  if (!target) return { matched: false, matchedDocument: null };
  if (panName && normalizeIdentityName(panName) === target) return { matched: true, matchedDocument: "PAN" };
  if (aadhaarName && normalizeIdentityName(aadhaarName) === target) return { matched: true, matchedDocument: "AADHAAR" };
  return { matched: false, matchedDocument: null };
}
