# Sandbox KYC setup

## DigiLocker Web SDK branding

The Sandbox Web SDK requires a publicly accessible HTTPS logo URL in its `brand.logo_url` option.

1. Deploy `public/estateos-logo.svg` with the application.
2. Add the following variable to the local `.env` and the production environment:
   `SANDBOX_DIGILOCKER_LOGO_URL=https://YOUR_PUBLIC_DOMAIN/estateos-logo.svg`
3. Restart the Next.js server after changing environment variables.

The server validates that the value is an absolute HTTPS URL before creating a DigiLocker session. The URL and Sandbox API key are returned to the browser only for the documented SDK initialization; the API secret and access token remain server-side.

## Sandbox environment

- Set `SANDBOX_ENV=test` for Sandbox test credentials.
- Set `SANDBOX_ENV=production` only when production credentials and production access are enabled.
- Keep `SANDBOX_API_KEY` and `SANDBOX_API_SECRET` in server-only environment variables. Never prefix them with `NEXT_PUBLIC_`.

## Customer flow

1. Finance marks payment as realized; the EOI enters `KYC_PENDING`.
2. Customer opens the KYC link and completes PAN verification.
3. Customer starts a DigiLocker session. The browser loads the official Sandbox Web SDK, configures the API key, brand logo and theme, then opens the session.
4. On the documented SDK completion event, the browser calls the server completion route.
5. The server checks the session status and retrieves the Aadhaar document. It accepts only a returned file whose issuer metadata identifies UIDAI and whose file URL is HTTPS.
6. When PAN and Aadhaar are both verified, the KYC case completes and the EOI moves to `ALLOTMENT_PENDING`.

## Important verification limitation

The current Aadhaar check confirms that Sandbox returned a UIDAI-issued Aadhaar document. It does not parse the Aadhaar XML or compare the name/date of birth in that document with the EOI customer record. If the business requires identity-field matching, that needs a separately specified and privacy-reviewed implementation.

## Manual Sandbox test checklist

- Start KYC for an EOI in `KYC_PENDING`.
- Verify the SDK opens with Arvind SmartSpaces branding.
- Complete DigiLocker consent and confirm the browser receives the SDK completion event.
- Confirm the server reads session status and retrieves the Aadhaar document.
- Confirm both verifications move the EOI to `ALLOTMENT_PENDING`.
- Repeat with SDK closed/cancelled, expired session, no Aadhaar consent and provider errors.
- Confirm the API secret and access token never appear in browser network responses or client bundles.
