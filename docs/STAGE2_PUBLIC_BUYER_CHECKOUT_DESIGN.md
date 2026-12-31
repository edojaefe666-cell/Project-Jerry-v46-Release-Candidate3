# Stage 2 public buyer checkout — implementation design and release boundary

Status: immutable offer terms, customer-authenticated terms acceptance, and a dedicated customer-authenticated checkout route are implemented in PR #260. The new checkout path is restricted to explicitly enabled Flutterwave **test mode**. Fresh CI verification for this checkout implementation is pending; no live customer checkout is authorized.

## Current architecture

The existing `POST /api/payments/flutterwave/checkout` endpoint is deliberately owner-only. It checks the authenticated UID against `JERRY_OWNER_UID`, requires owner approval, fresh independently verified customer-country evidence, exact order/offer/amount/currency/terms matching, and uses the canonical Flutterwave payment-order and initialization flow.

Customer access already has a separate verified Firebase identity boundary in `src/middleware/customerAuthCore.ts`. Customer order reads and acceptance operations resolve the customer ID from the server-side owner-scoped UID binding. The owner-only payment route must not be made public by removing its owner check.

## Implemented groundwork in PR #260

- Migration `0096_gsc_immutable_offer_terms.sql` stores canonical offer terms and a server-generated SHA-256 digest. Database triggers reject edits and deletion; changed terms require a new version.
- Owner offer creation requires canonical terms content and writes the artifact transactionally. Owner approval fails closed unless the exact offer/version artifact exists, and its digest is recorded in the approval audit.
- Migration `0097_gsc_customer_terms_acceptances.sql` snapshots the terms digest onto commerce orders and adds immutable, customer-bound acceptance evidence.
- `PostgresGscCommerceOrderRepository.createDraftOrder` snapshots the exact approved offer terms digest. `acceptCustomerTerms` verifies the authenticated Firebase UID binding and exact order/offer/version/digest before recording acceptance.
- `POST /api/gsc/customer/orders/:orderId/terms-acceptance` is customer-authenticated and rate-limited. It derives Firebase UID from the verified token, accepts only eligible owner-approved proposals, and returns `checkoutAuthorized: false`.
- Exact idempotent replay requires the same Firebase UID, evidence fingerprint and original request key; reuse with a different request key is rejected.
- The existing owner-only Flutterwave checkout additionally requires stored acceptance matching the exact owner/order/customer/offer/version/digest tuple.
- Customer route, repository and migration tests have been added. The latest PR head's PostgreSQL 16 and 17 migration verification passed. Jerry CI and Android verification remain pending/in progress; passing test status must be established on the exact head before release.

These changes record acceptance only. They do not authorize or initialize payment. The existing checkout still requires owner authentication and owner email; there is no customer-authenticated checkout route.

## Required customer checkout journey

1. Customer signs in through Firebase with a verified email token.
2. Customer identity resolves through the existing owner-scoped UID/customer binding. The client cannot choose a customer ID or owner UID.
3. Customer reads only their own order and its exact immutable offer terms.
4. Owner creates and approves the offer and approves the corresponding proposal/order. Customer cannot self-approve.
5. Customer explicitly accepts the exact terms version and digest for their own eligible order. Acceptance is stored immutably before checkout.
6. A dedicated customer-authenticated checkout route validates the UID/customer/order binding, owner-approved offer and proposal, exact amount/currency/terms, fresh and unambiguous independently verified country evidence, provider configuration, and idempotency.
7. All merchant, amount, currency, customer, offer and redirect fields are derived from trusted server configuration or persisted records. Client-supplied prices, owner IDs, provider references and arbitrary redirect URLs are rejected/ignored.
8. The route reuses the canonical payment-order creation, checkout-initialization claim, hosted-checkout adapter and payment-order linking components. It must not create a parallel payment ledger or bypass owner approval.
9. Ambiguous provider outcomes remain in needs-review and must not trigger duplicate initialization. A validated hosted checkout URL and opaque order status are returned only after safe initialization.
10. Payment confirmation requires independently verified provider webhook/transaction evidence. Redirect success is not proof of payment; settlement, ledger posting, reconciliation and payout remain separate verified steps.

## Customer-authenticated checkout implementation added in PR #260

The dedicated route is now registered as `POST /api/gsc/customer/orders/:orderId/checkout`. It uses the existing Firebase customer authentication middleware, requires a verified email claim, resolves the customer from the owner-scoped UID binding, applies the shared execution-stop gate and a five-per-15-minute rate limit, and accepts only an order ID. The canonical payment idempotency key is derived from the owner-bound customer, commerce order and immutable terms digest, so retries cannot create a second payment intent by changing a client request key. Client-supplied owner/customer IDs, price, currency and provider details are not used.

