# S4.103 — Idempotent Workspace Command Core Extraction Contract

## Status and prerequisite

This contract is based on source inspection at S4.102 head `e93bfd50e636eb95735d5b70442d26cff2c6f0d1`. PR #140's typecheck, PostgreSQL bootstrap, Jerry CI, CodeQL and Android jobs were still in progress at the time of this review. Therefore the Drizzle PoolClient adapter is not yet considered proven. This document defines the extraction only; implementation must wait for the adapter's exact-head CI and disposable-PostgreSQL backend-PID/rollback evidence.

## Existing authoritative behavior

`runIdempotentWorkspaceCommand` in `src/db/users.ts` currently owns a Drizzle transaction and performs:

1. Per-UID transaction advisory lock.
2. Owner insert/update and internal user ID resolution.
3. Owner-scoped idempotency lookup by `(user_id, key)`.
4. Exact replay response when command matches; conflict when command differs.
5. Current workspace read and updater invocation.
6. Workspace state upsert.
7. Upsert of every transaction in the resulting workspace into `ledger_transactions`.
8. Eligible wallet journal outbox enqueue for resulting transactions.
9. Idempotency response insert.
10. Return of `{ replayed, response }`.

The same ledger projection mapping is repeated in `updateWorkspaceForUserAtomic` and `recordLedgerTransactionsForUser`. Do not broaden this stage into a general workspace persistence rewrite; only extract the exact command path needed for wallet income.

## Target API shape

After adapter proof, add a caller-transaction variant with a narrow explicit contract, conceptually:

```ts
runIdempotentWorkspaceCommandInTransaction<T extends object>(
  executor: WalletCommandDrizzleExecutor,
  input: {
    userId: number;
    key: string;
    command: string;
    updater: (state: JerryState) => { state: JerryState; response: T } | Promise<{ state: JerryState; response: T }>;
  },
): Promise<{ replayed: boolean; response: T }>
```

The exact exported executor type must be derived from the installed Drizzle types and compile without `any` or unchecked casts. Do not guess a generic Drizzle type alias. The executor is a query facade backed by the exact PoolClient already holding BEGIN and the STOP lease.

The caller-transaction function:
- never opens or closes a transaction;
- never acquires another connection;
- never resolves the owner or reacquires the advisory lock;
- never calls network/provider services;
- performs idempotency lookup before invoking the updater, so the updater does not generate IDs for replays;
- uses the supplied internal user ID for all owner-scoped reads/writes;
- preserves existing workspace, ledger and outbox serialization semantics.

## Compatibility wrapper

Keep the existing public `runIdempotentWorkspaceCommand(uid,email,key,command,updater)` signature and behavior for all existing callers.

Its wrapper should retain transaction ownership and the existing advisory lock and owner resolution, then delegate to the shared transaction-scoped command core with the resolved user ID and transaction executor. The caller-owned wallet path should use the same core through `drizzleForPoolClient(client)` after S4.102's connection proof passes.

Avoid double locking: the wrapper or outer wallet transaction owns the owner lock, not the core. Document that ownership in function names/types/comments and test it.

## Wallet command sequencing

The wallet route must perform Bitcoin verification and other external reads before BEGIN. Then:

1. `withWalletCommandTransaction` acquires STOP lease on one PoolClient.
2. The helper acquires the per-owner lock and resolves owner ID.
3. Construct Drizzle facade over that exact PoolClient.
4. Revalidate receiving-address set and verified chain snapshot.
5. Call the transaction-scoped idempotent core.
6. Updater creates transaction/approval IDs only for a genuinely new command.
7. Workspace, ledger projection, wallet outbox and idempotency response commit together.
8. Return original response for exact replay; changed command remains conflict.

Any stale verification snapshot must abort before writes. No external network call may occur while STOP row lock is held.

## Required test matrix

- Legacy wrapper remains behaviorally compatible and passes its existing tests.
- Caller-owned variant executes on the same backend PID as raw PoolClient.
- The caller's rollback removes workspace, ledger, outbox and idempotency writes.
- The caller's commit persists all four together.
- Exact replay does not invoke updater or create new IDs.
- Changed command under same key conflicts.
- Concurrent identical keys produce one mutation.
- Different owners cannot read or replay each other's keys.
- Owner lock is acquired once, in canonical order after STOP lease.
- STOP blocks before updater or writes.
- STOP racing an in-flight transaction waits for lease release; no post-STOP commit.
- Injected failure at each write boundary rolls back all writes.
- Address-set and finality snapshot drift rejects before persistence.
- Outbox event identity and eligibility remain unchanged.
- Legacy callers and non-wallet workspace operations remain unaffected.

All DB tests must use disposable loopback PostgreSQL, refuse production mode and remote database configuration, and restore STOP state in finally.

## Deferred work

Do not yet modify `server.ts`, route behavior, ledger schema, wallet confirmation-generation schema, migration manifest, settlement logic or journal posting. No migration is required for this helper extraction.

## Explicit non-goals

No production DB operation, migration apply, wallet mutation, approval consumption, journal posting, settlement, revenue recognition, sponsor/provider contact, payment, deployment, credential access, paid resource, backup change or phone operation. No test or adapter pass is claimed by this contract.

## Exit criteria

S4.103 implementation may begin only after PR #140 exact-head CI passes and the opt-in PostgreSQL adapter test proves same backend PID and outer rollback. The extracted command core must then pass the full compatibility and atomicity matrix before the wallet route changes.