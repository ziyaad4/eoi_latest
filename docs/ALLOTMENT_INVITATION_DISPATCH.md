# Allotment invitation dispatcher

The protected endpoint is:

`POST /api/cron/allotment-invitations`

It must be invoked by a trusted scheduler every 5 minutes (or the agreed operational cadence), with:

`Authorization: Bearer <CRON_SECRET>`

The endpoint processes up to 50 due invitation rows per invocation. It only sends email through the existing SMTP configuration. A successful response reports processed, sent and failed counts; a queued row is not considered sent.

## Required environment

- `CRON_SECRET`: long random secret shared only with the scheduler.
- Existing SMTP settings: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`.
- `ALLOTMENT_SHEET_SECRET`: at least 32 random characters, used to sign immutable spreadsheet columns.
- `ALLOTMENT_SHEET_PROTECTION_PASSWORD`: long password used for the protected XLSX template.

Generate independent secrets; never commit real values. Configure them in the deployment environment and scheduler secret store. Do not place secrets in query strings, source control, logs, or screenshots.

## Hosting setup is intentionally not assumed

No hosting provider or production domain is configured in this repository, so no provider-specific cron manifest is added. Configure the provider's scheduled-job feature to call the endpoint every 5 minutes. For a self-hosted deployment, use a server-side scheduler (for example, system cron) to send the same authenticated POST request. Do not expose the secret in browser JavaScript.

## Operational checks

1. Verify unauthenticated requests return HTTP 401.
2. Verify an invalid bearer token returns HTTP 401.
3. Verify a valid token returns delivery counts.
4. Confirm SMTP delivery and SENT/FAILED status in the database.
5. Monitor failed rows and correct the underlying issue before retrying.
6. Confirm the deployed scheduler invokes the endpoint; local development does not run a scheduler automatically.

The dispatcher uses a conditional row claim to reduce duplicate sends when multiple invocations overlap. Email delivery is external to the database transaction; a process crash after SMTP accepts a message but before the SENT update can still cause a retry. Therefore this is at-least-once delivery, not a mathematically guaranteed exactly-once email system.
