# EOI journey follow-up — 2026-10-28

## Changes made

### 1. Payment-link generation is idempotent

- Reuses an existing `LINK_CREATED` or `PENDING` payment link instead of silently issuing a new token every time the action is clicked.
- Locks the parent EOI row (`SELECT ... FOR UPDATE`) inside the transaction so concurrent link-generation requests serialize before checking/updating the payment record.
- If a previous attempt is no longer usable and a new link is issued, clears the old Razorpay order/payment IDs and `paidAt` so an old gateway order cannot be reused accidentally with a new link token.

### 2. Online payment updates the EOI lifecycle

- After Razorpay's signature and captured-payment details are verified, the payment record and EOI state are updated in one database transaction.
- EOI moves to `PAYMENT_RECEIVED` after the online gateway confirms capture.
- Finance's existing `PAYMENT_REALIZED` action remains separate; a gateway capture is not treated as finance realization.
- Existing duplicate verification behavior remains idempotent for the same captured Razorpay payment ID.

## Verification

- `npm test`: passed, 9/9 tests.
- `npm run lint`: not run because the dependency installation did not finish and the `eslint` executable was unavailable.
- `npm run build`: not run for the same reason; the `next` executable was unavailable.
- No live MySQL/MariaDB or Razorpay integration test was run from this archive.

## Still needed to complete the full business journey

- Customer-facing EOI review/submission, T&C versioning and recorded consent before payment.
- Production SMS provider and rate limiting for customer OTP; the current code only prints OTP in local development.
- A signed/verified Razorpay webhook for reconciliation when the customer closes the browser before returning from checkout.
- Receipt generation/notification, KYC capture and verification states, and the Admin EOI master/dashboard fields described in the business requirements.
- End-to-end tests with a confirmed disposable database and Razorpay test credentials.
