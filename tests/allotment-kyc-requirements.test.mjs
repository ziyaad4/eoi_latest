import test from "node:test";
import assert from "node:assert/strict";
import { isApplicantKycComplete } from "../src/lib/allotment/kyc-requirements.ts";

test("Indian and outstation applicants require PAN and Aadhaar", () => {
  assert.equal(isApplicantKycComplete({ residenceType: "LOCAL", verifiedTypes: ["PAN", "AADHAAR"] }), true);
  assert.equal(isApplicantKycComplete({ residenceType: "OUTSTATION", verifiedTypes: ["PAN", "AADHAAR"] }), true);
  assert.equal(isApplicantKycComplete({ residenceType: "LOCAL", verifiedTypes: ["PAN"] }), false);
  assert.equal(isApplicantKycComplete({ residenceType: "OUTSTATION", verifiedTypes: ["PAN", "PASSPORT"] }), false);
});

test("NRI applicants require PAN evidence, passport or OCI, NRI status and international address proof", () => {
  const required = ["PAN_ACKNOWLEDGEMENT", "OCI", "NRI_STATUS_PROOF", "INTERNATIONAL_ADDRESS_PROOF"];
  assert.equal(isApplicantKycComplete({ residenceType: "NRI", verifiedTypes: required }), true);
  assert.equal(isApplicantKycComplete({ residenceType: "NRI", verifiedTypes: ["PAN", "PASSPORT", "NRI_STATUS_PROOF"] }), false);
  assert.equal(isApplicantKycComplete({ residenceType: "NRI", verifiedTypes: ["PAN", "OCI", "INTERNATIONAL_ADDRESS_PROOF"] }), false);
});
