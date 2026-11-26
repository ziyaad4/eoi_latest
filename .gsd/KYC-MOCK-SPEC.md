# KYC Mock Mode — Requirements and Plan

Status: FINALIZED

## Objective
Implement a development-only mock verification path for the existing EOI customer KYC (PAN and Aadhaar) flow, allowing controlled tests of document names, PAN DOB validation, name reconciliation and manual-review outcomes without calling Sandbox or Live APIs.


## Requirements
- Mock mode is opt-in via `KYC_MOCK_MODE=true` and available only when `NODE_ENV=development`; mock API routes return 404 otherwise.
- Mock verification must never call Sandbox or Live endpoints, and must not expose provider credentials.
- The mock UI is visibly labeled SIMULATION / MOCK and accepts fictional PAN verified name, PAN DOB, and Aadhaar verified name. It must not require or send a real PAN number or Aadhaar number/OTP.
- PAN mock is VERIFIED only when simulated DOB equals the EOI Walk-in DOB; otherwise PAN verification fails with DOB mismatch.
- Aadhaar mock independently stores the simulated verified name and marks Aadhaar verified.
- After both verifications are successful, compare the EOI name snapshot against PAN and Aadhaar names using normalized exact comparison. If either document name matches, reconciliation is MATCHED and KYC completes, EOI advances to ALLOTMENT_PENDING. If neither matches, KycCase becomes REVIEW_REQUIRED and EOI remains KYC_PENDING.
- Store the EOI name at verification, each verified document name and PAN verified DOB, reconciliation result and timestamp for audit.
- Record attempts with provider MOCK and audit events. Do not log sensitive identity data.
- Add unit tests for name normalization/reconciliation and mock guards; run Prisma validation/generation, TypeScript and full tests.
- Do not change existing real-provider integrations or unrelated worktree modifications.

## Plan
1. Inspect KYC routes, models, existing manual-review permissions and test conventions.
2. Add additive KYC audit fields and a migration; generate Prisma client.
3. Add isolated development-only mock route and shared reconciliation helper.
4. Add mock controls to customer KYC page, gated by server-side dev configuration.
5. Extend Site Head/RSH/Admin manual-review page with mismatch cases and audited resolution action, permission-checked.
6. Add focused tests, run validation and inspect diffs; do not commit unrelated changes.
