import test from "node:test";
import assert from "node:assert/strict";
import { encryptBookingPii } from "../src/lib/allotment/pii-encryption.ts";
import { allotmentSheetSignature, verifyAllotmentSheetSignature } from "../src/lib/allotment-schedule-sheet.ts";

test("passport and OCI values are AES-GCM encrypted with randomized IVs", () => {
  process.env.BOOKING_PII_ENCRYPTION_KEY = "a".repeat(64);
  const first = encryptBookingPii("P1234567");
  const second = encryptBookingPii("P1234567");
  assert.ok(first && second);
  assert.notEqual(first, second);
  assert.equal(first.includes("P1234567"), false);
  assert.equal(first.split(":").length, 4);
  assert.equal(encryptBookingPii("   "), null);
});

test("allotment sheet HMAC accepts original immutable columns and rejects edits", () => {
  process.env.ALLOTMENT_SHEET_SECRET = "schedule-sheet-secret-that-is-long-enough-123";
  const immutable = ["project", "schedule", "participant", "offer", "customer", "EOI-100", "Customer", "UNIT-01"];
  const signature = allotmentSheetSignature(immutable);
  assert.equal(verifyAllotmentSheetSignature(immutable, signature), true);
  assert.equal(verifyAllotmentSheetSignature([...immutable.slice(0, 7), "UNIT-02"], signature), false);
  assert.equal(verifyAllotmentSheetSignature(immutable, "00".repeat(32)), false);
});
