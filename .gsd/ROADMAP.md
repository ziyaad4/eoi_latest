# Allotment Desk — Roadmap

## Phase 1 — Baseline and traceability
- [ ] Map BRD steps 10–17 to routes, actions, models, permissions and tests.
- [ ] Identify implementation gaps and risky mismatches.
- [ ] Capture baseline TypeScript, Prisma and test results without changing application code.

## Phase 2 — Inventory and Offer workflow
- [ ] Verify EOI/mobile lookup and Offer resolution.
- [ ] Verify staff-only inventory visibility, five statuses, filters and project access.
- [ ] Verify transactional unit selection, holds, expiry, approval and concurrency.
- [ ] Verify direct allotment Offer creation/reuse.

## Phase 3 — Cost sheet and consent
- [ ] Verify project charges, discounts, plans, promo codes and immutable revisions.
- [ ] Add versioned draft booking terms labelled DRAFT — NOT LEGALLY APPROVED.
- [ ] Verify exact accepted text/version, timestamp and evidence are retained.
- [ ] Verify customer booking-link lifecycle and access controls.

## Phase 4 — Booking payment and Finance
- [ ] Verify configurable booking bands and approvals.
- [ ] Verify gateway payment, cheque capture, Finance approval and manual realisation.
- [ ] Verify strict greater-than Closed Won threshold and reminders.
- [ ] Verify cheque bounce/failure and approved inventory release.
- [ ] Verify balance links remain on same Offer.

## Phase 5 — KYC, applicants and e-sign
- [ ] Verify protected primary OTP applicant and applicant ordering.
- [ ] Verify Indian/NRI booking details, protected fields and KYC documents.
- [ ] Verify e-sign completion and VC self-service journey.

## Phase 6 — Scheduling and communications
- [ ] Verify physical/VC scheduling, invitation cadence and notifications.
- [ ] Verify receipts, booking documents and balance-due communications.
- [ ] Verify audit coverage and notification failure handling.

## Phase 7 — End-to-end verification and handoff
- [ ] Run Prisma validation, migration review, TypeScript and all tests.
- [ ] Exercise critical UI/API flows and capture evidence.
- [ ] Run regressions for EOI, Sales, Finance, OTP and payment.
- [ ] Document external/legal dependencies and handoff.

## Execution constraints
Work sequentially in the existing worktree. Preserve all pre-existing user changes. Never reset, stash, switch branches, or broadly stage/commit unrelated files. Capture verification evidence before moving to the next task.
