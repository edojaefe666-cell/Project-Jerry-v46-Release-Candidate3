# Global Sales customer-country evidence ingestion

Jerry exposes a signed server-to-server ingestion contract at:

`POST /api/gsc/commerce/country-evidence/ingest`

This endpoint is not a customer-facing API. It must only be called by a trusted provider adapter after that provider has independently authenticated the customer and verified the relevant provider or billing profile. Do not forward a country selected by the customer, browser, app, IP geolocation, or an unverified address field.

## Source-specific secrets

Configure one or both secrets in the Jerry server environment:

- `JERRY_GSC_PROVIDER_PROFILE_WEBHOOK_SECRET`
- `JERRY_GSC_BILLING_PROFILE_WEBHOOK_SECRET`

Each secret must contain at least 32 characters and must be shared only with the corresponding trusted upstream adapter. Use a secret manager; never put these values in Vite variables, Android assets, client requests, logs, or source control.

## Request

The adapter sends JSON with an envelope and a lowercase hexadecimal HMAC-SHA256 signature:

```json
{
  "envelope": {
    "source": "verified_provider_profile",
    "customerEmail": "buyer@example.com",
    "countryCode": "NG",
    "evidenceReference": "provider-profile:customer-123",
    "verifiedAt": "2026-12-19T11:59:00.000Z",
    "issuedAt": "2026-12-19T11:59:50.000Z"
  },
  "signature": "<64 lowercase hex characters>"
}
```

The HMAC input is UTF-8 text with exactly these six fields, joined by a single newline and no trailing newline:

1. `issuedAt`
2. `source`
3. `customerEmail.trim().toLowerCase()`
4. `countryCode`
5. `evidenceReference`
6. `verifiedAt`

The HMAC key is the secret for the exact source. Source is included in the signed payload, so a provider-profile signature cannot be replayed as a billing-profile assertion.

## Validation and storage

- HMAC-SHA256 is compared in constant time.
- The signed delivery timestamp must be within five minutes of Jerry server time.
- Evidence must be no older than 30 days and cannot be future-dated.
- Country must be a canonical uppercase two-letter ISO code.
- Email is normalized and SHA-256 hashed; raw customer email is not stored in the evidence table.
- The owner UID is taken from server configuration, never from the request.
- Evidence is upserted by owner, normalized customer identity hash and source. A country change only replaces the previous assertion when its `verifiedAt` is newer.
- Checkout independently checks the stored evidence against the customer email hash and the offer's country allowlist.

## Integration status

The signed ingestion contract, validation policy and tests are implemented. An actual provider-specific adapter still has to be connected and its source identity, webhook delivery, account binding and end-to-end evidence provenance verified before setting either secret in a production environment. A configured HMAC secret by itself does not prove a provider is connected.

This endpoint does not enable checkout. Flutterwave remains test-mode-only, and offer approval alone never authorizes a payment.
