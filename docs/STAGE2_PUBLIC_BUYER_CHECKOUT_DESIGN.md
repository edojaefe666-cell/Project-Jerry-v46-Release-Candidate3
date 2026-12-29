# Stage 2 public buyer checkout — implementation design and release boundary

Status: immutable offer terms and customer-authenticated terms acceptance are implemented in PR #260. **Customer-authenticated checkout is not implemented or enabled.**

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

**Acceptance status:** customer-authenticated buyer checkout remains **NOT IMPLEMENTED**. The existing owner-only checkout is not a buyer journey. Stage 2 remains **NOT COMPLETE** until implementation, CI and independent real-world acceptance gates are met.
