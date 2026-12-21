# Stage 2 Commercial Evidence Engine — customer delivery acceptance

This change adds a one-time, customer-held acceptance credential to Jerry's existing GSC commerce order lifecycle. It does not add another CRM, payment rail, ledger or payout system.

## Flow

1. The owner records delivery against an existing paid GSC order. The delivery event retains the exact durable deliverable reference.
2. The owner issues a customer acceptance link for that delivered order. Jerry generates 256 bits of random token material, stores only its SHA-256 digest, binds it to the exact delivery reference, and sets a bounded expiry (default seven days, maximum thirty days). Issuing a new link revokes any prior unconsumed link for that order.
3. The owner shares the returned one-time link with the customer through an independently approved channel. Jerry does not send outreach or customer messages.
4. The customer explicitly accepts through the public acceptance endpoint. The server hashes the presented token and atomically consumes it, transitions only the matching delivered order to accepted, and appends an immutable order event identifying the acceptance mechanism and bound deliverable.
5. Replays, expired/revoked tokens, wrong order states and missing acceptance fail closed.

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
