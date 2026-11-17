export function isApplicantKycComplete(input: {
  residenceType: string | null;
  verifiedTypes: readonly string[];
  photoUploaded: boolean;
}) {
  const verified = new Set(input.verifiedTypes);
  const has = (type: string) => verified.has(type);
  if (!input.photoUploaded) return false;
  if (input.residenceType === "NRI") {
    return (has("PAN") || has("PAN_ACKNOWLEDGEMENT")) &&
      (has("PASSPORT") || has("OCI")) &&
      has("NRI_STATUS_PROOF") &&
      has("INTERNATIONAL_ADDRESS_PROOF");
  }
  return has("PAN") && has("AADHAAR");
}
