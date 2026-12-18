# S4.97 — Wallet transaction refactor implementation sequence

## Decision

Use a caller-owned PostgreSQL `PoolClient` as the canonical transaction boundary for wallet financial mutations. The current Drizzle helpers may remain as compatibility wrappers, but the wallet path must call transaction-scoped primitives that demonstrably use the same underlying client.

This choice is grounded in existing primitives already implemented for:
- shared STOP acquisition: `acquireSharedExecutionLeaseInTransaction(client)`;
- journal posting and reversal: `postJournalEntryInTransaction(client, input)` and `reversePostedJournalEntryInTransaction(client, input)`;
- outbox insertion: `enqueueWalletJournalEvent(client, userId, transaction)`;
- shared approval consumption and shared audit transaction helpers.

Do not assume a Drizzle transaction callback can be combined with a separately acquired PoolClient. A short technical spike must prove the exact connection identity before choosing any Drizzle adapter.

## Scope and safety

This is an implementation plan, not implementation. No runtime code, migration, live wallet operation, approval, journal entry, financial record, production DB, deployment, paid resource, credential or phone was changed.

The work is split into independently reviewable steps. The first change must preserve existing behavior and add no generation tables. The immutable generation projection from S4.95 is a later, separate migration and feature step after the transaction refactor is proven.

## 1. Canonical transaction contract

A wallet financial mutation owns exactly one client and one transaction:

1. Obtain a PoolClient from the existing runtime pool.
2. Issue `BEGIN`.
3. Acquire `acquireSharedExecutionLeaseInTransaction(client)` on that client. Fail closed if STOP is engaged or the canonical control record cannot be read.
4. Acquire the existing per-owner advisory transaction lock using the established UID lock expression.
5. Resolve the owner row and all owner-scoped state using this client.
6. Resolve the idempotency key before generating any new transaction/approval identifiers or invoking a mutation callback.
7. Revalidate every mutable preflight fact (workspace transaction, approval, receiving-address digest, current transaction status and current cycle).
8. Apply the state transition and persist workspace JSON, ledger snapshot and existing outbox row on this same client.
9. Append the shared security audit on this same client for any operation that requires an audit record.
10. Commit once. On any error, rollback and release the client.

No protected write may use a global Drizzle `db`, a fresh `createPool().query`, a nested `withSharedExecutionLease`, or another helper that opens its own connection.

### Lock order

The required lock order is:

1. shared execution-control row via `jerry_acquire_execution_lease()`;
2. owner advisory transaction lock;
3. owner-scoped row locks and operation-specific approval/idempotency locks;
4. shared approval/audit chain locks in the order already used by their transaction-scoped helpers.

Before coding, compare the exact SQL lock order in `consumeSharedApprovalInTransaction`, `appendSharedSecurityAuditInTransaction`, and the journal helpers. If a helper's internal order differs, resolve the deadlock risk in a dedicated test before integration. Never acquire a second STOP lease inside the same transaction.

## 2. Minimal transaction-aware helper set

Add caller-transaction variants while retaining existing public wrappers for unrelated callers:

| Helper | Required behavior |
|---|---|
| `runIdempotentWorkspaceCommandInTransaction(client, ...)` | No BEGIN/COMMIT/ROLLBACK/release; checks idempotency before callback; returns stored response on exact replay; command mismatch conflicts. |
| `persistWorkspaceAndLedgerInTransaction(client, ...)` | Owner-scoped workspace write and existing ledger snapshot upserts on the supplied client only. |
| `enqueueWalletJournalEvent(client, ...)` | Reuse existing helper and event key; no duplicate queue. |
| `appendSharedSecurityAuditInTransaction(client, ...)` | Reuse existing hash-linked audit chain and same client. |
| `acquireSharedExecutionLeaseInTransaction(client)` | Reuse existing STOP primitive; no outer lease wrapper. |

The first helper may use Drizzle bound to the exact PoolClient only if a test proves that every operation uses that client. Otherwise implement the wallet transaction path with parameterized SQL and the existing schema definitions. Do not maintain two implementations with subtly different semantics.

The public `runIdempotentWorkspaceCommand` remains a wrapper that owns a client/transaction and delegates to the caller-transaction primitive. Existing callers retain their API and behavior.

## 3. Idempotency and identifier creation

The current route constructs candidate transaction and approval IDs before the idempotency helper discovers a replay. Refactor so:

