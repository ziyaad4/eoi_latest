export type BookingAmountDecision = "AUTO_APPROVED" | "SM_ALLOWED_WITH_REMINDERS" | "NEEDS_APPROVAL";
export type AllotmentStage = "ENTRY" | "UNIT" | "COST_SHEET" | "PAYMENT" | "KYC_AND_SIGN" | "CLOSED_WON";

export type DiscountInput =
  | { kind: "FIXED"; amountPaise: bigint }
  | { kind: "PERCENT"; percentBasisPoints: number };

export type PromoInput = {
  amountPaise?: bigint | null;
  percentBasisPoints?: number | null;
  startsAt?: Date | null;
  expiresAt?: Date | null;
  maxRedemptions?: number | null;
  redemptionCount: number;
  isActive: boolean;
};

export type CostSheetCalculation = {
  baseAmountPaise: bigint;
  discountAmountPaise: bigint;
  promoDiscountPaise: bigint;
  totalAmountPaise: bigint;
  eoiPrepaymentPaise: bigint;
  bookingAmountPaise: bigint;
  dueNowPaise: bigint;
};

function assertNonNegative(name: string, amount: bigint) {
  if (amount < 0n) throw new RangeError(`${name} cannot be negative`);
}

function applyBasisPoints(amount: bigint, basisPoints: number) {
  if (!Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > 10_000) {
    throw new RangeError("Percentage must be between 0 and 10000 basis points");
  }
  return (amount * BigInt(basisPoints) + 9_999n) / 10_000n;
}

function clampDiscount(amount: bigint, base: bigint) {
  return amount > base ? base : amount;
}

export function isPromoValid(promo: PromoInput, now = new Date()) {
  if (!promo.isActive) return false;
  if (promo.startsAt && promo.startsAt.getTime() > now.getTime()) return false;
  if (promo.expiresAt && promo.expiresAt.getTime() <= now.getTime()) return false;
  if (promo.maxRedemptions !== null && promo.maxRedemptions !== undefined &&
      promo.redemptionCount >= promo.maxRedemptions) return false;
  return true;
}

export function calculateCostSheet(input: {
  baseAmountPaise: bigint;
  discounts?: DiscountInput[];
  promo?: PromoInput | null;
  eoiPrepaymentPaise?: bigint;
  bookingPercentBasisPoints?: number;
  now?: Date;
}): CostSheetCalculation {
  const base = input.baseAmountPaise;
  const prepayment = input.eoiPrepaymentPaise ?? 0n;
  const bookingBps = input.bookingPercentBasisPoints ?? 1_000;
  assertNonNegative("Base amount", base);
  assertNonNegative("EOI prepayment", prepayment);
  if (base <= 0n) throw new RangeError("Base amount must be greater than zero");

  let remaining = base;
  let discountTotal = 0n;
  for (const discount of input.discounts ?? []) {
    const amount = discount.kind === "FIXED"
      ? discount.amountPaise
      : applyBasisPoints(remaining, discount.percentBasisPoints);
    assertNonNegative("Discount", amount);
    const applied = clampDiscount(amount, remaining);
    remaining -= applied;
    discountTotal += applied;
  }

  let promoDiscount = 0n;
  if (input.promo && isPromoValid(input.promo, input.now)) {
    const promoAmount = input.promo.amountPaise ?? (
      input.promo.percentBasisPoints == null
        ? 0n
        : applyBasisPoints(remaining, input.promo.percentBasisPoints)
    );
    assertNonNegative("Promo discount", promoAmount);
    promoDiscount = clampDiscount(promoAmount, remaining);
    remaining -= promoDiscount;
  }

  const bookingAmount = applyBasisPoints(remaining, bookingBps);
  const dueNow = bookingAmount > prepayment ? bookingAmount - prepayment : 0n;

  return {
    baseAmountPaise: base,
    discountAmountPaise: discountTotal,
    promoDiscountPaise: promoDiscount,
    totalAmountPaise: remaining,
    eoiPrepaymentPaise: prepayment,
    bookingAmountPaise: bookingAmount,
    dueNowPaise: dueNow,
  };
}

export function classifyBookingAmount(
  amountPaise: bigint,
  bookingValuePaise: bigint,
  approvalThresholdBasisPoints = 500,
  autoProceedBasisPoints = 1_000,
): BookingAmountDecision {
  assertNonNegative("Booking amount", amountPaise);
  if (bookingValuePaise <= 0n) throw new RangeError("Booking value must be greater than zero");
  if (!Number.isInteger(approvalThresholdBasisPoints) || !Number.isInteger(autoProceedBasisPoints) ||
      approvalThresholdBasisPoints < 0 || autoProceedBasisPoints <= approvalThresholdBasisPoints ||
      autoProceedBasisPoints > 10_000) {
    throw new RangeError("Invalid project booking thresholds");
  }
  if (amountPaise > bookingValuePaise) throw new RangeError("Booking amount cannot exceed the booking value");
  if (amountPaise * 10_000n < bookingValuePaise * BigInt(approvalThresholdBasisPoints)) return "NEEDS_APPROVAL";
  if (amountPaise * 10_000n < bookingValuePaise * BigInt(autoProceedBasisPoints)) return "SM_ALLOWED_WITH_REMINDERS";
  return "AUTO_APPROVED";
}

/** BRD Step 14 says realised payment must be above the project threshold. */
export function isClosedWon(realisedPaise: bigint, bookingValuePaise: bigint, thresholdBasisPoints = 500) {
  assertNonNegative("Realised payment", realisedPaise);
  if (bookingValuePaise <= 0n) throw new RangeError("Booking value must be greater than zero");
  if (!Number.isInteger(thresholdBasisPoints) || thresholdBasisPoints < 0 || thresholdBasisPoints > 10_000) {
    throw new RangeError("Threshold must be between 0 and 10000 basis points");
  }
  return realisedPaise * 10_000n > bookingValuePaise * BigInt(thresholdBasisPoints);
}

export function isHoldExpired(expiresAt: Date | null, now = new Date()) {
  return expiresAt !== null && expiresAt.getTime() <= now.getTime();
}

const allowedTransitions: Record<AllotmentStage, AllotmentStage[]> = {
  ENTRY: ["UNIT"],
  UNIT: ["COST_SHEET", "ENTRY"],
  COST_SHEET: ["PAYMENT", "UNIT"],
  PAYMENT: ["KYC_AND_SIGN", "CLOSED_WON", "COST_SHEET"],
  KYC_AND_SIGN: ["CLOSED_WON", "PAYMENT"],
  CLOSED_WON: [],
};

export function canTransitionAllotment(from: AllotmentStage, to: AllotmentStage) {
  return allowedTransitions[from].includes(to);
}

export function assertAllotmentTransition(from: AllotmentStage, to: AllotmentStage) {
  if (!canTransitionAllotment(from, to)) {
    throw new Error(`Invalid allotment transition: ${from} -> ${to}`);
  }
}
