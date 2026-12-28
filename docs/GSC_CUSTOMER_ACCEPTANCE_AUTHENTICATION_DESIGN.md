# GSC customer-authenticated delivery acceptance

Status: implementation and latest-head CI verification are present in PR #259; security and operational release gates remain open. This document records the implemented boundary and outstanding verification. It does not authorize customer contact, production use, payment activity, merge, deployment, or release.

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

## Latest-head verification

At commit `a2b1770d2750f840b9d5fdafe1e5de78f8a2662b`:

- Jerry CI run 14053 (`52370562551`) passed, including the release verification step and production backend container build. The release script includes the customer HTTP route test suite.
- PostgreSQL verification run 1301 (`52370562579`) passed on PostgreSQL 16 and 17, including the complete ordered migration sequence, customer delivery-acceptance concurrency integration test, and restricted-runtime/audit privilege checks.
- Android Native Verification run 6422 (`52370562587`) passed on API 29 and API 35, including debug APK build, unit tests, lint, artifact publication, and emulator smoke tests.

These results verify CI behavior on the tested revision. They do not prove real customer use, production readiness, revenue, or profitability.

## Outstanding security and operational checks

- Review the identity-claim and acceptance routes as an end-to-end customer journey before any real customer is invited.
- Confirm customer-facing artifact access is separately authorized and does not expose private storage keys or URLs.
- Complete actual customer authentication and delivery acceptance only with a real, consenting customer and recorded evidence. Do not manufacture acceptance evidence.
- Verify actual provider settlements and reconcile all relevant costs before reporting realized revenue or net profit.
- Keep payment, settlement, revenue, and profitability verification separate from delivery acceptance.

## Release gates

No customer invitations or communications, production enablement, payment activity, deployment, merge, or release are authorized by this document. Customer acceptance records only the bound customer's acceptance of the exact delivered artifact; it is not proof of payment, settlement, profitability, or broader customer satisfaction.


## Customer artifact-access review (2026-12-29)

**Result: not complete; a customer retrieval path is not present in the reviewed code.**

Evidence reviewed at commit `1b9aa66799effe03f460bed2a35f7311f735d2c2`:

- `src/routes/gscCustomerCommerceRoutes.ts` registers only identity claim, customer order list, customer order detail, and customer acceptance. It has no artifact download or content retrieval route.
- `src/db/gscCommerceOrderRepository.ts` customer order detail selects order status, amount, currency, terms version, and creation time; it does not return an authenticated artifact retrieval reference or artifact content.
- `src/lib/gscStoredDeliveryArtifact.ts` resolves private object metadata under the owner, downloads the object server-side, verifies bytes and content type, and persists the digest. It is an owner delivery-verification helper, not a customer retrieval handler.
- `server.ts` registers owner delivery at `POST /api/gsc/commerce/orders/:orderId/deliver`. The existing storage download URL route is owner-authenticated and requires the requesting owner's storage prefix; it is not a customer-access path.

Therefore, the implementation proves that the owner can verify and record a private artifact as delivered, but the reviewed customer API does not prove that the authenticated customer can retrieve that artifact. Customer acceptance must not be represented as informed acceptance of artifact contents until a customer-scoped retrieval mechanism is implemented and tested, or an independently controlled delivery channel is documented and verified.

Required remediation before this gate can pass:

1. Add a customer-authenticated artifact retrieval path that derives the customer from the verified Firebase UID binding and checks the exact owner/order/customer/delivery-artifact relationship server-side.
2. Resolve storage metadata only under the configured owner; never accept a storage key, object key, owner UID, or arbitrary URL from the customer request.
3. Proxy private bytes server-side (or use an equivalently scoped, short-lived capability) with strict size/content-type validation, digest verification against immutable delivery evidence, safe download headers, and no leakage of storage keys or provider URLs.
4. Add route and repository tests for unauthenticated access, cross-customer and cross-order denial, missing/changed artifact, digest mismatch, oversized content, and successful authorized retrieval.
5. Re-run the relevant CI workflows on the resulting code head before closing this gate.

This review is a code-level finding only. It does not establish whether any customer has received an artifact through an external channel, and it does not authorize customer contact or production changes.
