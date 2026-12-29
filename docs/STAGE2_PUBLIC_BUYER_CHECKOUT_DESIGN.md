# Stage 2 public buyer checkout — implementation design and release boundary

Status: staged implementation in PR #260; immutable terms artifacts and authenticated customer acceptance are implemented as groundwork. **Customer-authenticated checkout is not implemented or enabled.**

## Current source finding

The existing Global Sales payment flow is deliberately owner-only:

- `POST /api/payments/flutterwave/checkout` is guarded by owner authentication and checks the authenticated UID against `JERRY_OWNER_UID`.
- It requires an owner-approved offer, an owner-approved commerce order, verified customer-country evidence no older than 30 days, exact offer/order/customer/price/currency/terms matching, a customer email, and an idempotency key.
- It creates or reuses the canonical Flutterwave payment order, links it to the commerce order, claims checkout initialization, and returns a hosted checkout URL.
- `src/middleware/customerAuthCore.ts` provides a separate verified-Firebase-customer identity boundary. `src/routes/gscCustomerCommerceRoutes.ts` resolves customer access through an owner-scoped UID/customer binding.
- `PostgresGscCommerceOrderRepository.createDraftOrder` requires an existing customer and owner-approved offer; it creates a proposal draft. `approveProposal` is a separate owner action. `linkPaymentOrder` validates the exact canonical payment order and approved proposal before transition to awaiting payment.

Therefore, simply removing the owner check or exposing the existing endpoint would be unsafe: the current checkout handler also relies on owner identity/email and owner-scoped order lifecycle assumptions. A public unauthenticated checkout route would be inappropriate. Customer-facing checkout must use the verified customer identity and preserve owner approval and canonical payment controls.

## Implementation progress (PR #260)

- Migration `0096_gsc_immutable_offer_terms.sql` stores canonical offer terms and a server-generated SHA-256 digest; database triggers reject edits and deletion.
- Owner offer creation requires canonical terms content and writes the artifact transactionally. Owner approval fails closed unless the exact offer/version artifact exists, and the approval event records its digest.
- Migration `0097_gsc_customer_terms_acceptances.sql` snapshots the terms digest onto commerce orders and adds immutable, customer-bound acceptance evidence.
- `PostgresGscCommerceOrderRepository.createDraftOrder` now snapshots the exact approved offer terms digest. `acceptCustomerTerms` verifies the authenticated Firebase UID binding and exact order/offer/version/digest before recording acceptance.
- `POST /api/gsc/customer/orders/:orderId/terms-acceptance` is customer-authenticated, rate-limited and derives the Firebase UID from the verified token. It only accepts terms for an owner-approved proposal, verifies the exact immutable artifact, serializes concurrent acceptance attempts, and returns `checkoutAuthorized: false`.
- The existing owner-only Flutterwave checkout now additionally requires a stored acceptance matching the exact owner/order/customer/offer/version/digest tuple. A version string by itself no longer passes the checkout gate.
- Customer route tests cover authenticated UID binding, malformed request keys and foreign-order denial. Repository and PostgreSQL migration checks still need to run on the exact head.

These changes record acceptance only; they do not authorize or initialize payment. The existing owner-only checkout now verifies that acceptance evidence exists, but it still requires owner authentication and owner email. There is no customer-authenticated checkout route, and the customer acceptance endpoint does not initiate payment.

## Proposed customer journey

1. The customer signs in through Firebase and presents a verified email token.
2. The customer claims or resolves their customer identity through the existing owner-scoped identity binding. A UID cannot silently bind to a different customer.
3. The customer sees only their own orders and offers/terms associated with those orders. Server-side queries derive customer ID from the verified UID; no client-supplied customer ID or owner UID is trusted.
4. The owner creates and approves the offer and approves the corresponding proposal/order. The customer cannot self-approve offers or orders.
5. The customer explicitly accepts the exact current terms version for their own approved order. Store an immutable terms-acceptance record (order, customer, terms version and digest, timestamp, request idempotency key) before checkout initialization.
6. A customer-authenticated checkout route validates the customer/order binding, owner-approved offer and proposal, exact amount/currency/terms, current independently verified country evidence, provider environment policy, and request idempotency. It derives all monetary and merchant fields from persisted records; it never accepts price, currency, owner, merchant credentials, provider references, or arbitrary redirect URLs from the client.
7. The server creates/reuses the one canonical payment order, claims checkout initialization, calls the existing hosted-checkout adapter, and returns only the validated hosted checkout URL and opaque order status. Ambiguous provider outcomes remain in needs-review and must not trigger duplicate initialization.
8. The existing webhook independently verifies the provider transaction and canonical order. Settlement allocation, ledger posting, reconciliation and payout remain separate verified steps.
9. The customer can retrieve only their own payment/order status. Redirect success is never treated as payment proof.

