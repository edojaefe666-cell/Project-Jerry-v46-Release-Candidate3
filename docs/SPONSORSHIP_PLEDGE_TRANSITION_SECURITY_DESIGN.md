# Sponsorship pledge transition — security design (S4.54)

## Status and scope

This document defines the next safe sponsorship lifecycle stage after pending-offer recording. It is a design-only checkpoint: it adds no schema, API, UI, approval, pledge, payment, journal posting, or financial side effect.

A pending submission is an offer received for review. It is not an accepted obligation, pledged funding, settled cash, or realized revenue. Only an explicit owner-approved transition may mark it pledged.

## Existing primitives to reuse

- `jerry_sponsorship_submissions` is owner-scoped and evidence-backed. Its current database constraint intentionally permits only `status='pending'`.
- `jerry_security_approvals` supports `financial_commitment`, immutable canonical `scope_json`/ `scope_hash`, owner decisions, expiry, reservation, consumption, and audit.
- `jerry_execution_control` and `jerry_acquire_execution_lease()` provide the canonical fail-closed Emergency STOP lease.
- `appendSharedSecurityAuditInTransaction(client, ...)` appends the shared hash-linked audit record in a caller-owned transaction.
- Existing approval audit and financial journal systems remain authoritative. Do not introduce a parallel approval, wallet, ledger, or audit engine.

## Required approval scope

A pledge approval must bind the exact submission terms, not a broad amount-only permission. The immutable approval scope should include:

- operation discriminator: `sponsorship_pledge`
- submission ID and owner identity
- sponsor/counterparty identity
- exact decimal amount string and ISO currency code
- purpose and canonical terms hash
- evidence object ID and evidence content hash/version where available
- any delivery, reporting, refund, exclusivity, or other material obligation fields
- expiry or performance dates, if present in the offer
- an explicit statement of the obligations Jerry is accepting

The scope hash must be recomputed by the existing approval canonicalizer and compared at transition time. Any material change requires a new approval. Do not allow the client to supply an arbitrary scope hash or status.

### Currency and amount handling

Sponsorship amount is stored as an exact decimal string and must never be converted through JavaScript floating-point arithmetic. The shared approval validator currently requires a positive `amountUsd` for financial actions and a `recipient`/ `destination` plus purpose. For an incoming sponsorship commitment, sponsor is a counterparty/source, not a payment recipient. Before implementing this flow, explicitly extend the existing validator for `financial_commitment` to model a sponsor/counterparty correctly without weakening outgoing-payment validation.

If the approval record requires a USD limit, derive it only from a verified FX quote with source and timestamp recorded in the immutable scope. If no trustworthy valuation is available, do not invent a USD value or create the financial approval; leave the submission pending.

## Atomic transition requirements

The transition must be one PostgreSQL transaction using one PoolClient:

1. `BEGIN`.
2. Acquire `public.jerry_acquire_execution_lease()` on that same client. Missing or engaged STOP must fail closed.
3. Acquire the existing owner security-state advisory lock in the same lock order used by the approval store.
4. Load and lock the pending submission by submission ID and authenticated owner.
5. Verify the exact evidence still belongs to the owner and is retained.
6. Verify the approval belongs to the same owner, has action `financial_commitment`, is approved, unexpired, unconsumed, unreserved, and its stored scope hash exactly matches the recomputed pledge scope.
7. Consume the approval and append the existing approval audit event using the same client.
8. Change the submission state to pledged and persist the approval ID, immutable approved scope/hash, actor and timestamp.
9. Append the shared hash-linked security audit event in the same transaction, including submission ID, approval ID, scope hash, evidence reference, and prior/new status.
10. `COMMIT`. On any error, `ROLLBACK`.

Do not call current public `consumeSharedApproval()` from inside this flow as-is: it opens and commits its own transaction using a module-level pool. That would split approval consumption from the sponsorship state change and STOP lease. Add a transaction-scoped approval primitive that accepts the caller's PoolClient and preserves the existing approval audit semantics. Keep the public helper as a wrapper if needed, so other callers are not broken.

Lock ordering must be documented and tested against existing approval and STOP paths to prevent deadlocks. Do not perform network calls, send messages, or trigger external actions before commit.

## Database invariants for the later implementation

- Only `pending -> pledged` is permitted in this stage.
- `pledged` must require a non-null, owner-matching, consumed `financial_commitment` approval ID and immutable scope hash.
- The transition must be guarded against direct runtime writes that bypass the service; use a constrained function/trigger or narrowly scoped privilege design.
- The runtime role must not gain unrestricted UPDATE/DELETE. If a narrowly scoped transition function is needed, make it SECURITY DEFINER with a fixed safe search_path, strict argument validation, owner checks, and an auditable execution boundary.
- Idempotency must bind the exact submission ID, approval ID, and scope hash. A replay with changed terms or another approval must fail with conflict.
- A submission may be pledged only once. Rejected, expired, consumed, or reserved approvals cannot be reused.
- Do not allow a client to set `status`, `approval_id`, `pledged_at`, or `scope_hash` directly.

## Tests required before the pledge stage can be called complete

- Valid owner approval permits exactly one pending-to-pledged transition.
- Wrong owner, wrong action, rejected, expired, consumed, reserved, missing, or mismatched-scope approval is rejected.
- A changed sponsor, amount, currency, purpose, terms, evidence, or material obligation invalidates the approval.
- STOP engaged/missing prevents the transition; a concurrent STOP serializes correctly with the transaction.
- Approval consumption, approval audit, pledge state, and shared audit all roll back together on any injected failure.
- Exact replay is idempotent and emits no duplicate transition/audit; altered replay is rejected.
- Runtime role cannot bypass the transition or directly change state.
- Existing outgoing-payment approval validation remains unchanged and regression-tested.
- No journal entry, wallet posting, settlement, revenue recognition, sponsor outreach, or spending occurs in the pledge stage.

## Later settlement and reporting boundary

Pledged is still not settled cash or realized revenue. Settlement must be a separate stage requiring supported, independently verified incoming payment evidence and a balanced journal posting with idempotency and STOP fencing. The current Bitcoin-specific settlement adapter does not establish support for fiat/bank sponsorship receipts.

Reporting must keep pending, pledged, and settled amounts separate. Only verified settled receipts may flow into realized revenue and P&L. Do not infer cash from a promise, pledge, invoice, or sponsor message.

## Explicit non-actions

This design does not authorize accepting any actual offer, signing a contract, contacting a sponsor, creating an obligation, receiving or moving funds, changing production data, deploying, provisioning paid resources, changing credentials, or operating the user's phone. Those remain subject to explicit owner approval at the relevant stage.
