# Current Implementation Test Report

Date: 2026-10-23

## Summary

The current codebase builds successfully, passes TypeScript, Prisma validation, Prisma Client generation, ESLint, and the focused unit suite (9/9). The application was reachable in the existing local Next.js development server. Authentication gates return 401 for unauthenticated API requests and redirect unauthenticated page requests to the sign-in page.

The database migration history is up to date for the configured local database `eoi_capture_fresh`. No customer, enquiry, EOI, or other test records were created: the database is not confirmed to be a dedicated disposable test database, and no test staff identity was available. As a result, authenticated database workflows remain blocked. The EOI detail route is absent, so a successful EOI creation would still send the user to a 404 page. Follow-up implementations provide an Admin Settings page for project EOI amounts and staff row actions for role changes and removal; these follow-ups have not been run through the earlier verification suite.

## Implemented features inspected

- Better Auth phone-number OTP interface on `/` and `/login`; local OTP delivery logs to the server console.
- Role-based staff session lookup, permission map, dashboard routing, and logout button.
- Admin staff, project/tower/unit management pages and server actions.
- Admin Settings page for viewing and updating each project's configured EOI amount.
- Admin staff management page with role update, deactivation, and reactivation actions.
- Admin inventory availability endpoint and page, including active, unexpired inventory holds.
- Enquiry form and detail page, customer upsert by mobile number, active-project check, generated enquiry number, and staff assignment.
- EOI creation endpoint, permission and enquiry ownership checks, active-project and positive `Project.eoiAmount` checks, EOI/customer/project/enquiry/staff relations, initial `DRAFT` status, enquiry status update, and transaction wrapper.
- Schema models for Project, Tower, InventoryUnit, StaffUser and Better Auth tables, Customer, Enquiry, EOI, EOILine, Payment, and InventoryHold.

## Test results

| Check | Status | Result |
|---|---|---|
| `npx tsc --noEmit` | PASS | No TypeScript errors after fixes. |
| `npm run lint` | PASS | ESLint completed with no warnings or errors. |
| `npm test` | PASS | 9 focused tests passed; 0 failed. Node emitted a module-type performance warning because the package is CommonJS while tests load TypeScript as ESM; it did not affect results. |
| `npx prisma validate` | PASS | `prisma/schema.prisma` is valid. |
| `npx prisma generate` | PASS | Prisma Client 7.10.1 generated to `src/generated/prisma`. |
| `npx prisma migrate status` | PASS | Six migrations found; configured DB reported schema up to date. This is a read-only status check, not a test-data run. |
| `npm run build` | PASS | Next.js production build, TypeScript build check, and route generation completed. |
| `npm run dev` | BLOCKED as a fresh start | Port 3000 already had a Next.js dev server (PID 14432); Next detected the existing server and exited rather than starting a second one. The existing app was reachable and rendered in the browser. |
| Browser `/` and `/login` | PASS | Both sign-in interfaces rendered. |
| Browser `/sales/enquiries/new` while unauthenticated | PASS | Redirected to `/` sign-in page. |
| Unauthenticated API probes | PASS | `POST /api/enquiries`, `POST /api/enquiries/invalid/eoi`, `GET /api/projects/invalid/inventory`, and `POST /api/projects/invalid/inventory/invalid/hold` all returned 401. No records were written. |
| Direct missing-route probes | FAIL / INCOMPLETE | `/sales-manager`, `/finance`, `/sales/eois`, `/sales/payments`, `/sales/inventory`, `/sales/kyc`, and `/admin/settings` returned 404 before the navigation cleanup. These destinations are not implemented. |
| Authenticated OTP, role dashboards, project/inventory data, enquiry DB workflow, EOI DB workflow | BLOCKED | No test staff identity was supplied and the configured DB was not confirmed disposable. No OTP, enquiry, EOI, or inventory write was attempted. |

### Focused test coverage added

