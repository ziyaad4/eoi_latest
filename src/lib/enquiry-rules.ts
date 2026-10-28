export const enquirySources = [
  "WALK_IN",
  "VIDEO_CALL",
  "PHONE_CALL",
  "WEBSITE",
  "REFERRAL",
  "OTHER",
] as const;

export type EnquiryInput = {
  fullName: string;
  mobileNumber: string;
  email: string;
  projectId: string;
  source: (typeof enquirySources)[number];
  notes: string;
};

export function validateEnquiryInput(input: unknown): EnquiryInput | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return null;
  }

  const body = input as Record<string, unknown>;
  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const mobileNumber = typeof body.mobileNumber === "string" ? body.mobileNumber.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const projectId = typeof body.projectId === "string" ? body.projectId : "";
  const source = body.source;
  const notes = typeof body.notes === "string" ? body.notes.trim() : "";

  if (
    !fullName ||
    fullName.length > 191 ||
    !mobileNumber ||
    mobileNumber.length > 20 ||
    !projectId ||
    email.length > 191 ||
    notes.length > 5000 ||
    (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
    typeof source !== "string" ||
    !enquirySources.includes(source as (typeof enquirySources)[number])
  ) {
    return null;
  }

  return {
    fullName,
    mobileNumber,
    email,
    projectId,
    source: source as EnquiryInput["source"],
    notes,
  };
}
