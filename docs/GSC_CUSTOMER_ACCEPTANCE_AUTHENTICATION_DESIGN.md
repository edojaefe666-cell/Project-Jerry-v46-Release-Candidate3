# GSC customer-authenticated delivery acceptance

Status: implementation is present in the stacked Stage 2 work on PR #260. Exact-head automated CI is green, but customer-facing production use and operational release gates remain open. This document records the implemented boundary and outstanding verification. It does not authorize customer contact, production use, payment activity, merge, deployment, or release.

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


## Customer artifact-access review (2026-12-30)

**Result: customer-authenticated artifact retrieval is now implemented in the current PR #260 head; code-level safeguards are present, while real-customer use remains unverified.**

Evidence reviewed at commit `3c4cd8aa60429d4d348d7ab2f17d2d93ecdb0bed`:

- `src/routes/gscCustomerCommerceRoutes.ts` registers `GET /api/gsc/customer/orders/:orderId/artifact`. It derives the customer from the authenticated Firebase UID binding, queries immutable delivery evidence scoped to that customer and order, rejects unsupported artifact versions or malformed SHA-256 values, and does not accept a customer-supplied owner, object key, storage URL, or artifact identifier.
- `server.ts` resolves the configured owner and owner-scoped storage metadata by the evidence artifact ID, downloads the private object server-side with redirects disabled and a 20-second timeout, enforces an 8 MiB streaming cap, verifies actual bytes and content type, and compares the computed SHA-256 digest to the immutable delivery evidence before returning bytes.
- The route sets attachment, content length, private/no-store cache, and `nosniff` headers. It does not return the private storage key or provider URL.
- `src/routes/gscCustomerCommerceRoutes.test.ts` covers unauthenticated denial, absent customer-bound delivery evidence, unsupported artifact versions, malformed digests, and successful retrieval only after resolving the authenticated customer binding.
- `src/db/gscCommerceOrderAcceptance.pg.integration.test.ts` covers customer-scoped artifact lookup, denial for a foreign customer, concurrent acceptance with distinct idempotency keys, replay behavior, and database immutability of delivery and acceptance evidence.
- `src/lib/gscDeliveryArtifactVerifier.test.ts` covers byte-size and content-type validation, including oversized and mismatched content.

**Remaining verification limits:**

1. The route tests inject a retrieval dependency; they do not themselves exercise the real private-storage download and digest-comparison path. The server wiring and verifier were source-reviewed, and the verifier has focused unit tests.
2. The PostgreSQL integration test verifies repository scoping and acceptance persistence, not a full HTTP-to-private-storage customer download.
3. No real consenting customer has authenticated, downloaded an artifact, and accepted it. No external delivery or customer satisfaction claim is established.
4. The route's rate limiter and customer-auth middleware are wired in production registration, but live deployment configuration and operational behavior remain unverified.

**Disposition:** the previously recorded missing-route finding is superseded for this commit. The code-level customer retrieval path is implemented and covered by focused route, repository, and verifier tests. Do not mark real customer delivery/acceptance complete until a consenting customer journey is independently evidenced. This review does not authorize customer invitations, production enablement, payment activity, deployment, merge, or release.
