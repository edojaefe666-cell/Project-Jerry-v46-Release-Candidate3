# GSC customer-authenticated delivery acceptance

Status: implementation present in PR #259; security and operational release gates remain open. This document records the implemented boundary and outstanding verification. It does not authorize customer contact, production use, payment activity, or release.

## Implemented boundary (source review)

- Customer authentication is separate from owner authentication. Firebase ID tokens are verified with revocation checking and a verified email claim is required.
- The identity-claim route HMACs the verified email and binds it to exactly one registered customer within the configured owner scope. Existing customer/UID bindings cannot be silently reassigned.
- Customer order reads resolve the customer from the authenticated Firebase UID and constrain order queries by owner and customer.
- Owner delivery resolves private storage metadata under the authenticated owner, downloads the private object server-side with a 20-second timeout and an 8 MiB streaming cap, verifies actual bytes/content type, then persists the digest and immutable delivery evidence.
- Customer acceptance requires the bound Firebase UID, an order in delivered state, and immutable delivered artifact evidence. It locks the order row and commits the order transition, accepted event, and immutable acceptance record in one transaction.
- Replays using the same request key and identical evidence return the original acceptance. A request-key reuse for different evidence is rejected.
- Acceptance does not invoke payment capture, settlement, payout, or other external effects. The legacy owner-supplied acceptance method remains fail-closed.

Relevant implementation: `src/middleware/customerAuthCore.ts`, `src/db/gscCustomerIdentityBindingStore.ts`, `src/db/gscCommerceOrderRepository.ts`, `src/lib/gscStoredDeliveryArtifact.ts`, and migrations 0092–0094.

## Important distinction: request key versus authentication challenge

The acceptance `requestKey` is an idempotency key supplied by the authenticated customer. It is not a cryptographic authentication challenge and must never be treated as proof of identity. Identity proof comes from the verified Firebase token and the immutable owner-scoped UID/customer binding. If the product requires an additional challenge, it must be separately designed, delivered over a customer-verified channel, and implemented with secure randomness, hashed storage, expiry, one-time consumption, attempt limits, and revocation before that feature is enabled.

## Verification already represented in tests and CI

- Verified-email authentication and rejection of invalid customer identity claims.
- Exact-one customer email-HMAC match; rejection of missing or ambiguous matches.
- Prevention of silent customer/UID reassignment and owner-scoped UID resolution.
- Customer acceptance of a delivered order with immutable artifact evidence.
- Rejection of a different Firebase customer, non-delivered order, missing artifact, and mismatched request-key replay.
- Same-customer idempotent replay and transaction rollback when acceptance evidence cannot be inserted.
- A real PostgreSQL concurrency test is now wired into the disposable PostgreSQL 16/17 workflow; its first execution is pending.
- Private artifact owner lookup, byte verification, unsupported version rejection, and no persistence on verification failure.
- PR CI previously passed main Jerry CI, PostgreSQL 16/17 migration verification, and Android API 29/API 35 verification. Those CI results do not prove real customer use or production readiness.

## Outstanding security and operational checks

- Run the new real PostgreSQL concurrency/integration test on disposable PostgreSQL 16 and 17 CI databases. The test now races distinct request keys and identical idempotency keys, then checks persisted order status, accepted-event count, and immutable acceptance count. The first run is pending; do not treat concurrency as verified until both database jobs pass.
- Complete route-level tests for customer/owner token separation, cross-customer read/accept attempts, malformed request bodies, and route error mapping.
- Verify database triggers reject mutation/deletion of both delivery and acceptance evidence on supported PostgreSQL versions.
- Review the identity-claim and acceptance routes as an end-to-end customer journey before any real customer is invited.
- Confirm customer-facing artifact access is separately authorized and does not expose private storage keys or URLs.
- Complete actual customer authentication and delivery acceptance only with a real, consenting customer and recorded evidence. Do not manufacture acceptance evidence.
- Keep payment, settlement, revenue, and profitability verification separate from delivery acceptance.

## Release gates

No customer invitations or communications, production enablement, payment activity, deployment, merge, or release are authorized by this document. Customer acceptance records only the bound customer's acceptance of the exact delivered artifact; it is not proof of payment, settlement, profitability, or broader customer satisfaction.
