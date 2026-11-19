# Allotment Desk — Execution State

## Current phase
Phase 6 — Customer KYC and allotment scheduling hardening. Phase 2–5 foundations are implemented; end-to-end and production integration verification remain.

## Baseline and latest verification
- Baseline before allotment changes: `npm test` 26 passed; `npx tsc --noEmit` passed; `npx prisma validate` passed.
- Latest after consent snapshot and offline-payment transaction changes: `npx tsc --noEmit` passed; prior `npm test` run 26 passed.
- Prisma Client regenerated after schema update.
- Migration `20261114190000_add_consent_content_snapshot` was applied successfully to the local `eoi_capture_fresh` MySQL database.
- 2026-11-14 verification after invitation dispatch, schedule workbook and NRI applicant/KYC work: `npx prisma validate` passed; `npx prisma migrate deploy` reports no pending migrations (33 total); Prisma Client 7.10.1 regenerated; TypeScript passed before the final primary-switch edits; `npm test` passed 33/33 after adding encryption/HMAC tests. Re-run TypeScript after the latest applicant-contact changes. These unit tests do not replace DB-level concurrency, real SMTP delivery, or browser workbook round-trip tests.

## Implemented during this work
- Admin-only, project/unit-scoped management hold create/release actions with mandatory reason, transactional unit status update, optimistic version increment and audit log.
- Inventory status handling now preserves the five BRD states; manual management holds have no expiry and are not auto-released by temporary hold expiry.
- Admin inventory UI exposes management hold/release controls and status filters.
- ConsentRecord now stores `policyContent`; new cost-sheet, booking-terms and e-sign consent records preserve the exact presented/accepted content. Existing historical records remain null and are not retroactively reconstructed.
- Temporary booking terms are prominently labelled `DRAFT — NOT LEGALLY APPROVED`.
- Offline payment outstanding-balance calculation, acknowledgement insert and audit record are now inside one Serializable Prisma transaction to reduce concurrent overbooking risk. This is not yet backed by a live concurrent integration test.

## Phase 2 review findings
- EOI/mobile/Offer lookup is staff-only, rate-limited, project-access checked and returns a generic retry message for missing/inaccessible records.
- Allotment dashboard checks project access server-side and calls timed-hold expiry before loading inventory.
- Unit selection uses a Serializable transaction and optimistic unit version/status update; concurrency still needs a real DB-level test.
- Extended hold requests are linked to approval requests; Sales Manager hold duration is project-configured.
- Direct allotment creates/reuses a direct Offer in a Serializable transaction and requires verified customer mobile, OTP tagging, active project, eligible enquiry and direct-allotment phase.
- Extended-hold request creation and approval decisions use conditional updates inside Serializable transactions. Approval decisions now verify the linked hold/unit or pending cost sheet/offer transition actually changed before committing the request decision and audit row.
- Separated approval queues: `/approvals` handles only allotment hold/booking-threshold/unit-release requests with the transactional allotment action; the legacy Sales Manager queue handles generic discount/EOI-cancellation/refund/other requests only. Management holds remain Admin manual-release controls and are not shown as approval requests.

