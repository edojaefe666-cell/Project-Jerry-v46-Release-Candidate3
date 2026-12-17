# Sponsorship Pledge Transition — Database Boundary and Acceptance Contract

Status: design candidate only; not an implementation or authorization to accept a sponsorship.

## 1. Purpose and scope

This document defines the database boundary required for a future, owner-approved transition of one sponsorship submission from `pending` to `pledged`.

A pledge represents an approved commitment/obligation. It is not settled cash, realized revenue, a journal posting, or proof that money was received.

This stage does not authorize or implement sponsor contact, negotiation, offer acceptance outside Jerry, contract execution, delivery/performance, outgoing payment, wallet credit, settlement, journal posting, revenue recognition, or spending.

## 2. Existing constraints that must remain intact

- Migration 0028 creates owner-scoped pending submissions and currently constrains `status = 'pending'`.
- Migration 0029 grants `jerry_runtime` only `SELECT` and `INSERT` on `jerry_sponsorship_submissions`; it must not receive direct `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, or `TRIGGER` privileges.
- Submission idempotency is unique per owner and binds the canonical validated payload hash.
- Evidence is linked to a storage object belonging to the same internal owner.
- Migration 0030 makes an evidence content digest immutable. Legacy evidence with a NULL digest is not eligible for pledge transition until re-uploaded and verified.
- Financial approval consumption must use `consumeSharedApprovalInTransaction` on the same `PoolClient` as the domain mutation, with a shared Emergency STOP lease held by that transaction.
- Shared approval audit and hash-linked security audit must remain in the same transaction as the state transition.

No existing migration is to be rewritten. Additive migration(s) only.

## 3. Required pledge record

A successful transition must persist, at minimum:

- the original submission ID and owner;
- the exact consumed shared approval ID;
- the exact approval scope hash;
- the owner UID and actor UID that performed the transition;
- the transition timestamp;
- an immutable snapshot/hash of the terms and evidence identity used by the approval.

The submission's sponsor, amount, currency, purpose, terms and evidence reference are not editable as part of the transition. If any material term changes, the old approval is no longer valid; create a new pending submission and obtain a new approval.

The schema must make the approval ID unique for a pledge transition, and must prevent an approval from being associated with more than one submission.

## 4. Approval scope

The approval action is the existing `financial_commitment` action. Its exact canonical scope must bind:

- operation identifier `sponsorship_pledge`;
- submission ID and owner UID;
- sponsor/counterparty identity;
- exact decimal amount and ISO currency code;
- purpose;
- canonical terms hash;
- evidence object ID, owner-derived object key, byte size and verified SHA-256 digest;
- every material obligation Jerry is being asked to record;
- delivery/performance dates and other time-bound conditions;
- the exact owner-approved obligation description.

The approval must be same-owner, `approved`, unexpired under the existing TTL, unconsumed, unreserved, and match the recomputed canonical scope hash exactly.

The approval summary is descriptive only; it is not a substitute for scope binding.

### Currency rule

The current financial approval validator requires a positive USD limit. A non-USD sponsorship must remain pending unless a verified FX quote is available and its source, quote time, rate, base/quote currencies and converted amount are included in the immutable approval scope. Do not invent an exchange rate or silently treat the nominal amount as USD.

## 5. Evidence verification boundary

Evidence bytes must be downloaded and re-hashed before opening the database transaction. Do not hold the STOP row lock during network I/O.

Preflight must:

1. Resolve the authenticated owner's internal user ID.
2. Read the evidence metadata using an owner-scoped lookup.
3. Reject NULL/invalid digest, invalid size, wrong owner-derived object key, or missing evidence.
4. Use the existing server-side Neon GET signer and the bounded download verifier.
5. Confirm downloaded byte size and SHA-256 exactly match immutable metadata.

Then, inside the transaction, re-lock and re-read the submission and storage metadata and require the owner, submission status, evidence object ID, object key, digest and byte size to match the verified preflight snapshot. A mismatch aborts the transition. Never trust object keys, hashes, owners, or approval scopes supplied by the client.

## 6. Atomic transaction protocol

One service operation must use one checked-out PostgreSQL `PoolClient` and one transaction:

1. `BEGIN`.
2. Acquire `public.jerry_acquire_execution_lease()` on this same client. Missing or engaged STOP fails closed. The lease must remain held through commit/rollback.
3. Acquire the existing owner-scoped security/advisory lock in the established lock order.
4. Lock the target submission row `FOR UPDATE`; require same owner and `pending` status.
5. Re-read and compare the owner-bound evidence metadata to the verified preflight snapshot.
6. Recompute the canonical approval scope from database-authoritative submission/evidence data and server-validated obligation details.
7. Consume the exact approval with `consumeSharedApprovalInTransaction(client, approvalId, 'financial_commitment', ownerUid, expectedScope)`. Do not call the public wrapper for financial actions.
8. Invoke a narrowly privileged database transition function on this same client. It must verify the owner/submission binding, consumed approval identity, action, owner, and exact scope hash before changing state.
9. Append the shared hash-linked audit event with `appendSharedSecurityAuditInTransaction` on this same client. The event should record IDs and hashes, not duplicate sensitive evidence bytes.
10. `COMMIT`.

Any failure rolls back the submission transition, approval consumption, approval audit and security audit together. No network calls, sponsor contact, external side effects, payment or settlement occur after the transaction begins.

An exact idempotent retry may return the already pledged record only when submission ID, owner, approval ID and exact scope hash all match the committed transition. A different approval, changed scope, changed evidence, or conflicting retry must fail closed without a second audit or consumption.

## 7. Database enforcement and least privilege

The existing pending-only CHECK constraint must be replaced additively with a constrained lifecycle rule allowing only `pending` and `pledged`; no other status is introduced by this stage.

Do not grant `jerry_runtime` table-level or column-level UPDATE privileges.

Use a narrowly scoped `SECURITY DEFINER` transition function owned by the migration/schema owner, with a fixed safe `search_path`, fully qualified object references, strict input validation and explicit execute grants. It must:

- accept only a pending-to-pledged transition;
- verify the submission owner through the authoritative users/UID mapping;
- verify the referenced approval row is same-owner, action `financial_commitment`, approved, consumed in the current transaction, and has the exact scope hash;
- verify approval ID and submission ID are not already bound elsewhere;
- persist the approval/scope/actor/time binding atomically;
- reject all other transitions and attempts to alter pledge-binding fields after the transition.

The function must not become a generic status-update API. Runtime roles must not own the function, table, or relevant schema; must not inherit unsafe privileges; and must not be able to replace the function or disable its guard. Migration tests must verify effective privileges, not just direct ACL rows.

A trigger/constraint must make pledge-binding fields immutable after transition and reject direct lifecycle changes that do not satisfy the same invariant. If the function/trigger approach cannot prove those properties under the actual runtime role and migration owner, stop and revise the design rather than widening grants.

## 8. Audit and STOP semantics

The shared approval-consumed audit and the sponsorship-pledged hash-linked audit must be written in the same transaction as the pledge. A rollback must leave no consumed approval, pledged row or audit event.

The STOP lease is the canonical shared execution-control row lock. A concurrent STOP activation must serialize with the pledge transaction. If STOP wins first, the pledge fails. If the pledge owns the lease first, STOP waits until the bounded transaction commits or rolls back. No queued pledge is replayed automatically when STOP is later released.

Do not emit a second app-side STOP audit event; the existing database trigger owns that event.

## 9. Required tests before implementation is considered complete

### Database bootstrap and least privilege
- Fresh PostgreSQL 16 and 17 bootstrap.
- Existing-data and partial migration-history bootstrap.
- Runtime role can SELECT/INSERT only; UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER remain denied, including inherited-role paths.
- Runtime cannot directly update status or pledge-binding columns.
- Runtime cannot invoke or replace a generic transition primitive.

### Approval and scope
- Valid same-owner approved financial commitment succeeds once.
- Wrong owner, wrong action, pending/rejected, expired, consumed, reserved or missing approval fails.
- Any changed sponsor, amount, currency, purpose, terms, obligation, date, evidence ID, evidence digest, or scope hash fails.
- Outgoing-payment and Bitcoin approval validation regressions remain covered.
- Foreign currency without a verified FX quote remains pending.

### Evidence
- Wrong owner key, missing object, NULL legacy digest, changed downloaded bytes, byte-size mismatch, oversized response, redirect, timeout and storage failure all fail closed.
- Evidence metadata changed between preflight and transaction causes rollback.

### Atomicity, concurrency and STOP
- Approval consumption, approval audit, pledge row and security audit commit together.
- Injected failure at every write boundary rolls all of them back.
- Exact retry is idempotent; conflicting retry fails.
- Concurrent duplicate pledge attempts produce one transition and one consumption.
- STOP missing or engaged rejects; concurrent STOP serializes; rollback releases the lease.
- No sponsor contact, external action, journal posting, settlement, revenue recognition, wallet credit or spending is triggered.

## 10. Explicit non-goals and release gate

A `pledged` record is an owner-approved obligation record, not money received. Pending, pledged and settled must remain separate in every UI, report and reconciliation.

Settlement requires a separate later stage with a supported incoming-payment verification path, independently verified settlement evidence and a balanced immutable journal entry. The existing Bitcoin-specific settlement adapter does not establish fiat/bank settlement support.

This document is a design gate only. It does not authorize a pledge, legal contract, sponsor communication, financial obligation, payment, production migration, deployment, paid resource, phone operation, credential change, or Emergency STOP release. All implementation remains draft/unmerged until the design is reviewed, tested and explicitly approved for any later release action.
