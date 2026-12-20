# Stage 2 Flutterwave payout controls

Test mode remains the default verification environment. The code supports a separately gated live mode, but no live merchant credentials, onboarding, production payment, or withdrawal has been verified in this repository. Live operations remain disabled unless the owner configures the provider's live account and deliberately sets `JERRY_FLUTTERWAVE_LIVE_ENABLED=1` in the server secret manager.

## Beneficiary verification

The owner-only `POST /api/payments/flutterwave/payout-destinations/verify` endpoint:
1. Requires `FLUTTERWAVE_MODE=test` or `live`, `JERRY_FLUTTERWAVE_PAYOUT_REQUESTS_ENABLED=1`, the configured Jerry owner, matching environment-specific server secret and merchant account reference. Live mode additionally requires `JERRY_FLUTTERWAVE_LIVE_ENABLED=1`.
2. Sends the bank code, account number, beneficiary name and currency to Flutterwave V3.
3. Fetches the created beneficiary back from Flutterwave and requires an exact bank-code/account-number match plus normalized full-name match.
4. Persists only the provider beneficiary ID, currency, merchant account reference, and SHA-256 evidence/fingerprint. Jerry does not persist the raw bank account number or beneficiary name in this table.

Flutterwave beneficiary API contracts:
- Create: https://developer.flutterwave.com/api/transfer-beneficiaries/create-a-beneficiary
- Fetch: https://developer.flutterwave.com/api/transfer-beneficiaries/fetch-a-beneficiary

## Transfer submission and duplicate protection

The owner-only `POST /api/payments/flutterwave/payout-requests/:payoutRequestId/submit-transfer` endpoint (the legacy `submit-test-transfer` path remains an alias) requires a payout request in `owner_approved` state. Before any provider network call, Jerry commits a single transfer-attempt row with a unique merchant reference and moves the request to `submitted`.

Flutterwave V3 does not accept an idempotency header for create-transfer; its unique `reference` is the duplicate guard. Jerry therefore:
- creates at most one transfer intent per payout request;
- never resubmits a request that already has a transfer intent;
- on a timeout or uncertain response, queries the transfer list by the persisted reference;
- if the provider cannot be queried conclusively, records/retains an ambiguous state and blocks retry.

Flutterwave transfer contracts:
- Create: https://developer.flutterwave.com/api/transfers/create-a-transfer
- Fetch by transfer ID: https://developer.flutterwave.com/api/transfers/get-a-transfer
- Status after timeouts: https://developer.flutterwave.com/docs/error-timeouts

## Independent outcomes

The owner-only `GET /api/payments/flutterwave/payout-requests/:payoutRequestId/verify-transfer` endpoint (the legacy `verify-test-transfer` path remains an alias) fetches the provider transfer by ID or unique reference and validates the reference, currency and amount against Jerry's immutable request.

- `NEW` / `PENDING`: remains submitted; reservation stays held.
- `FAILED`: request is failed and its reservation is released.
- `SUCCESSFUL`: provider evidence is recorded, but Jerry keeps the payout request in submitted state and holds the reservation until a separate double-entry cash debit is posted. Provider success alone does not mark the request paid.
- Unknown, conflicting or unavailable results: manual review; no duplicate submission.

## Live-mode gates and remaining evidence

- `FLUTTERWAVE_MODE=live` is insufficient by itself. The independent `JERRY_FLUTTERWAVE_LIVE_ENABLED=1` gate and each operation-specific flag must also be set by the owner in the server secret manager.
- Payment orders, payout requests and transfer attempts retain immutable `test`, `live` or historical `unknown` provenance. Webhooks, settlement reconciliation and payout outcomes must match the active environment; cross-environment actions fail closed.
- No successful provider transfer is described as Jerry-paid until matching provider evidence, the cash debit and the journal reconciliation are complete.
- Enabling code paths does not create merchant eligibility or credentials. Live onboarding, account verification, country/currency capability, production webhook configuration, settlement bank, compliance approvals and a real successful payment-to-withdrawal pilot remain outstanding. No live transaction has been executed or verified by this change.
