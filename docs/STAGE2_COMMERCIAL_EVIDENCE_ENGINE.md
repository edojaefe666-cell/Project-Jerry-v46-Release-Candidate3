# Stage 2 Commercial Evidence Engine — customer delivery acceptance

This change adds a one-time, customer-held acceptance credential to Jerry's existing GSC commerce order lifecycle. It does not add another CRM, payment rail, ledger or payout system.

## Flow

1. The owner records delivery against an existing paid GSC order. The delivery event retains the exact durable deliverable reference.
2. The owner issues a customer acceptance link for that delivered order. Jerry generates 256 bits of random token material, stores only its SHA-256 digest, binds it to the exact delivery reference, and sets a bounded expiry (default seven days, maximum thirty days). Issuing a new link revokes any prior unconsumed link for that order.
3. The owner shares the returned one-time link with the customer through an independently approved channel. Jerry does not send outreach or customer messages.
4. The customer explicitly accepts through the public acceptance endpoint. The server hashes the presented token and atomically consumes it, transitions only the matching delivered order to accepted, and appends an immutable order event identifying the acceptance mechanism and bound deliverable.
5. Replays, expired/revoked tokens, wrong order states and missing acceptance fail closed.

## Owner-scoped commerce API wiring

The existing PostgreSQL prospect and commerce repositories are now exposed through authenticated `/api/gsc/commerce` routes for prospect creation/listing, stage advancement, suppression, customer creation/listing, order creation/listing, proposal approval/cancellation, fulfillment start and delivery recording. The routes use the Firebase-authenticated UID and the configured `JERRY_OWNER_UID`; request bodies cannot choose an owner. Order creation requires an `Idempotency-Key` and uses the existing owner-scoped order repository. The Flutterwave checkout route remains the existing canonical payment path and is not replaced.

Set `JERRY_GSC_CUSTOMER_EMAIL_HMAC_SECRET` to a high-entropy secret of at least 32 bytes before enabling these APIs. It is used by the existing repositories to store email HMACs instead of plaintext customer email addresses. If it is missing, customer/prospect routes fail closed. The route layer does not send customer messages, authorize spending, initiate checkout or issue withdrawals. Delivery recording does not itself establish customer acceptance; the separate one-time customer acceptance flow remains required.

## Buyer-visible offer terms and checkout page

New offers must include buyer-readable terms text (20–20,000 characters) before owner approval. Existing offers without terms remain readable but cannot be approved for new checkout until terms are supplied. The owner offer form captures this text, the API returns it, and the public checkout preview only exposes the exact currently approved offer terms.

The buyer page is served at `/checkout`. The bearer token is carried in the URL fragment, read client-side and removed from the address bar before the preview request; it is then sent in POST bodies, not in the page GET or API path. The page displays the offer title, exact price/currency, terms version and full terms text, requires buyer email and explicit checkbox acceptance, and only then calls the public checkout API. The owner can issue and copy the buyer page link from the order list. No email sender is connected, so link sharing remains manual.

## Public buyer checkout API

The owner can issue a short-lived, one-time buyer checkout token for the public buyer checkout API only for an order whose proposal is owner-approved and whose underlying offer is still approved. The link contains 256 bits of random token material; only its SHA-256 digest is persisted. Reissuing an unclaimed link revokes the previous link. An order with checkout initialization, an existing checkout or a reconciliation state cannot receive a second active link.

The public buyer endpoint requires the customer email to match the HMAC stored on the exact order's customer record, acceptance of the exact current terms version, and one unambiguous, current customer-country evidence record inside the offer's country allowlist. It then creates or reuses the existing canonical Flutterwave payment order, links it to the approved GSC order, and initializes the existing hosted checkout path. The token cannot choose an offer, price, currency, customer or owner. A replay of a ready token returns the same existing checkout rather than creating another payment intent. Ambiguous provider outcomes are marked for reconciliation and cannot be automatically retried. Customer email identity is compared using the existing keyed HMAC; the canonical payment-order metadata stores the HMAC rather than the raw email address.

