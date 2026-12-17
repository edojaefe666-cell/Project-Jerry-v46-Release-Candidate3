# S4.98 — Transaction-helper API and migration strategy

## Status and scope

This is a documentation-only API and migration design based on source at PR #135 head `1457dffe01c3b81fbee18370059af3df74e35cb3`.

No runtime code, schema, migration, production database, wallet, approval, journal, backup, deployment, credential or phone operation was changed. No tests are claimed.

## 1. Corrected source baseline

The source confirms these details:

- `src/db/index.ts` creates one shared node-postgres `Pool` and exports Drizzle `db = drizzle(pool, { schema })`.
- `runIdempotentWorkspaceCommand` in `src/db/users.ts` owns a Drizzle transaction, obtains the per-UID advisory transaction lock, upserts the user, checks `idempotency_keys`, updates `workspaces`, upserts all `ledger_transactions`, enqueues eligible events with `enqueueWalletJournalEvent(tx,...)`, and stores the idempotency response. This is already atomic for those writes with each other, but it does not acquire the shared STOP lease inside that transaction.
- `recordLedgerTransactionsForUser` owns a separate Drizzle transaction, upserts ledger rows and enqueues eligible outbox events in that same transaction. It first calls `getOrCreateUser` outside that transaction, so owner resolution is not part of the same transaction.
- `updateWorkspaceForUserAtomic` owns a Drizzle transaction and owner advisory lock, updates workspace and ledger rows, but its visible implementation does not enqueue journal outbox events.
- `enqueueWalletJournalEvent` explicitly supports either a Drizzle SQL executor or a pg query client. It inserts into the existing `wallet_journal_outbox` with `ON CONFLICT (user_id,event_key) DO NOTHING`.
- `acquireSharedExecutionLeaseInTransaction` currently accepts a PoolClient-like `query` interface and executes `SELECT * FROM public.jerry_acquire_execution_lease()`.
- The journal caller-transaction API accepts a `PoolClient`; it is not required inside the wallet state transaction if the existing outbox remains the journal side-effect boundary.

**Correction to broad wording in S4.97:** ledger and outbox persistence are already in the same transaction inside `runIdempotentWorkspaceCommand`. The missing atomic boundary is specifically that the STOP lease is outside that transaction; the separate `recordLedgerTransactionsForUser` path also resolves the owner outside its ledger/outbox transaction. Do not redesign already-atomic ledger/outbox behavior unnecessarily.

## 2. API choice: PoolClient-backed wallet transaction

Use a single checked-out `PoolClient` for the wallet route's protected transaction. This is the least ambiguous way to call the existing PoolClient STOP and audit primitives and the existing outbox helper without reaching into Drizzle internals.

Do not pass a Drizzle transaction object where a PoolClient is required. Do not assume `drizzle(client)` plus nested transactions preserve a caller's already-open transaction unless an explicit integration test proves the exact behavior.

### Proposed transaction owner

`withWalletMutationTransaction<T>(uid, work)`

Responsibilities:
- Validate and normalize UID before acquiring a connection.
- Acquire exactly one client from the existing runtime pool.
- `BEGIN`.
- Call `acquireSharedExecutionLeaseInTransaction(client)`.
- Acquire the existing per-owner advisory transaction lock with the same UID lock expression as current helpers.
- Invoke the caller with a narrowly typed transaction context containing that same client, owner UID, and resolved internal user ID.
- Commit only after the callback returns successfully.
- Roll back on any error, preserve the original error, and release the client exactly once in `finally`.
- Never invoke `withSharedExecutionLease`, acquire a second client, or call a global `db` from within the callback.

The helper should not perform network I/O, wait on external APIs, or perform expensive evidence downloads while the STOP row lock is held.

### Proposed transaction-scoped APIs

| API | Responsibility | Transaction owner |
|---|---|---|
| `resolveWalletOwnerInTransaction(ctx, uid, email)` | Upsert/resolve `users` and return internal ID using ctx.client | Caller |
| `readIdempotencyReceiptInTransaction(ctx, key, command)` | Lock/read existing owner-bound receipt; exact command returns stored response, mismatch conflicts | Caller |
| `saveWorkspaceInTransaction(ctx, state)` | Update the owner workspace using same client | Caller |
| `upsertWalletLedgerRowsInTransaction(ctx, rows)` | Preserve current ledger upsert semantics on same client | Caller |
| `enqueueWalletJournalEvent(ctx.client, userId, row)` | Reuse existing outbox helper and deterministic event key | Caller |
| `appendSharedSecurityAuditInTransaction(ctx.client,...)` | Reuse hash-linked audit helper where the operation requires it | Caller |
| `writeIdempotencyReceiptInTransaction(ctx, key, command, response)` | Persist exact response in existing `idempotency_keys` table | Caller |

The context should not expose `commit`, `rollback`, `release`, or a way to obtain another pool connection. Prefer a small type with `client: PoolClient`, `ownerUid`, and `userId`; do not create a second generic transaction framework.

### Idempotency order

1. Validate the request and derive the normalized command string before generating candidate transaction or approval IDs.
2. Begin transaction, acquire STOP lease, acquire owner advisory lock, resolve owner.
3. Read the existing idempotency receipt.
4. If key exists and command matches, return its stored response with no updater call, no generated identifiers and no state writes.
5. If key exists and command differs, return conflict.
6. Only if key is new, generate identifiers, compute state and response, then persist workspace, ledger, eligible outbox and receipt.
7. Commit once.

Keep the existing `idempotency_keys(user_id,key)` uniqueness contract and existing command/response representation. Do not add a new idempotency table, global command registry, or incompatible response shape.