The server callback:
- refuses to initialize unless the existing checkout feature flag is enabled and `FLUTTERWAVE_MODE=test`;
- verifies the exact owner/customer/Firebase UID/order binding, owner-approved proposal state, approval reference, matching customer email HMAC and immutable terms acceptance;
- requires fresh (30-day), independently verified, unambiguous country evidence for the customer email;
- resolves the offer from persisted owner-scoped data and checks order amount, currency and terms version against that approved offer;
- derives a bounded, stable payment idempotency key from the bound customer, order and immutable terms digest;
- reuses the canonical payment-order store, commerce-order linking, one-time checkout initialization claim, hosted-checkout adapter and ambiguous-outcome review state;
- never marks an order paid or records settlement from a browser redirect.

Route tests now cover verified-email enforcement, server-resolved customer identity (ignoring client-supplied IDs), missing identity binding, rate limiting, and ambiguous/in-progress provider outcomes. The route harness also applies the shared execution-stop middleware.

**Verification caveat:** the code has been committed, but no fresh CI run has yet been returned for the checkout implementation head. The route is not considered verified until Jerry CI and PostgreSQL checks pass on the exact head. Checkout retries after the commerce order moves to awaiting_payment reuse the same canonical payment intent; cancelled or otherwise ineligible order states remain blocked. Provider test-mode behavior has not been exercised against a configured Flutterwave test account.

## Required implementation and tests before this gate can pass

- Add a dedicated customer checkout route module using existing customer authentication; preserve the owner-only endpoint unchanged.
- Add a repository operation that atomically verifies owner/customer/order/offer relationships and exact terms acceptance. Reject cancelled, paid, fulfilled or otherwise ineligible orders.
- Bind idempotency to customer, order, offer, terms version/digest and request body. Reject key reuse for different inputs and concurrent duplicate provider initialization.
- Preserve fresh, independently verified, unambiguous customer-country evidence. IP geolocation or user-entered country alone is insufficient.
- Reuse canonical Flutterwave payment-order, initialization-claim, hosted-checkout, webhook-verification and settlement components.
- Apply shared rate limits, request validation, appropriate bearer-token origin/CSRF posture, safe errors and audit events.
- Test missing/invalid/revoked token, unverified email, unbound UID, another customer's order, unapproved offer/order, stale/conflicting country evidence, terms mismatch, changed price/currency, cancelled/paid order, exact idempotent replay, conflicting idempotency reuse, concurrent attempts, provider timeout/ambiguous response, invalid checkout URL, and proof that client-supplied price/owner fields are not trusted.
- Integration-test that webhook verification is required before payment confirmation and settlement/ledger posting remain separate.
- Run Jerry CI, PostgreSQL 16/17 migration/integration checks and relevant Android workflows on the exact implementation head.

## Safety and release gates

No live checkout, customer contact, provider charge, payment, payout, production enablement, deployment, merge or release is authorized by this design. Initial validation must use controlled provider test mode and synthetic test identities/orders. A real pilot requires explicit owner approval, consenting customers, merchant/provider eligibility, privacy/terms review and separately verified settlement evidence.

**Acceptance status:** customer-authenticated buyer checkout is now **IMPLEMENTED IN TEST-MODE-ONLY CODE**, but fresh CI and configured provider test-mode verification remain pending. The existing owner-only checkout remains unchanged. Stage 2 remains **NOT COMPLETE** until exact-head CI, provider test-mode verification, independent real-world customer and settlement evidence, broader autonomous execution, and owner release approval are met.


## Exact-head CI correction — 2026-12-29

The earlier verification caveat above is superseded for code head `039cdec1f8924571759faef5c8873c0ccd40b339`:

- Jerry CI run `52424645855` completed successfully.
- PostgreSQL schema and migration verification run `52424645851` completed successfully.
- The customer checkout implementation therefore has fresh automated CI and PostgreSQL verification on this exact PR head.
- Android Native Verification run `52424645841` was automatically triggered; API 29 was in progress and API 35 was queued at the time of this update. Android verification is not yet closed.

This correction does not establish a successful checkout against a configured Flutterwave test account, a live customer purchase, provider settlement, realized revenue, profitability, or release readiness. Test-mode provider verification and all real-world commercial gates remain open.
