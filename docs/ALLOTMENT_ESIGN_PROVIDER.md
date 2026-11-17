# Allotment e-sign provider contract

The allotment module deliberately uses a provider adapter because the business has not selected a specific e-sign vendor. It does not claim that the internal consent checkbox is a statutory e-signature.

## Required environment

- `ESIGN_API_URL`: HTTPS endpoint that creates a multi-signer signing session.
- `ESIGN_API_KEY`: Bearer credential for the provider API.
- `ESIGN_WEBHOOK_SECRET`: shared secret for HMAC-SHA256 webhook verification.
- `ESIGN_PROVIDER_NAME`: provider label stored with each signature record.
- `APP_BASE_URL`: public HTTPS application URL.

## Create signing session

The application sends a POST request to `ESIGN_API_URL` with an Authorization Bearer header and JSON body:

```json
{
  "reference": "application-generated-uuid",
  "offerNumber": "offer-reference",
  "project": "project-name",
  "signers": [
    {
      "id": "booking-applicant-id",
      "name": "Applicant legal name",
      "email": "applicant@example.com",
      "mobile": "+91XXXXXXXXXX",
      "signatureName": "Applicant legal name"
    }
  ],
  "document": {
    "costSheetRevision": 1,
    "totalAmountPaise": "10000000",
    "lines": [{ "label": "Unit price", "amountPaise": "10000000" }],
    "termsVersion": "BOOKING-TC-2026-01",
    "termsContent": "Approved booking terms supplied by Legal"
  },
  "returnUrl": "https://app.example/c/token/sign?return=1",
  "webhookUrl": "https://app.example/api/allotment/esign/webhook"
}
```

Expected response:

```json
{
  "reference": "same-application-generated-uuid",
  "provider": "provider-name",
  "signingUrl": "https://provider.example/sign/session"
}
```

The signing URL must use HTTPS. The application stores the provider reference and URL against each applicant's E_SIGN consent record.

## Webhook

The provider must POST the raw JSON body to the configured webhook URL and include:

- Header `x-esign-signature`: lowercase hexadecimal HMAC-SHA256 of the exact raw request body using `ESIGN_WEBHOOK_SECRET`.
- `reference`: the same reference returned by the create-session request.
- `status`: `SIGNED`, `COMPLETED`, `FAILED`, `REJECTED` or `EXPIRED`.
- `signedAt`: optional ISO 8601 timestamp.
- `documentHash`: optional provider-generated signed-document hash.

Example:

```json
{
  "reference": "application-generated-uuid",
  "status": "SIGNED",
  "signedAt": "2026-11-14T12:00:00.000Z",
  "documentHash": "sha256-of-provider-signed-document"
}
```

The application verifies the webhook signature and updates all applicant signature records for the session. The booking link is marked consumed only after every applicant signature has been confirmed.

## Production requirements

Before enabling this adapter in production:

1. Select a legally approved e-sign provider and have it implement or map this contract.
2. Confirm the provider's signer identity verification, document retention, audit trail, certificate and Indian legal compliance.
3. Configure HTTPS URLs and rotate all credentials outside source control.
4. Confirm the provider returns a final signed-document hash and exposes a way to retrieve the signed document for secure archival.

Until these requirements are completed, the customer journey will show e-sign as unavailable rather than falsely marking applicants as signed.