## Customer journey and scheduling audit findings
- Booking applicant UI supports up to four applicants, add/remove/reorder and explicit Primary designation switching. The OTP-verified EOI contact remains separately locked and non-removable even when another co-applicant is promoted to Primary; server-side validation enforces exactly one Primary and one verified EOI contact. DOB/address, cost-sheet and terms consent remain in the flow. Full browser interaction/persistence check still required.
- BookingApplicant now contains the BRD Indian/NRI booking-form fields (profession/designation/company/industry, alternative contacts, correspondence addresses, marital/anniversary/children, nationality/ethnicity/POA and encrypted passport/OCI numbers). Migration `20261114210000_booking_applicant_indian_nri_fields` has been applied to local MySQL and Prisma Client regenerated.
- Customer KYC is residence-aware: LOCAL/OUTSTATION requires verified PAN + Aadhaar; NRI requires PAN or PAN acknowledgement, passport or OCI, NRI-status proof and international-address proof. Manual-review actions support these document types after clean scanning. The upload selector now shows residence-appropriate document choices; requirement logic has dedicated unit tests.
- Added a Sales Manager/Admin schedule-management page at `/allotment/schedule` with project-scoped Closed Won customer selection, future date/time, venue and physical/video-call format. Server action checks `allotment:manage` plus project management access, validates every selected offer belongs to the project and is CLOSED_WON, then creates schedule/participants and audit log transactionally.
- Schedule creation queues 7-day, 3-day and 24-hour invitation rows (past milestones are marked READY). TypeScript and all 26 existing tests pass after this addition.
- Added project-configurable invitation cadence using the existing ProjectSettings.reminderCadenceHours JSON field; Admin can set three descending milestones (hours before allotment), with 168/72/24-hour defaults and server-side bounds/uniqueness validation. Changes are audited.
- Added invitation email template using the existing SMTP configuration and a CRON_SECRET-protected dispatcher endpoint. It claims rows with a SENDING state, sends due invitations, records SENT/FAILED outcomes, and recovers stale worker claims after 15 minutes. SMS/WhatsApp are not sent because no approved existing channel provider has been established.
- Migration `20261114200000_allotment_invitation_dispatch` was applied to local MySQL; Prisma Client regenerated. `npx tsc --noEmit` passes and `npm test` reports 26/26 passing.
- Added fixed-format Excel export/import routes and controls on the allotment schedule page. The workbook signs immutable identifiers/customer/unit fields with HMAC, hides those columns, protects the sheet, and unlocks only date, venue, time and format. Import validates signatures, project scope, full participant sets, duplicate rows and consistent schedule values; it updates reminders without resetting already-sent or currently-sending invitations.
- Latest verification after Excel routes: `npx tsc --noEmit` passes; `npm test` 26/26 passes. The Excel round-trip itself still needs a real workbook/browser integration test.
- Generated local-only secrets in ignored `.env.local` for `ALLOTMENT_SHEET_SECRET`, `ALLOTMENT_SHEET_PROTECTION_PASSWORD`, `CRON_SECRET` and `BOOKING_PII_ENCRYPTION_KEY`; values were not printed. Restart the dev server once so Next.js loads them. Production must use independently generated secret values and a persistent encryption key (do not reuse local keys).
- Remaining scheduling deployment requirements: configure a trusted scheduled POST to `/api/cron/allotment-invitations`. No SMS/WhatsApp channel has been added; existing SMTP email only. Do not treat queued rows as invitations sent.

## Payment/Finance review findings
- Offline payment entry validates project manager access, cost sheet, instrument details and outstanding amount; records as ACKNOWLEDGED rather than realised.
- Finance realisation is role-checked; payment status and audit row commit together with a conditional status update. A separate reconciliation action retries offer finalisation if a payment is already realised but the offer workflow did not advance.
- Bounced instruments commit status, audit and (when Closed Won) a deduplicated unit-release approval request in one Serializable transaction.
- Closed Won uses realised payment plus eligible EOI prepayment and the strict greater-than project threshold; gateway success/cheque acknowledgement alone is not treated as realised. Rupee-to-paise conversion is shared and integer-only.
- Balance links require Closed Won, all applicant e-signs and outstanding balance; receipt email failures do not roll back payment realisation. Provider/email integration and payment-band reminder tests remain.

## Safety constraints
- Preserve existing worktree changes and unrelated modules.
- No reset/stash/clean/switch branch or broad staging/commit.
- No unrelated OTP/provider refactor or Salesforce integration.
- MySQL remains source of truth; money stored/calculated in integer paise.
- Do not log OTPs, PAN/Aadhaar, secrets or private documents.
- Do not invent Legal-approved terms, hold expiry, reminder policy or e-sign legal status.

## Remaining roadmap
1. Phase 2 foundations and approval atomicity are implemented; remaining: DB-level concurrency/hold-expiry tests and final permission-path audit.
2. Phase 3 cost-sheet revisions, project charges, discounts/promos/payment plans, booking links and consent snapshots are implemented; remaining: end-to-end promo/plan and consent UI regression.
3. Phase 4 booking thresholds, Finance realisation/reconciliation, cheque bounce/release, balance links and receipts are implemented; remaining: gateway/SMTP integration and payment-band reminder regression.
4. Phase 5 applicant management, protected EOI contact, Indian/NRI fields, KYC and e-sign flow are implemented; remaining: production e-sign provider configuration, real provider callbacks and any BRD-required VC self-service.
5. Phase 6 physical/VC scheduling, signed Excel import/export and invitation dispatch are implemented; remaining: configure recurring scheduler, verify SMTP delivery, test workbook round-trip and handle customer notification when an already-sent schedule is changed.
6. Phase 7: finish Prisma/migration review, rerun build/tests, DB-level concurrency tests, critical browser UI/API evidence and EOI/Sales/Finance/OTP/payment regression.

## Completion gate
Do not declare complete until all BRD Steps 10–17 are mapped to permission-checked routes/actions, required automated tests pass (including DB-level concurrency and hold expiry), critical UI/API flows are exercised, and outstanding external/legal dependencies are explicitly documented.