## Required implementation and tests before this gate can pass

- Add a dedicated customer checkout route module using the existing customer-auth middleware; do not weaken or repurpose the owner-only route.
- Add a repository operation that atomically verifies owner/customer/order/offer relationships and records the customer's exact terms acceptance. Require the order to be owner-approved and not cancelled, paid, fulfilled, or otherwise ineligible.
- Bind idempotency to customer, order, offer, terms version/digest and request body. Reject key reuse for different inputs and concurrent duplicate provider initialization.
- Keep customer-country evidence independently verified, fresh and unambiguous. Do not treat IP geolocation or user-entered country alone as verified billing/provider evidence.
- Reuse the existing canonical Flutterwave payment-order, initialization-claim, hosted-checkout, webhook-verification and settlement components; do not create a parallel payment ledger or bypass owner approval.
- Apply shared rate limits, request-size/field validation, strict origin/CSRF posture appropriate to bearer-token API calls, safe error messages and audit events.
- Add tests for missing/invalid/revoked customer token, unverified email, unbound UID, another customer's order, unapproved offer/order, stale/conflicting country evidence, terms mismatch, changed price/currency, cancelled/paid order, idempotent replay, conflicting idempotency reuse, concurrent checkout attempts, provider timeout/ambiguous response, invalid checkout URL, and proof that no client-supplied price or owner field is trusted.
- Add integration tests proving a provider webhook is required before payment confirmation and settlement/ledger posting remains separate.
- Run Jerry CI, PostgreSQL 16/17 migration/integration checks, and relevant Android workflows on the exact implementation head.

## Safety and release gates

No live checkout, customer contact, provider charge, payment, payout, production enablement, deployment, merge or release is authorized by this design. Initial validation must use controlled provider test mode and synthetic test identities/orders. Any real pilot requires explicit owner approval, consenting customers, merchant/provider eligibility, privacy/terms review, and separately verified settlement evidence.

**Acceptance status:** public buyer checkout remains **NOT IMPLEMENTED**. The existing owner-only checkout is not a buyer journey. Stage 2 remains **NOT COMPLETE** until the implementation and independent real-world gates are met.

## Additional blocker found during implementation inspection

The first implementation slice must not create a customer acceptance record from a version string alone. The current `jerry_gsc_commerce_offers` schema stores `terms_version`, but it does not store the canonical terms text, a terms-document reference, or a content digest. The existing owner checkout handler compares the client-supplied `acceptedTermsVersion` to that version string; this is not sufficient evidence that a customer saw and accepted the exact terms content.

Before customer acceptance can be implemented safely, Jerry needs an owner-controlled, immutable terms artifact for each published offer version. The artifact should include:

- a canonical terms document or stable, access-controlled document reference;
- a SHA-256 digest calculated by the server from the canonical content;
- an immutable offer/version association and publication timestamp;
- an owner approval/audit event for publication; and
- a rule preventing edits in place (a changed document must create a new version and digest).

The customer-facing offer/order read response must return the exact published content (or a verified document URL) together with its version and digest. Acceptance must be recorded server-side against the authenticated Firebase UID, resolved customer ID, owner, order, offer, version, digest, and timestamp. The client may echo version/digest as a selection, but the server must load and verify both against the immutable published artifact and must never trust client-supplied terms content.

**Implementation sequencing update:** implement and test the immutable offer-terms artifact and owner publication path first; then implement customer acceptance; then implement customer-authenticated checkout. Do not add a terms-acceptance table yet because the current schema has no authoritative terms content to bind it to. Do not enable or call the payment provider as part of these steps.