`tests/current-workflow.test.mjs` uses Node's built-in test runner and imports the current TypeScript rules. It covers enquiry body normalization and validation, malformed bodies, supported roles, enquiry ownership/team access, inactive projects, closed enquiries, and zero/non-positive EOI amount rejection. These are unit tests; they do not replace database integration or concurrent-request tests.

## Authentication and permissions

- The root login UI and `/login` UI render. OTP delivery/verification, session retrieval after login, and logout could not be completed without a test staff phone number/account.
- Anonymous requests to all four probed protected APIs returned 401, including enquiry and EOI creation and inventory hold routes.
- The configured role map grants `eoi:create` to Sales Executive, Sales Manager, and Admin; Finance is denied. Sales Manager has team enquiry access. Focused unit tests cover these permission outcomes.
- Authenticated server-page access and role routing could not be verified against a real session.
- Sales Manager and Finance previously redirected to nonexistent `/sales-manager` and `/finance` routes. The dashboard now renders a clear “not implemented yet” notice for each role instead of redirecting to a 404.

## Enquiry workflow

- Code inspection confirms active projects are queried for the selector, the API validates the request, rejects inactive or missing projects, upserts Customer by unique mobile number, creates an Enquiry assigned to the current staff member, and returns its ID for redirect to the detail page.
- Invalid JSON is handled as 400. Invalid fields are handled as 400; unavailable active project IDs return 404; anonymous access returns 401. Repeated valid submissions create separate enquiries while reusing/updating the customer by mobile number, as currently coded.
- `ENQ-${randomUUID()}` is 40 characters (4-character prefix plus the UUID's 36 characters), within `Enquiry.enquiryNumber`'s `VARCHAR(50)`.
- No authenticated submit or database verification was performed. Customer reuse, saved relationships/notes/source, transaction rollback, duplicate submission persistence, inactive-project behavior, and enquiry detail rendering with actual records remain BLOCKED pending a dedicated test database and test staff account.

## EOI workflow

- Code inspection confirms the API requires an active staff session, checks `eoi:create`, checks own/team enquiry access, locks the Enquiry row inside the transaction, rejects missing/closed enquiries, inactive projects, and non-positive `Project.eoiAmount`, checks for an existing non-cancelled EOI, creates a `DRAFT` EOI with the enquiry's customer/project and current staff, copies the configured amount, then updates the enquiry to `EOI_CREATED` in the same transaction.
- `EOI-${randomUUID()}` is 40 characters, fitting `EOI.eoiNumber`'s `VARCHAR(40)`. TypeScript and Prisma Client generation confirm the generated model recognizes `Project.eoiAmount`.
- **Concurrency correction:** the previous “find existing EOI then create” check could race because `EOI.enquiryId` has no unique constraint. The API now serializes requests by locking the parent Enquiry row with `SELECT ... FOR UPDATE` before the duplicate check. This is compatible with the existing MySQL schema. Concurrent DB requests were not run, so the locking behavior still needs an integration stress test. The schema remains unchanged.
- `Project.eoiAmount` exists in the schema and migration. The follow-up `/admin/settings` page now allows Admin staff to edit it for active and inactive projects. Until a positive amount is saved, the EOI API rejects the project because the field defaults to zero.
- No authenticated EOI record was created or inspected. Transaction rollback, copied amount, relation correctness, repeated request behavior, and database concurrency remain BLOCKED.
- There is no `/sales/eois/[eoiId]` page. `CreateEoiButton` routes to that absent page after a successful API response (and on duplicate response), so the EOI detail workflow is incomplete and would end in a 404. It is not marked passed.

## Dashboard, navigation, and inventory

- The production build reports routes for `/`, `/login`, `/dashboard`, `/admin`, `/admin/staff`, `/admin/projects`, `/admin/inventory`, `/sales`, `/sales/enquiries/new`, `/sales/enquiries/[enquiryId]`, and the implemented API routes.
- Sales dashboard cards formerly linked to missing EOI, payment, inventory, and KYC pages. The Enquiries card now links to `/sales/enquiries/new`; unfinished cards are labeled “Not available yet” and are not links. The admin Settings card is also non-clickable and marked unavailable.
- The inventory page and API are implemented for Admin (`inventory:manage`). The data query selects unit code, tower, floor, type, area, base status, and active unexpired holds, then computes availability. Search and refresh controls are present.
- Anonymous inventory API access returns 401. Inventory project/unit data, role denial for a logged-in non-admin, hold-derived availability, and visual rendering with real inventory remain BLOCKED because no authenticated test data was used.

## Schema and migrations

- Prisma validation passes. Prisma Client generates successfully and the code compiles against it.
- `prisma migrate status` reports all six migrations applied/up to date for the configured database `eoi_capture_fresh` at localhost. This does not independently prove the live database has no schema drift beyond the migration history.
- The enquiry-number migration changes the DB column to `VARCHAR(50)`. The EOI amount migration adds `Project.eoiAmount DECIMAL(12,2) NOT NULL DEFAULT 0`, matching the current schema.
- No schema changes or destructive database commands were run.

## Bugs found and fixes applied

1. Login component was named `loginPage`, violating React hook naming and failing ESLint. Renamed it `LoginPage`.
2. Enquiry detail used a raw anchor for internal navigation. Replaced it with Next.js `Link`.
3. Inventory page triggered a synchronous state update through an effect callback and failed ESLint. Deferred initial loading to a cancellable timer.
4. Enquiry JSON `null` or non-object payloads could throw before field validation. Added a tested input normalization/validation helper.
5. EOI duplicate checks could allow concurrent duplicate EOI creation. Added an Enquiry row lock inside the existing transaction; no schema change.
6. Sales workflow links and the admin Settings link targeted absent pages. Removed dead links while retaining an Enquiry link and labeling unavailable features.
7. Sales Manager and Finance dashboard redirects targeted absent routes. Replaced them with role-specific “not implemented yet” dashboard messages.
8. Root login used `window.location.assign()` for internal navigation; changed to Next.js router navigation.

## Files changed

- `src/app/api/enquiries/route.ts`
- `src/app/api/enquiries/[enquiryId]/eoi/route.ts`
- `src/lib/enquiry-rules.ts` (new)
- `src/lib/eoi-rules.ts` (new)
- `tests/current-workflow.test.mjs` (new)
- `package.json` (added `test` script)
- `tsconfig.json` (enabled TypeScript extension imports for Node's built-in test runner)
- `docs/CURRENT_IMPLEMENTATION_TEST_REPORT.md` (this report)
- `src/app/login/page.tsx`
- `src/app/page.tsx`
- `src/app/dashboard/page.tsx`
- `src/app/(staff)/sales/page.tsx`
- `src/app/(staff)/sales/enquiries/[enquiryId]/page.tsx`
- `src/app/(staff)/admin/page.tsx`
- `src/app/admin/inventory/InventoryClient.tsx`
- `src/app/(staff)/admin/settings/page.tsx` (new)
- `src/app/(staff)/admin/settings/actions.ts` (new)
- `src/app/(staff)/admin/staff/page.tsx` (staff table actions)
- `src/app/(staff)/admin/staff/actions.ts` (role and active-access server actions)
- `src/app/globals.css` (settings and staff action layout styles)

## Not implemented or not yet testable

Payment gateway/webhook processing, complete customer OTP authentication, external KYC, customer EOI portal, EOI detail page, payment realization, allotment scheduling/invitations, booking/e-signature/cost sheets, and complete inventory-hold UI/lifecycle remain out of scope or absent. Role-specific Sales Manager and Finance dashboards remain absent. Hold duration is still hard-coded (15-minute default, 60-minute maximum), and approval thresholds are not implemented or editable.

## Remaining issues

- Provide an isolated disposable test database and test staff users for authenticated end-to-end and DB integration testing.
- Implement or remove the EOI detail redirect from `CreateEoiButton`; currently the target page does not exist.
- Run an actual two-request concurrent EOI integration test against MySQL to verify the row-lock duplicate guard under the configured server.
- Build the absent role dashboards and future modules only when those features enter scope.

## Follow-up implementation record — 2026-10-23

- Added `/admin/settings`, restricted to authenticated staff with the `settings:manage` permission.
- Added per-project EOI amount forms, including server-side project ID and decimal validation (maximum 10 whole digits and 2 decimal places), generic save-error handling, and success feedback.
- Added a server action that independently rechecks authentication and authorization, updates the existing `Project.eoiAmount` column, and revalidates the settings and project pages. No schema or migration changes were needed.
- Reconnected the Admin dashboard Settings card to `/admin/settings` and added responsive styles for the project settings forms.
- The page explains that hold defaults remain hard-coded and approval thresholds are not implemented. No values for those settings are saved.
- Verification commands were not rerun after this follow-up. The previous PASS results above describe the earlier implementation snapshot; they do not verify this new page or save action.

## Follow-up implementation record — staff actions, 2026-10-23

- Added a staff Actions column immediately beside Active, with a role selector and Change role button plus a Remove button for active users.
- Removal is implemented as deactivation (`isActive = false`) and invalidates the user's existing sessions; historical enquiry/EOI records and the staff row remain intact. Inactive users get a Restore button.
- Every staff mutation rechecks `staff:manage` authorization on the server. The current admin cannot remove their own account, and row locks protect the last active Admin from removal or demotion.
- Added success and error messages, including protection feedback for self-removal and last-admin changes.
- Verification commands were not run after this staff UI change.
- Build follow-up: escaped the MySQL identifier backticks inside Prisma tagged SQL templates in both admin-row locking queries. `npm run build` then passed, including TypeScript and route generation; `/admin/staff` and `/admin/settings` are present in the route list.

## Code simplification record — 2026-10-23

- Consolidated the staff role option labels into one shared list used by both the add-staff form and each staff row's role selector.
- Consolidated staff error text into the existing error-message map and a single alert rendering branch. Displayed messages and form behavior are unchanged.
- Verification: `npm run lint`, `npm test` (9 passed), and `npm run build` all passed. Node emitted the existing `MODULE_TYPELESS_PACKAGE_JSON` warning during tests.

## Follow-up implementation record — sales payments, 2026-10-23

- Added `/sales/payments` with EOI payment status, customer/project details, and cheque or demand draft recording fields.
- Added server-side authorization and validation. Sales staff can record a full EOI amount against an eligible EOI they created (or a team EOI where permitted). Finance can view the ledger; newly recorded instruments remain `PENDING` until finance confirms receipt.
- Added nullable instrument type, number, bank, and date fields to `Payment`, with migration `20261023120000_add_offline_payment_instrument`. No payment is marked paid or realized by this form.
- Connected the Sales dashboard Payments card to the new page and updated its status note.
- Verification: `prisma format`, `prisma generate`, and `prisma validate` passed; `npm run lint` passed; `npm test` passed all 9 existing tests; `npm run build` passed and includes `/sales/payments`. Tests still emit the existing Node module-type warning.
- Runtime follow-up: the configured local MySQL database initially had the instrument migration pending. Applied `20261023120000_add_offline_payment_instrument` with `prisma migrate deploy`; migration status was confirmed by successful application. The reported Prisma validation error came from a dev bundle that had loaded the older generated client; restart `npm run dev` to reload the current generated client.

## UI follow-up — responsive pages, 2026-10-23

- Replaced the wide Sales Payments table with responsive EOI cards, placing offline instrument fields beside the corresponding EOI on wide screens and below it on narrow screens.
- Removed fixed table widths and horizontal overflow wrappers. Admin project, staff, and inventory tables now wrap on wide screens and use labeled stacked rows on narrow screens.
- Removed remaining fixed minimum widths from staff actions and inventory edit forms; added global horizontal overflow clipping as a final guard against accidental viewport overflow.
- Verification: `npm run lint` and `npm run build` passed. No browser/device screenshot check was run.

## Follow-up implementation record — Indian staff mobile prefix, 2026-10-23

- The staff creation form now displays a fixed `+91` prefix and asks the admin for only the 10-digit Indian mobile number.
- The server action normalizes local numbers (and pasted `+91`/`91` numbers) to the stored `+91XXXXXXXXXX` format, validates the Indian mobile prefix, and preserves duplicate checks.
- Verification: `npm run lint` and `npm run build` passed.

## Follow-up implementation record — Finance workspace, 2026-10-23

- Replaced the Finance placeholder at `/dashboard` with a redirect to `/finance` and added a finance dashboard with pending-payment and realized-payment summaries.
- Added `/finance/payments` for reviewing submitted cheque and demand draft details. The page is restricted to staff with `payment:realise` permission.
- Added an authenticated server action that atomically changes a pending instrument payment to `PAID`, sets `paidAt`, and updates its EOI to `PAYMENT_REALIZED`; repeated submissions are rejected once the payment is no longer pending.
- No refund page was added because there is no refund-request model or workflow to review.
- Verification: `npm run lint` and `npm run build` passed; the build includes `/finance` and `/finance/payments`.

## Follow-up implementation record — Sales Manager workspace, 2026-10-23

- Replaced the Sales Manager dashboard placeholder with a redirect to `/sales/manager`.
- Added a Sales Manager dashboard with team enquiry, EOI, and pending-payment totals plus links to existing permitted workflows.
- Added `/sales/manager/enquiries` for team enquiry ownership and detail links, and `/sales/manager/eois` for the team EOI and payment status pipeline.
- These pages require the `SALES_MANAGER` role and the corresponding team-read permission. No assignment or approval workflow was introduced.
- Verification: `npm run lint` and `npm run build` passed; build includes `/sales/manager`, `/sales/manager/enquiries`, and `/sales/manager/eois`.

## Follow-up implementation record — Sales Manager team visibility, 2026-10-23

- Added `/sales/manager/team` to list active Sales Executives with assigned enquiry and created EOI counts, linked from the Manager workspace.
- Team-member cards open their assigned enquiry list through `/sales/manager/enquiries?staffId=...`; invalid or inactive member IDs return to the roster.
- The schema has no manager-to-staff membership relation, so the existing team-wide access model treats all active Sales Executives as the manager's team.
- Verification: `npm run lint` and `npm run build` passed; the build includes `/sales/manager/team`.

## Follow-up implementation record — Approval requests, 2026-10-23

- Added `ApprovalRequest` with request type, summary, description, optional amount and EOI/enquiry references, pending/approved/rejected status, decision note, timestamps, and requester/decider relations. Added migration `20261023140000_add_approval_requests` and applied it to the configured local database with `prisma migrate deploy`.
- Added `approval:request` for Sales Executives and Sales Managers, and `approval:decide` for Sales Managers. Admin retains both through the existing all-permissions mapping.
- Added `/sales/approvals` for requests and requester-visible decisions, plus `/sales/manager/approvals` for the manager queue. Request records are restricted to records the requester can access; decisions are atomic, one-time, and self-approval is blocked. Rejections require a note.
- Added Approval links to the Sales Executive and Sales Manager workspaces; managers can also submit requests to another manager.
- Any Sales Manager can review requests because there is no manager-to-staff assignment relation. This feature records decisions but does not automatically execute discounts, refunds, cancellations, or inventory changes; those domain actions are not implemented.
- Verification: Prisma format, generate, and validate passed; `npm run lint` and `npm run build` passed. Build includes `/sales/approvals` and `/sales/manager/approvals`.
