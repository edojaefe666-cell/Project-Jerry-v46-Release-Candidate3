# GSC customer-authenticated delivery acceptance design

Status: design gate only. This document does not enable customer acceptance, send invitations, create customer accounts, or authorize production use.

## Current verified boundary

The existing GSC customer table has owner-scoped customer IDs and a keyed email identifier, but no authenticated customer identity. The existing Firebase middleware is configured for the single owner. The commerce order repository deliberately rejects owner-supplied acceptance references. That fail-closed behavior must remain until the complete design below is implemented and tested.

The existing order event table is append-only. The order currently has a delivery reference only in the event evidence; the order row does not provide a canonical immutable artifact digest suitable for customer acceptance. A free-form reference is not sufficient.

## Security model

1. Keep the existing owner authentication middleware and all owner routes unchanged.
2. Add a separate customer-authentication middleware for customer-facing routes. It must verify Firebase ID tokens with revocation checking and require a verified email claim. It must not grant owner privileges or accept owner UIDs, customer IDs, or actor roles from request bodies.
3. Link a customer identity only after proof of control of the registered customer email. A verified Firebase email claim must be normalized and HMACed with the same server-side customer-email secret, then matched to exactly one customer record within the owner scope. Do not link on display name, unverified email, caller-supplied customer ID, or owner-supplied reference alone.
4. Persist the Firebase UID as a unique identity binding for that owner/customer. A UID already bound to another customer must fail closed. Email changes require a separate verified relinking workflow and immutable audit event; never silently rebind.
5. Customer-facing reads and writes must derive the customer record from the verified token identity and server-side mapping. Every order query must constrain owner UID and customer ID together.
6. Acceptance is allowed only for an order in `delivered` state and only for the customer bound to that exact order.
7. The delivered artifact must be represented by a canonical immutable artifact ID, version, SHA-256 digest, and delivery timestamp. Acceptance records must bind all of these fields. Replacing or revising a deliverable requires a new version and a new delivery event; it must not rewrite the artifact already delivered.
8. Persist acceptance and the append-only order event in one database transaction while locking the order row. The transaction must verify the current state, customer binding, artifact version/digest, and one-time acceptance nonce before changing status to `accepted`.
9. Replays by the same authenticated customer for the same artifact may return the already-recorded acceptance result idempotently. A different customer, artifact, digest, or nonce must never be treated as a successful replay.
10. Do not let acceptance itself trigger payment capture, payout, contract expansion, or any external side effect.

## One-time challenge requirements

If an additional challenge is required beyond verified Firebase authentication, generate at least 256 bits of cryptographically secure randomness. Store only a keyed hash/digest, bind it to owner, customer, order, artifact version and digest, and enforce expiry, one-time consumption, attempt limits and revocation. Never log or return the raw secret after initial issuance. Challenge delivery must use a customer-verified channel and remain disabled until the owner explicitly authorizes the communication workflow. A challenge sent to an unverified or owner-controlled address is not customer authentication.

## Data and migration requirements

A future migration should add, at minimum:

- A nullable customer Firebase UID with an appropriate uniqueness constraint scoped to the owner.
- A verified-identity binding timestamp and identity-provider marker.
- Canonical delivered artifact ID, version, digest and delivery timestamp on a durable delivery record (prefer a separate delivery table if multiple deliveries/revisions are supported).
- An acceptance record containing owner, order, customer, authenticated Firebase UID, artifact ID/version/digest, accepted timestamp, and immutable event ID.
- If challenges are used: hashed challenge, bound identifiers/digest, expiry, consumed timestamp, attempt count and revocation state.

Use foreign keys and uniqueness constraints to prevent cross-owner and cross-customer binding. Append-only evidence must be protected against update/delete by database triggers or equivalent controls. Do not store raw email addresses, raw challenge secrets, or unnecessary personal data.

## Required tests before enabling any route

- Missing, malformed, expired and revoked Firebase token.
- Unverified email claim and email-HMAC mismatch.
- Unknown customer identity and identity already bound elsewhere.
- Owner token presented to customer route and customer token presented to owner-only route.
- Customer A attempting to read or accept Customer B's order.
- Customer accepting an order belonging to another owner.
- Acceptance attempted before delivery or after cancellation/refund.
- Wrong artifact ID, version or digest.
- Expired, revoked, guessed, over-attempted and replayed challenge.
- Duplicate concurrent acceptance requests (only one durable event).
- Same-customer idempotent replay returns the original evidence without creating a second event.
- Database rollback leaves neither status change nor partial acceptance event.
- Append-only event and acceptance record reject mutation/deletion.
- No payment, settlement, payout, or other external side effect is invoked by acceptance.

## Release gates

Keep the existing `acceptDelivery` fail-closed implementation unchanged until all tests above pass, the customer identity-linking flow is reviewed, migration verification passes on supported PostgreSQL versions, and security review confirms owner/customer separation. Do not send invitations, contact customers, or enable the route in production as part of this design milestone.

Customer acceptance is operational evidence of receipt/approval of a specific deliverable; it is not by itself proof of payment, settlement, profitability, or customer satisfaction beyond the exact acceptance statement recorded.