- Request validation computes a canonical command fingerprint from owner, command type, normalized amount/asset/network, normalized txid, counterparty/purpose and relevant request semantics.
- Existing idempotency key is looked up under the owner lock before any candidate IDs are generated.
- Exact key + exact command returns the original stored response including original transaction ID and approval ID.
- Same key + changed command returns conflict.
- New IDs are generated only after a confirmed no-existing-key result, inside the same transaction.
- The idempotency response, workspace mutation, ledger snapshot and outbox event commit together.
- No new global idempotency framework or second command store is introduced.

If the existing idempotency table stores only command text and response JSON, retain that storage contract; canonicalization belongs in the command value or a narrowly reviewed extension. Do not store secrets or raw external provider responses in the idempotency record.

## 4. Route migration sequence

### Phase A — transaction primitives, no route behavior change

1. Add caller-owned PoolClient workspace/ledger transaction helpers.
2. Add caller-transaction idempotent command primitive.
3. Keep public helpers delegating through a single implementation.
4. Add tests proving client identity, rollback, idempotent replay, command mismatch and owner isolation.
5. Do not add the generation migration yet.

### Phase B — record-income route

1. Keep request validation and Blockstream calls outside DB transaction/STOP row lock.
2. During preflight, capture normalized txid, exact request amount, receiving-address-set digest and verifier response digest; do not treat a digest as independent chain proof.
3. Dispatch external requests using the existing short shared STOP epoch fence.
4. Start one PoolClient transaction; acquire STOP lease on that client; acquire owner lock.
5. Check idempotency before generating transaction/approval IDs.
6. Re-read receiving addresses and compare their digest with the preflight snapshot. If changed, abort and require a fresh verification.
7. Revalidate owner/workspace invariants; persist the pending-approval wallet transaction and workspace approval; persist ledger snapshot and existing outbox only if current eligibility rules require it.
8. Append the appropriate existing audit event only if the operation's established audit contract requires it; do not invent a duplicate event for STOP itself.
9. Commit once. Network failure or changed STOP epoch yields no durable mutation.

### Phase C — settlement approval decision

1. Preserve the current owner-only workspace settlement approval semantics; this is not sponsorship's shared `financial_commitment` approval.
2. Refresh chain status and tip outside the transaction.
3. Bind the refreshed observation to a snapshot containing transaction ID, txid, amount, network, receiving-address digest, approval ID, finality block height/hash and verifier version.
4. In one transaction, acquire STOP lease, owner lock, then re-read the approval and transaction and compare every snapshot field.
5. Apply the owner decision and wallet status update; persist workspace/ledger and audit as required.
6. Commit once. A changed snapshot, stale approval or STOP engagement aborts the entire mutation.

### Phase D — chain reconciliation and reorganisation

1. Read the owner transaction and dispatch chain status/tip requests outside the DB transaction under the existing short STOP epoch fence.
2. Start the canonical transaction, acquire STOP lease and owner lock.
3. Re-read transaction and approval; compare txid, status, verified block and journal cycle against the preflight snapshot.
4. Persist the reconciled workspace state and ledger snapshot on the same client.
5. Preserve existing outbox event keys and deterministic journal identity. Do not call the public journal wrapper while holding this transaction.
6. For the initial transaction-refactor patch, enqueue the existing outbox event atomically with the state transition. Let the existing worker post/reverse journal entries asynchronously with its own STOP fence and idempotency.
7. Commit. The worker's journal posting and outbox finalization remain crash-recoverable by deterministic journal idempotency; they need not be collapsed into the wallet-state transaction.

### Phase E — immutable confirmation generations (separate follow-on)

Only after Phases A–D pass:
- add the S4.95 generation and append-only event tables;
- write generation/event rows in the same transaction as the wallet state, ledger snapshot and outbox admission;
- bind each event to the existing outbox event key and current journal cycle;
- preserve all legacy rows as unverified historical state; do not fabricate generation 0 evidence from incomplete legacy snapshots;
- create a new generation only on a verified, approved confirmation/reconfirmation transition;
- append reorg/dispute events without mutating prior generation evidence.

## 5. Journal and outbox compatibility rules

