import { createHmac, timingSafeEqual } from "node:crypto";
export const ALLOTMENT_SHEET_HEADERS = ["Project ID", "Schedule ID", "Participant ID", "Offer ID", "Customer ID", "EOI Number", "Customer Name", "Allotment Date", "Venue", "Time Slot", "Format", "Unit", "Integrity"] as const;
export function allotmentSheetSignature(values: readonly string[]) {
  const secret = process.env.ALLOTMENT_SHEET_SECRET;
  if (!secret || secret.length < 32) throw new Error("ALLOTMENT_SHEET_SECRET_MUST_BE_CONFIGURED");
  return createHmac("sha256", secret).update(JSON.stringify(values)).digest("hex");
}
export function verifyAllotmentSheetSignature(values: readonly string[], signature: string) {
  const expected = Buffer.from(allotmentSheetSignature(values), "hex");
  const received = Buffer.from(signature, "hex");
  return expected.length === received.length && timingSafeEqual(expected, received);
}
