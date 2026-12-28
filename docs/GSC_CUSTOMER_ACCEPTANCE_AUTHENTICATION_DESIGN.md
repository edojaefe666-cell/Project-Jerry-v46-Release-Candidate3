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

Relevant implementation: `src/middleware/customerAuthCore.ts`, `src/db/gscCustomerIdentityBindingStore.ts`, `src/db/gscCommerceOrderRepository.ts`, `src/lib/gscStoredDeliveryArtifact.ts`, `src/routes/gscCustomerCommerceRoutes.ts`, and migrations 0092–0094.

## Important distinction: request key versus authentication challenge

The acceptance `requestKey` is an idempotency key supplied by the authenticated customer. It is not a cryptographic authentication challenge and must never be treated as proof of identity. Identity proof comes from the verified Firebase token and the immutable owner-scoped UID/customer binding. If the product requires an additional challenge, it must be separately designed, delivered over a customer-verified channel, and implemented with secure randomness, hashed storage, expiry, one-time consumption, attempt limits, and revocation before that feature is enabled.

## Verification already represented in tests and CI

- Verified-email authentication and rejection of invalid customer identity claims.
- Exact-one customer email-HMAC match; rejection of missing or ambiguous matches.
- Prevention of silent customer/UID reassignment and owner-scoped UID resolution.
- Customer acceptance of a delivered order with immutable artifact evidence.
- Rejection of a different Firebase customer, non-delivered order, missing artifact, and mismatched request-key replay.
- Same-customer idempotent replay and transaction rollback when acceptance evidence cannot be inserted.
- The real PostgreSQL concurrency and evidence-immutability integration test passed on disposable PostgreSQL 16 and 17 at commit 084421b50e923143dc0e0b33128be1f3d4396672. The later HTTP-route extraction does not change database implementation; latest-head CI still needs to be rerun.
- Private artifact owner lookup, byte verification, unsupported version rejection, and no persistence on verification failure.
- PR CI previously passed main Jerry CI, PostgreSQL 16/17 migration verification, and Android API 29/API 35 verification. Those CI results do not prove real customer use or production readiness.

## Outstanding security and operational checks

- Re-run the PostgreSQL 16/17 workflow against the latest head so the complete PR revision has current CI evidence. The existing successful run at commit 084421b50e923143dc0e0b33128be1f3d4396672 verified both distinct-key and identical-key races plus delivery/acceptance evidence immutability.
- Route-level HTTP tests have been added for unauthenticated requests, verified-email identity claims, UID-derived customer scoping, unlinked identities, cross-customer order reads and acceptance, body-supplied identity spoofing, malformed idempotency keys, and HTTP 404/409 mappings. They are included in the release test script; execution on the latest head is still pending.
- Database triggers rejecting mutation/deletion of delivery and acceptance evidence have been verified on PostgreSQL 16 and 17 at commit 084421b50e923143dc0e0b33128be1f3d4396672.
- Review the identity-claim and acceptance routes as an end-to-end customer journey before any real customer is invited.
- Confirm customer-facing artifact access is separately authorized and does not expose private storage keys or URLs.
- Complete actual customer authentication and delivery acceptance only with a real, consenting customer and recorded evidence. Do not manufacture acceptance evidence.
- Keep payment, settlement, revenue, and profitability verification separate from delivery acceptance.

## Release gates

No customer invitations or communications, production enablement, payment activity, deployment, merge, or release are authorized by this document. Customer acceptance records only the bound customer's acceptance of the exact delivered artifact; it is not proof of payment, settlement, profitability, or broader customer satisfaction.
