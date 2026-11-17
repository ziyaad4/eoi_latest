import test from "node:test";
import assert from "node:assert/strict";
import { validateEnquiryInput } from "../src/lib/enquiry-rules.ts";
import { getEoiCreationFailure } from "../src/lib/eoi-rules.ts";
import { validateEoiOptionalFields } from "../src/lib/eoi-form-validation.ts";
import {
  getEnquiryWorkflowState,
  getPaymentWorkflowState,
} from "../src/lib/sales-dashboard-rules.ts";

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

test("EOI optional fields trim email and normalize whitespace in mobile numbers", () => {
  assert.deepEqual(
    validateEoiOptionalFields("  customer@example.com  ", " +91 98765 43210 ", "  2 BHK  "),
    {
      alternateEmail: "customer@example.com",
      alternateMobile: "+919876543210",
      preferredUnitType: "2 BHK",
    },
  );
});

test("EOI optional contact fields may be left blank", () => {
  assert.deepEqual(validateEoiOptionalFields("", "", ""), {
    alternateEmail: "",
    alternateMobile: "",
    preferredUnitType: "",
  });
});

test("EOI rejects malformed email addresses", () => {
  for (const email of ["not-an-email", "user@domain", "user@@domain.com", "user name@example.com"]) {
    assert.equal(validateEoiOptionalFields(email, "", ""), null, email);
  }
});

test("EOI accepts valid optional mobile formats and rejects invalid lengths or characters", () => {
  assert.equal(validateEoiOptionalFields("", "9876543210", "").alternateMobile, "9876543210");
  assert.equal(validateEoiOptionalFields("", "+919876543210", "").alternateMobile, "+919876543210");
  for (const mobile of ["123456789", "1234567890123456", "98AB543210", "+91987654321x"]) {
    assert.equal(validateEoiOptionalFields("", mobile, ""), null, mobile);
  }
});

test("EOI rejects overlong email and preferred unit type values", () => {
  assert.equal(validateEoiOptionalFields("a".repeat(192) + "@x.com", "", ""), null);
  assert.equal(validateEoiOptionalFields("", "", "x".repeat(101)), null);
});

const eligibleDashboardEnquiry = {
  walkInStatus: "COMPLETED",
  mobileVerified: true,
  lastOtpTaggedAt: new Date("2026-11-01T10:00:00.000Z"),
  customerSourceType: "DIRECT",
  projectStatus: "ACTIVE",
  hasPositiveEoiAmount: true,
};

test("sales dashboard identifies each enquiry prerequisite in workflow order", () => {
  assert.equal(
    getEnquiryWorkflowState({ ...eligibleDashboardEnquiry, mobileVerified: false }),
    "OTP_TAGGING_PENDING",
  );
  assert.equal(
    getEnquiryWorkflowState({ ...eligibleDashboardEnquiry, lastOtpTaggedAt: null }),
    "OTP_TAGGING_PENDING",
  );
  assert.equal(
    getEnquiryWorkflowState({ ...eligibleDashboardEnquiry, customerSourceType: null }),
    "SOURCE_DETAILS_PENDING",
  );
  assert.equal(
    getEnquiryWorkflowState({ ...eligibleDashboardEnquiry, walkInStatus: "DRAFT" }),
    "WALK_IN_PENDING",
  );
  assert.equal(
    getEnquiryWorkflowState({ ...eligibleDashboardEnquiry, projectStatus: "INACTIVE" }),
    "PROJECT_NOT_READY",
  );
  assert.equal(
    getEnquiryWorkflowState({ ...eligibleDashboardEnquiry, hasPositiveEoiAmount: false }),
    "PROJECT_NOT_READY",
  );
  assert.equal(getEnquiryWorkflowState(eligibleDashboardEnquiry), "EOI_READY");
});

test("sales dashboard recognises finance-realized offline payments before instrument checks", () => {
  assert.equal(
    getPaymentWorkflowState({
      instrumentType: "CHEQUE",
      paymentLink: null,
      paymentStatus: "PAID",
    }),
    "PAYMENT_REALIZED",
  );
  assert.equal(
    getPaymentWorkflowState({
      instrumentType: "DEMAND_DRAFT",
      paymentLink: null,
      paymentStatus: "PAID",
    }),
    "PAYMENT_REALIZED",
  );
});

test("sales dashboard distinguishes finance wait, online payment, and payment setup", () => {
  assert.equal(
    getPaymentWorkflowState({
      instrumentType: "CHEQUE",
      paymentLink: null,
      paymentStatus: "PENDING",
    }),
    "AWAITING_FINANCE",
  );
  assert.equal(
    getPaymentWorkflowState({
      instrumentType: null,
      paymentLink: "https://example.test/pay",
      paymentStatus: "LINK_CREATED",
    }),
    "ONLINE_PAYMENT_PENDING",
  );
  assert.equal(
    getPaymentWorkflowState({
      instrumentType: null,
      paymentLink: null,
      paymentStatus: null,
    }),
    "PAYMENT_SETUP_PENDING",
  );
  assert.equal(
    getPaymentWorkflowState({
      instrumentType: null,
      paymentLink: "https://example.test/old",
      paymentStatus: "FAILED",
    }),
    "PAYMENT_SETUP_PENDING",
  );
});
