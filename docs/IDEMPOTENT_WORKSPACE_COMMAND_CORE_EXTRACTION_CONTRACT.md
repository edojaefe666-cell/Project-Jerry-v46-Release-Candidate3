# S4.103 — Idempotent Workspace Command Core Extraction Contract

## Status and prerequisite

Source review at S4.102 head `e93bfd50e636eb95735d5b70442d26cff2c6f0d1`. PR #140's typecheck, PostgreSQL bootstrap, Jerry CI, CodeQL and Android jobs were in progress during this review. The Drizzle PoolClient adapter is not yet proven. Implementation must wait for exact-head CI and disposable PostgreSQL backend-PID/rollback evidence.

## Existing authoritative behavior

`runIdempotentWorkspaceCommand` in `src/db/users.ts` currently owns a Drizzle transaction and performs:
1. Per-UID transaction advisory lock.
2. Owner insert/update and internal user ID resolution.
3. Owner-scoped idempotency lookup by `(user_id, key)`.
4. Exact replay response when command matches; conflict when it differs.
5. Workspace read and updater invocation.
6. Workspace state upsert.
7. Upsert of every transaction in resulting workspace into `ledger_transactions`.
8. Eligible wallet journal outbox enqueue.
9. Idempotency response insert.
10. Return `{ replayed, response }`.

The ledger projection mapping is also repeated in other helpers. Do not broaden this stage into a general workspace rewrite.

## Target caller-transaction API

After adapter proof, add a narrow caller-owned variant conceptually:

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

Derive the exact executor type from installed Drizzle types; do not guess aliases or use `any`/unchecked casts. The executor must be backed by the exact PoolClient already holding BEGIN and the STOP lease.

The core:
- never opens/closes a transaction or acquires another connection;
- never resolves owner or reacquires the advisory lock;
- never calls network/provider services;
- looks up idempotency before invoking updater, preventing candidate ID generation on replay;
- uses supplied internal user ID for all owner-scoped work;
- preserves workspace, ledger and outbox semantics.

## Compatibility wrapper

Keep existing public `runIdempotentWorkspaceCommand(uid,email,key,command,updater)` behavior for all callers. Its wrapper retains transaction ownership, advisory lock and owner resolution, then delegates to the shared core with resolved user ID and transaction executor. Wallet path uses the same core through `drizzleForPoolClient(client)` after S4.102 proof.

Avoid double locking: wrapper or outer wallet transaction owns the owner lock, never the core.

## Wallet sequencing

Bitcoin verification/network reads occur before BEGIN. Then the wallet helper acquires STOP lease, owner lock and resolves owner; facade is constructed over same client; receiving-address set and verification snapshot are revalidated; shared idempotent core runs; updater generates IDs only for new commands; workspace, ledger projection, outbox and idempotency receipt commit together. Exact replay returns original response; changed command conflicts. No network I/O while STOP lock is held.

## Required tests

- Legacy wrapper behavior unchanged.
- Caller variant backend PID equals raw PoolClient PID.
- Caller rollback removes workspace, ledger, outbox and idempotency writes; commit persists all together.
- Exact replay does not invoke updater or generate IDs; changed command conflicts.
- Concurrent identical keys yield one mutation.
- Owner isolation and one canonical owner lock after STOP lease.
- STOP blocks before updater/writes and STOP races cannot commit after STOP obtains its lock.
- Injected failures roll back every write boundary.
- Address/finality snapshot drift rejects before persistence.
- Outbox identity/eligibility unchanged.
- Legacy/non-wallet callers unaffected.

Use disposable loopback PostgreSQL only; refuse production mode and remote database config; restore STOP state in finally.

## Deferred work

Do not modify `server.ts`, route behavior, ledger schema, confirmation-generation schema, migration manifest, settlement logic or journal posting yet. No migration is required for helper extraction.

## Explicit non-goals

No production DB operation, migration apply, wallet/approval/journal/settlement/revenue mutation, sponsor/provider contact, payment, deployment, credential access, paid resource, backup change or phone operation. No tests or adapter pass claimed.

## Exit criteria

Implementation starts only after PR #140 exact-head CI passes and opt-in PostgreSQL proves backend PID identity and outer rollback. Extracted core must pass compatibility and atomicity tests before wallet route migration.