# Allotment Desk Module — Requirements Specification

Status: FINALIZED

## Objective
Complete the existing Flat Allotment module in the current EOI Capture application. Preserve the existing Next.js, TypeScript, Prisma, MySQL, Better Auth, UI design system, routes, workflows, records, and integrations. Extend existing implementation; do not replace the application or perform unrelated refactors.

## Scope: Sales BRD Steps 10–17
1. Staff lookup by EOI number or mobile resolves the existing Offer; invalid lookup permits safe retry.
2. Staff-only allotment dashboard shows customer, Offer and live project inventory, with available-only filter. Five states: AVAILABLE (green), SOLD (red), DISCUSSION_HOLD (yellow), MANAGEMENT_HOLD (orange), SALES_MANAGER_HOLD (blue). Customer routes never expose the inventory tracker.
3. Unit selection attaches to existing Offer. Standard discussion holds expire by project settings. Longer Sales Manager holds require configured approval and Admin-controlled duration. Enforce concurrency and project access server-side.
4. Cost sheet supports project charges, discounts, payment plans and promo codes; immutable revisions; customer-specific link; unit, cost sheet, terms and explicit consent.
5. Booking payment defaults to configured project percentage (BRD default 10%). Deduct EOI prepayment. Below minimum requires approval; mid-band may proceed with reminders; upper band proceeds. Separate payment acknowledgement from realised funds. Finance controls manual realisation/verification.
6. Customer booking journey supports OTP, add/remove/reorder applicants, protected primary OTP contact, KYC, Indian/NRI booking details and e-sign. Protected contact, email, unit details and KYC evidence remain locked as required. VC customers complete self-service KYC.
7. CLOSED_WON only when realised payment is strictly greater than project-specific threshold. Exactly 5% does NOT qualify for a 5% threshold. Gateway success or cheque receipt alone is not realisation. Cheque booking remains tentative pending clearance; support bounce/failure and approved inventory release.
8. Send appropriate receipts/documents based on realisation. Balance payment links remain attached to the same Offer.
9. Direct allotment from eligible enquiry creates/reuses Offer server-side and enters the same workflow.
10. Verify physical/VC allotment scheduling and customer invitations.

## Approved decisions
- Closed Won uses strict greater-than (>), never >=.
- Booking-stage terms are temporary dummy wording until Legal supplies final text. Prominently label DRAFT — NOT LEGALLY APPROVED; version it and preserve exact accepted text and consent evidence. Never represent it as approved or legal advice.
- Keep existing integrations and providers. No vendor switch without approval.
- Current MySQL database is operational source of truth. No Salesforce integration in this scope.

## Roles and access
Use existing roles/permissions wherever possible. Enforce project assignment and manager-only controls server-side. Admin manages settings/holds; Finance records and realises payments; Sales Manager operates allotment/cost sheet; Site Head/RSH approval routes follow configured policy. UI hiding alone is not authorization.

## Non-functional requirements
Preserve existing records and unrelated working tree changes. Additive reviewed Prisma migrations only; never reset database. Store money in integer paise and validate transitions server-side. Audit sensitive state changes, realisation, consent, approvals and holds. Never expose inventory state to customers. Keep secrets, OTPs, PAN/Aadhaar and private documents out of logs/client responses. Retain current design system and accessibility.

## Deferred by BRD
- Legal final wording.
- Reminder cadence and lapse policy: keep configurable and retain current defaults pending business confirmation.
- E-sign legal/provider decision: retain current integration and document limitations.
- External SFDC inventory sync is out of scope unless separately approved.

## Acceptance criteria
Every BRD step 10–17 has a mapped working permission-checked route/action. Tests cover concurrency, thresholds, payment realisation, cheque bounce, hold expiry and link expiry. Consent preserves exact accepted draft/version and timestamp. Prisma validation/migration review, TypeScript and all tests pass. UI flows are manually exercised with screenshots; APIs with HTTP evidence. Existing EOI, Sales, Finance, OTP and payment workflows pass regression checks.
