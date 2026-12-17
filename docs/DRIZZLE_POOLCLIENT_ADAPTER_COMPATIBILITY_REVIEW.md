# S4.101 — Drizzle Caller-Client Adapter Compatibility Review

## Scope and evidence

This is a source/lockfile compatibility review, not an implementation or runtime proof.

At base commit `0e7c359c58b8ca8bc20ce583bf85288c1e0d50e0`:

- `package.json` declares `drizzle-orm: ^0.45.4`, `pg: ^8.23.1`.
- `bun.lock` records the dependency declarations; the repository does not commit `node_modules`.
- `src/db/index.ts` creates a shared `pg.Pool` and exports `db = drizzle(pool, { schema })`.
- The S4.99 helper checks out a `PoolClient` and explicitly owns BEGIN/COMMIT/ROLLBACK.
- `runIdempotentWorkspaceCommand` currently calls `db.transaction(...) `, which obtains its own connection from the global pool.
- The command transaction body already expresses the desired sequence through Drizzle query builders. `enqueueWalletJournalEvent` accepts a Drizzle executor with `execute`, or a pg client with `query`.

## Adapter candidate

The smallest candidate is to construct a second Drizzle database facade over the exact checked-out `PoolClient`:

```ts
const clientDb = drizzle(client, { schema });
```

All protected Drizzle query-builder calls would use `clientDb` directly, without calling `clientDb.transaction()`. The outer `withWalletCommandTransaction` remains the sole owner of transaction lifecycle and already holds the shared STOP row lock on that same client.

The adapter must be created from the supplied client, never from the module-global pool. It must not call `connect()`, `release()`, `BEGIN`, `COMMIT` or `ROLLBACK`. The client remains owned by the outer helper.

This is a candidate based on the node-postgres Drizzle API shape; the exact `PoolClient` type assignability and runtime behavior for the locked dependency version have not been compiled or exercised in this environment. Do not add an unchecked cast to make it appear proven.

## Required proof before adoption

A focused implementation spike must:

1. Import the exact installed Drizzle and pg types under the lockfile-resolved dependency versions.
2. Compile `drizzle(client, { schema })` with a `PoolClient` without `any` or unsafe casts. If it does not compile, use a narrowly typed, reviewed adapter only if the runtime API contract is independently verified.
3. Query `SELECT pg_backend_pid()` through both the raw PoolClient and the Drizzle facade and assert identical backend PID.
4. Begin the outer transaction through the PoolClient, write a disposable fixture through Drizzle, roll back through the PoolClient, and prove the row is absent through a separate pool query.
5. Prove no nested BEGIN/COMMIT is emitted by the Drizzle facade; transaction ownership stays exclusively with the outer helper.
6. Exercise `enqueueWalletJournalEvent(clientDb, userId, transaction)` and verify the outbox row rolls back with the same outer transaction.
7. Run under loopback disposable PostgreSQL only, with production/remote database guardrails.
8. Run typecheck, focused tests, full CI and exact-head workflow checks.

## Command-core refactor after adapter proof

Extract the body of `runIdempotentWorkspaceCommand` into one shared executor-based core. Keep its current public API as a compatibility wrapper using the existing Drizzle transaction callback. Add a caller-owned variant that receives the Drizzle facade backed by the caller's PoolClient and internal owner ID.

The core must preserve, in order:

- owner-scoped advisory lock and owner resolution;
- idempotency lookup before generating candidate IDs;
- exact replay response and command mismatch conflict;
- workspace existence and state read;
- updater/merge behavior;
- workspace upsert;
- ledger projection upserts;
- eligible wallet journal outbox enqueue;
- idempotency response insert.

Do not duplicate workspace serialization or ledger mapping in a second implementation. The caller-owned variant must not start or end a transaction. Existing callers must retain their public behavior.

## Important implementation issue

S4.99 currently acquires the STOP lease, owner advisory lock and resolves the owner before invoking the callback. The current command helper itself also obtains the owner lock and resolves the user. The extraction must avoid taking a second advisory lock or changing lock order. Define one canonical order and pass the resolved `userId`/lock ownership into the core. Any helper that re-resolves the owner must be removed from the protected path.

## Exit gate

No wallet route migration until:
- PoolClient Drizzle facade compiles without unsafe casts;
- backend PID identity and rollback tests pass;
- outbox writes share the outer transaction;
- single-source command core preserves legacy behavior;
- exact-head CI passes.

## Explicit non-goals

No runtime code, route change, migration, production DB query/change, wallet mutation, approval, journal posting, settlement, revenue recognition, provider request, sponsor communication, payment, deployment, credentials, paid resource, backup or phone operation. No tests are claimed by this review.