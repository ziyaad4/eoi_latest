import test from "node:test";
import assert from "node:assert/strict";
import { normalizeIdentityName, reconcileIdentityNames } from "../src/lib/kyc/name-reconciliation.ts";

test("normalizes spacing, punctuation and case", () => {
  assert.equal(normalizeIdentityName("  Ziyaad A. Sayyad "), "ZIYAADASAYYAD");
});

test("EOI name match against PAN passes", () => {
  assert.deepEqual(reconcileIdentityNames("Ziyaad Sayyad", "Ziyaad Sayyad", "Other Person"), { matched: true, matchedDocument: "PAN" });
});

test("EOI name match against Aadhaar passes if PAN name differs", () => {
  assert.deepEqual(reconcileIdentityNames("Ziyaad Sayyad", "Other Person", "Ziyaad Sayyad"), { matched: true, matchedDocument: "AADHAAR" });
});

test("neither document name match returns manual-review outcome", () => {
  assert.deepEqual(reconcileIdentityNames("Ziyaad Sayyad", "Other Person", "Another Person"), { matched: false, matchedDocument: null });
});

test("empty EOI name cannot match", () => {
  assert.deepEqual(reconcileIdentityNames("", "Other Person", "Another Person"), { matched: false, matchedDocument: null });
});