Buyer checkout remains disabled unless the existing Flutterwave test/live mode gates, merchant account, redirect URL, owner identity and customer identity HMAC configuration are present. No live merchant readiness is inferred from code. The owner issues the token; a buyer-facing page that displays the full offer terms and calls this API is still required. Sharing the token is manual because no email sender is connected. This route accepts payments only through the existing provider flow and does not authorize withdrawals or operating spend.

## One-click recipient unsubscribe

The public `POST /api/gsc/public/unsubscribe/:token` endpoint implements the RFC 8058 one-click request shape (`List-Unsubscribe=One-Click`). It is intentionally unauthenticated because possession of a signed token authorizes suppression only. Tokens are HMAC-SHA256 signed with the dedicated `JERRY_GSC_UNSUBSCRIBE_SECRET` (minimum 32 bytes), bind one owner UID and one prospect ID, expire after 90 days, and never contain an email address. The owner-only `/api/gsc/commerce/prospects/:prospectId/unsubscribe-token` route issues a token only after confirming the prospect belongs to the authenticated owner. The recipient action is persisted as `opted_out` plus `suppressed=true` and an append-only event whose actor is `recipient-unsubscribe`; repeat submissions are idempotent. GET requests do not unsubscribe. The endpoint performs no outreach, spending or checkout action.

Before using this in real email, the sending system must add the corresponding HTTPS `List-Unsubscribe` and `List-Unsubscribe-Post` headers and must not send unless the unsubscribe endpoint and signing secret are configured and tested. The sender is not yet connected.

## Evidence boundaries

- A customer acceptance token is a bearer credential. It proves possession of the unique link, not civil identity by itself. The owner must share it only with the intended customer using a verified customer channel.
- The token is returned once and never stored or logged in plaintext.
- The acceptance endpoint is public by design and must be protected by HTTPS, request rate limiting and normal API abuse controls.
- No customer message is sent by Jerry. Link sharing remains a separately authorized owner action.
- This proves customer acknowledgement of a specific recorded delivery; it does not independently prove the underlying work quality or that a customer payment settled.
- Commercial proof still requires independent provider settlement, journal reconciliation, complete cost coverage and repeat transactions.
- No live checkout, payment, payout, withdrawal, deployment or production migration is enabled by this change.

## Stage 2 gate remaining after this slice

The rest of the evidence engine still needs trusted live settlement aggregation, complete source-backed cost coverage, independent transaction reconciliation, repeated real customer transactions and actual net-profit evidence. CI, migration and emulator checks must run against the final stacked head. Android API 29 and 35 are the final Stage 2 verification gate; iOS, Windows and macOS need separate platform verification.

## Commercial evidence aggregation

The daily net-profit report is a read-only owner-scoped aggregation over all posted journal lines in the selected UTC day and currency. It now includes separately posted delivery, acquisition, operating and tax-reserve categories rather than scanning only the customer settlement journal. Customer revenue is recognized only when the canonical Flutterwave payment is ledger-posted, the settlement allocation is independently verified and ledger-posted, the GSC order is accepted, and the append-only order event is backed by a consumed, unrevoked customer acceptance token bound to the matching delivered artifact.

The report deliberately returns `NOT_PROVEN` while full external-source coverage remains unverified. The presence or absence of journal rows is not proof that all bank, provider, invoice, refund, chargeback, acquisition, operating or tax sources have been supplied. No missing category is converted to zero. This keeps the $100/day target blocked until complete independent source reconciliation exists.

A PostgreSQL integration fixture exercises the customer → accepted delivery → provider settlement allocation → posted journal path and separately posted delivery, acquisition, operating and tax-reserve journal lines. It is a synthetic test fixture, not a real customer transaction or live earnings claim. The test asserts that the receipt is recognized only through the complete evidence chain while net profit remains `NOT_PROVEN` because source completeness is not yet established.

## Combined verification boundary

The code-level integration test does not simulate or claim a live provider settlement, real customer acceptance, or withdrawable funds. Production evidence must still be collected from genuine customer orders, actual delivery and acceptance, provider-confirmed live settlement, bank/merchant reconciliation, complete cost source coverage and repeated positive net earnings. iOS, Windows and macOS remain separate platform verification obligations.