## 3. Keep compatibility without duplicating persistence logic

The wallet routes should migrate to the new caller-transaction APIs one at a time. Existing non-wallet callers should retain their current exported helper signatures until their own migration is separately reviewed.

For shared persistence logic:
- Extract pure mapping/validation functions for `WalletTransaction` to ledger row values.
- Extract one SQL/transaction-aware ledger upsert implementation that can accept the existing Drizzle executor or PoolClient query adapter only if type-safe and tested.
- Do not leave two independently maintained copies of the ledger column mapping.
- Keep `enqueueWalletJournalEvent` as the single outbox insertion path.
- Keep the existing public journal/outbox worker path unchanged in this refactor.

The current `runIdempotentWorkspaceCommand` has useful atomic workspace+ledger+outbox+receipt semantics. The new wallet path should preserve those semantics while moving the STOP lease into the same transaction. It must not silently drop the ledger or outbox writes.

## 4. Migration strategy

### 4.1 No database migration for the helper refactor

The API/transaction-boundary refactor requires no schema change:
- `users`, `workspaces`, `ledger_transactions`, `idempotency_keys` and `wallet_journal_outbox` already exist.
- The STOP lease function already exists.
- The shared audit and caller-transaction journal primitives already exist.

Therefore S4.98 authorizes no new SQL migration and no migration manifest update. Do not create a placeholder migration merely to represent an application-code change.

### 4.2 Separate future generation migration

Only after the helper refactor and route conversions pass:
- Reconcile the actual migration inventory, manifest checksums and `drizzle/meta/_journal.json` against the repository tree and CI migration audit.
- Resolve the known duplicate numeric prefixes 0012 and 0013 as a migration-runner/manifest compatibility issue before selecting the next migration identity. Do not renumber already-applied migrations casually.
- Select the next unused, audited migration identifier based on the authoritative migration registry, not a guessed filename prefix.
- Add the immutable confirmation-generation tables as a separate migration with owner composite keys, append-only protections, exact source constraints and runtime least-privilege grants.
- Add migration tests on disposable PostgreSQL 16 and 17, fresh bootstrap and upgrade-from-current-schema paths, duplicate/replay tests, owner isolation, role privilege tests and rollback verification.
- Update the repository's required migration checksum manifest using the established tooling; verify checksum and migration audit on the exact PR head.
- Do not apply any migration to the user's Neon production database as part of this design.

### 4.3 Legacy data treatment

No automatic backfill from mutable workspace JSON or `ledger_transactions` into immutable generations. Existing records lack exact output index/script and full immutable verifier provenance. Preserve them as legacy/unverified history. A future read model may label them as historical snapshots, but must not fabricate a confirmation generation or settled sponsorship source.

## 5. Compatibility matrix

| Existing surface | Required compatibility |
|---|---|
| `runIdempotentWorkspaceCommand` | Existing callers keep behavior; wallet-specific caller-transaction variant has same replay response and conflict semantics. |
| `updateWorkspaceForUserAtomic` | Unchanged unless a later route migration explicitly requires it. |
| `recordLedgerTransactionsForUser` | Existing callers unchanged; future wallet use should avoid its separate owner-resolution connection and instead call the transaction-scoped upsert. |
| `ledger_transactions` | Same owner+tx_ref key and same upserted columns; no destructive rewrite or precision conversion in this stage. |
| `wallet_journal_outbox` | Same event key, unique key, payload compatibility, retry and claim-token behavior. |
| Journal worker | No new worker; existing journal idempotency and retry recovery preserved. |
| Workspace JSON | Existing merge/reset and preservation semantics unchanged. |
| Shared approvals | Wallet settlement approval remains distinct from sponsorship `financial_commitment`. |
| Emergency STOP | Same canonical row and epoch; lease must be acquired on the mutation client before owner lock and writes. |

## 6. Test plan for API acceptance

Use disposable PostgreSQL only.

1. Assert backend PID and transaction ID are identical for STOP lease, owner advisory lock, workspace write, ledger upsert, outbox insert, audit and idempotency receipt.
2. Prove transaction-scoped APIs never call global Drizzle `db`, `createPool`, `withSharedExecutionLease`, or a nested transaction.
3. Force failure after each persistence step and assert all workspace/ledger/outbox/audit/idempotency writes roll back.
4. Exact replay returns byte-equivalent stored response and original IDs; updater callback is not invoked.
5. Changed command on same owner/key conflicts without mutation.
6. Concurrent identical key requests create one transaction, one approval and one outbox event.
7. Different owners using the same textual key remain isolated.
8. STOP engagement before lease blocks all writes; STOP racing after lease waits for transaction completion.
9. Receiving-address snapshot or finality facts changed after preflight block the mutation.
10. Ledger upsert and outbox event keys remain identical to legacy expected results for pending, confirmed, reorged and reconfirmed examples.
11. Existing public helper regression suite, workspace merge/reset, journal idempotency, outbox stale claim/retry, tenant isolation, backup/restore and release checks remain green.
12. No migration is generated or applied by this API-only PR.

No tests have been run or claimed in this design stage.

## 7. Implementation gate

S4.98 is complete when the API contracts and no-migration decision are reviewed. Implementation should begin in a separate draft PR, starting with the transaction helper and disposable-database tests only. Do not convert production routes until those tests prove same-client STOP, lock order, idempotency and rollback.

This document does not authorize merging any draft PR, applying migrations, touching production data, deploying, purchasing paid services, changing credentials, operating the phone, releasing Emergency STOP or modifying the protected encrypted backup.
