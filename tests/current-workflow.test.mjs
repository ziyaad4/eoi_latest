import test from "node:test";
import assert from "node:assert/strict";
import { validateEnquiryInput } from "../src/lib/enquiry-rules.ts";
import { getEoiCreationFailure } from "../src/lib/eoi-rules.ts";

const validEnquiry = {
  fullName: "  Asha Rao  ",
  mobileNumber: "  +919876543210  ",
  email: " asha@example.com ",
  projectId: "project-1",
  source: "WALK_IN",
  notes: "  Interested in a 2 BHK  ",
};

test("enquiry input is trimmed and preserves supported fields", () => {
  assert.deepEqual(validateEnquiryInput(validEnquiry), {
    fullName: "Asha Rao",
    mobileNumber: "+919876543210",
    email: "asha@example.com",
    projectId: "project-1",
    source: "WALK_IN",
    notes: "Interested in a 2 BHK",
  });
});

test("malformed and incomplete enquiry bodies are rejected", () => {
  assert.equal(validateEnquiryInput(null), null);
  assert.equal(validateEnquiryInput([]), null);
  assert.equal(validateEnquiryInput({ ...validEnquiry, source: "INVALID" }), null);
  assert.equal(validateEnquiryInput({ ...validEnquiry, email: "not-an-email" }), null);
  assert.equal(validateEnquiryInput({ ...validEnquiry, mobileNumber: "x".repeat(21) }), null);
  assert.equal(validateEnquiryInput({ ...validEnquiry, notes: "x".repeat(5001) }), null);
});

const eligibleEoi = {
  role: "SALES_EXECUTIVE",
  staffId: "staff-1",
  assignedStaffId: "staff-1",
  projectStatus: "ACTIVE",
  enquiryStatus: "NEW",
  hasPositiveAmount: true,
};

test("assigned sales executive can create an EOI for an active, eligible enquiry", () => {
  assert.equal(getEoiCreationFailure(eligibleEoi), null);
});

test("sales manager can create an EOI for a team enquiry", () => {
  assert.equal(
    getEoiCreationFailure({ ...eligibleEoi, role: "SALES_MANAGER", assignedStaffId: "staff-2" }),
    null,
  );
});

test("admin can create an EOI for a team enquiry", () => {
  assert.equal(
    getEoiCreationFailure({ ...eligibleEoi, role: "ADMIN", assignedStaffId: "staff-2" }),
    null,
  );
});

test("finance role cannot create an EOI", () => {
  assert.equal(getEoiCreationFailure({ ...eligibleEoi, role: "FINANCE" }).status, 403);
});

test("unassigned enquiry cannot be accessed by an executive", () => {
  assert.equal(getEoiCreationFailure({ ...eligibleEoi, assignedStaffId: null }).status, 403);
});

test("inactive projects and closed enquiries cannot create an EOI", () => {
  assert.equal(getEoiCreationFailure({ ...eligibleEoi, projectStatus: "INACTIVE" }).status, 400);
  assert.equal(getEoiCreationFailure({ ...eligibleEoi, enquiryStatus: "CLOSED" }).status, 400);
});

test("zero or negative configured EOI amounts are rejected", () => {
  assert.match(getEoiCreationFailure({ ...eligibleEoi, hasPositiveAmount: false }).error, /amount/i);
});
