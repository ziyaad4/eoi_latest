import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateCostSheet,
  classifyBookingAmount,
  isClosedWon,
  isHoldExpired,
  isPromoValid,
  canTransitionAllotment,
  assertAllotmentTransition,
} from "../src/lib/allotment/rules.ts";

const fixedNow = new Date("2026-11-14T10:00:00.000Z");

test("cost sheet applies fixed and percentage discounts sequentially", () => {
  const result = calculateCostSheet({
    baseAmountPaise: 10_000_000n,
    discounts: [
      { kind: "FIXED", amountPaise: 500_000n },
      { kind: "PERCENT", percentBasisPoints: 1_000 },
    ],
    now: fixedNow,
  });
  assert.equal(result.discountAmountPaise, 1_450_000n);
  assert.equal(result.totalAmountPaise, 8_550_000n);
  assert.equal(result.bookingAmountPaise, 855_000n);
});

test("cost sheet discounts cannot exceed base amount", () => {
  const result = calculateCostSheet({
    baseAmountPaise: 1_000n,
    discounts: [{ kind: "FIXED", amountPaise: 2_000n }],
  });
  assert.equal(result.discountAmountPaise, 1_000n);
  assert.equal(result.totalAmountPaise, 0n);
  assert.equal(result.dueNowPaise, 0n);
});

test("promo codes are ignored when expired, inactive, not started, or fully redeemed", () => {
  const base = { isActive: true, redemptionCount: 0, amountPaise: 100_000n };
  assert.equal(isPromoValid({ ...base, expiresAt: fixedNow }, fixedNow), false);
  assert.equal(isPromoValid({ ...base, isActive: false }, fixedNow), false);
  assert.equal(isPromoValid({ ...base, startsAt: new Date(fixedNow.getTime() + 1) }, fixedNow), false);
  assert.equal(isPromoValid({ ...base, maxRedemptions: 2, redemptionCount: 2 }, fixedNow), false);
  const result = calculateCostSheet({
    baseAmountPaise: 1_000_000n,
    promo: { ...base, expiresAt: new Date("2026-11-13T10:00:00.000Z") },
    now: fixedNow,
  });
  assert.equal(result.promoDiscountPaise, 0n);
  assert.equal(result.totalAmountPaise, 1_000_000n);
});

test("EOI prepayment is deducted from due now and never makes due negative", () => {
  const less = calculateCostSheet({
    baseAmountPaise: 10_000_000n,
    eoiPrepaymentPaise: 500_000n,
  });
  assert.equal(less.bookingAmountPaise, 1_000_000n);
  assert.equal(less.dueNowPaise, 500_000n);
  const more = calculateCostSheet({
    baseAmountPaise: 10_000_000n,
    eoiPrepaymentPaise: 1_500_000n,
  });
  assert.equal(more.dueNowPaise, 0n);
});

test("booking amount threshold: below 5% requires approval, exactly 5% is allowed, exactly 10% proceeds", () => {
  const value = 10_000_000n;
  assert.equal(classifyBookingAmount(499_999n, value), "NEEDS_APPROVAL");
  assert.equal(classifyBookingAmount(500_000n, value), "SM_ALLOWED_WITH_REMINDERS");
  assert.equal(classifyBookingAmount(999_999n, value), "SM_ALLOWED_WITH_REMINDERS");
  assert.equal(classifyBookingAmount(1_000_000n, value), "AUTO_APPROVED");
});

test("Closed Won requires realised payment strictly above the BRD threshold", () => {
  const value = 10_000_000n;
  assert.equal(isClosedWon(499_999n, value, 500), false);
  assert.equal(isClosedWon(500_000n, value, 500), false);
  assert.equal(isClosedWon(500_001n, value, 500), true);
});

test("hold expiry uses server time and expires at the exact deadline", () => {
  assert.equal(isHoldExpired(null, fixedNow), false);
  assert.equal(isHoldExpired(new Date(fixedNow.getTime() + 1), fixedNow), false);
  assert.equal(isHoldExpired(fixedNow, fixedNow), true);
});

test("allotment state machine allows only explicit transitions", () => {
  assert.equal(canTransitionAllotment("ENTRY", "UNIT"), true);
  assert.equal(canTransitionAllotment("UNIT", "COST_SHEET"), true);
  assert.equal(canTransitionAllotment("COST_SHEET", "PAYMENT"), true);
  assert.equal(canTransitionAllotment("PAYMENT", "KYC_AND_SIGN"), true);
  assert.equal(canTransitionAllotment("KYC_AND_SIGN", "CLOSED_WON"), true);
  assert.equal(canTransitionAllotment("ENTRY", "CLOSED_WON"), false);
  assert.equal(canTransitionAllotment("CLOSED_WON", "PAYMENT"), false);
  assert.throws(() => assertAllotmentTransition("ENTRY", "CLOSED_WON"), /Invalid allotment transition/);
});

test("project booking thresholds override the default 5% and 10% bands", () => {
  const value = 10_000_000n;
  assert.equal(classifyBookingAmount(399_999n, value, 400, 900), "NEEDS_APPROVAL");
  assert.equal(classifyBookingAmount(400_000n, value, 400, 900), "SM_ALLOWED_WITH_REMINDERS");
  assert.equal(classifyBookingAmount(899_999n, value, 400, 900), "SM_ALLOWED_WITH_REMINDERS");
  assert.equal(classifyBookingAmount(900_000n, value, 400, 900), "AUTO_APPROVED");
  assert.throws(() => classifyBookingAmount(value + 1n, value), /cannot exceed/);
});