- Keep the existing outbox event key policy and unique constraint.
- Keep the existing journal idempotency key format, including legacy fallback behavior.
- Keep the worker's claim-token fencing, stale-claim recovery, retry/backoff and STOP checks.
- Do not add a second worker, queue, wallet journal, journal table or idempotency store.
- Do not post the same incoming BTC twice. Before any future direct journal path, determine whether the existing outbox already owns that confirmation cycle.
- If future sponsorship source-reference creation needs atomicity with journal posting, use the caller-transaction journal API and exact same PoolClient; that is a distinct operation from the wallet state/outbox transaction.
- Persist the resulting journal entry ID only through a separately reviewed, owner-bound linkage design; do not infer it from an amount or txid alone.

## 6. Failure and replay semantics

| Failure point | Required result |
|---|---|
| STOP engaged before transaction lease | No mutation; return blocked response. |
| STOP races after lease acquired | STOP transition waits for transaction; admitted transaction commits or rolls back before STOP can complete. |
| Receiving address set changed since verification | Roll back; require fresh network verification. |
| Idempotency key exact replay | Return original IDs/response; no new IDs or writes. |
| Idempotency key command mismatch | Conflict; no mutation. |
| Failure after workspace write but before ledger/outbox/audit | Rollback all transaction writes. |
| Failure after commit but before HTTP response | Retry returns stored response and does not duplicate records. |
| Outbox worker fails before journal commit | Existing retry policy retries. |
| Worker crashes after journal commit before outbox finalization | Retry finds same journal idempotency key and finalizes without duplicate posting. |
| Reorg observed | Append immutable generation event in later generation phase; retain old evidence and schedule/reuse existing reversal event. |
| STOP released | Do not automatically replay queued work; existing explicit worker/recovery policy remains authoritative. |

## 7. Required acceptance tests

### Transaction identity and locking
1. Instrument test client/backend PID and prove STOP function, owner advisory lock, workspace write, ledger write, audit and outbox insert use one backend PID and transaction ID.
2. Verify no helper called by the transaction-scoped path invokes `createPool`, global `db`, `withSharedExecutionLease` or a nested transaction.
3. Race STOP against record-income, approval decision and reconciliation; assert no partial commit.
4. Test lock order under concurrent approval/audit operations and fail on deadlock/timeouts.

### Idempotency and data preservation
5. Exact replay returns byte-equivalent stable response and original IDs.
6. Same key/different normalized command conflicts.
7. Concurrent same-key requests create exactly one wallet transaction and one approval.
8. Existing historical workspace transactions, approvals, ledger rows and outbox rows remain unchanged by helper refactor.
9. Public wrapper behavior and unrelated callers remain compatible.

### Reconciliation and recovery
10. Address-set change between preflight and commit blocks mutation.
11. Finality snapshot drift blocks approval/reconciliation.
12. Reorg and reconfirmation preserve prior block/generation evidence and reuse existing journal identity rules.
13. Crash after journal commit before outbox finalization produces one journal entry on retry.
14. STOP blocks outbox posting; release does not cause implicit financial replay.

### Platform and release
15. Disposable PostgreSQL 16 and 17 migration/bootstrap and integration suites pass.
16. Existing tenant isolation, journal, approval, outbox, encrypted backup/restore and Android 10 emulator checks pass.
17. Verify no new paid services, secrets, production DB changes or deploy workflow.
18. Confirm physical Infinix install remains a separate, unverified operational item; emulator CI is not proof of device install.

## 8. Rollout and rollback plan

- Land the transaction primitives behind no new feature flag only after they preserve existing helper behavior and pass all tests.
- Convert one route at a time: record-income, then settlement decision, then reconciliation.
- Keep generation schema and writes disabled until all three route conversions and outbox regression tests pass.
- Do not deploy or run production migrations under this plan.
- If a route conversion fails, revert only that route's adapter to the prior wrapper while retaining tested transaction primitives if safe; never drop or rewrite existing wallet/ledger/outbox data.
- Do not delete or backfill legacy workspace, ledger, idempotency, journal or outbox rows.
- Before any future production rollout, require explicit owner approval, reviewed migration manifest/checksum, verified encrypted backup and restore evidence, exact-head CI, readiness checks and separate deployment authorization.

## 9. Exit criteria

S4.97 is a design complete only. Implementation may begin as a new stage after this contract is reviewed. It does not authorize merging any draft PR, applying migrations, deploying, changing production data, touching credentials, or operating the user's phone.
