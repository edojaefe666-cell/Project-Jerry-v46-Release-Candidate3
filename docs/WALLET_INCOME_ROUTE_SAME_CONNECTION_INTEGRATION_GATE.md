# S4.100 — Wallet Income Route Same-Connection Integration Gate

## Status

Source-review gate only. The wallet income route is intentionally not migrated in this stage. The S4.99 transaction helper establishes a real PostgreSQL `PoolClient` boundary, but the current workspace persistence layer is built around a module-global Drizzle database instance. Calling those existing functions from the new helper callback would use a different connection and would not be protected by the helper's STOP row lock or transaction.

## Source facts reviewed

At the S4.99 head:

- `src/db/index.ts` creates a global `pg.Pool`, then exports `db = drizzle(pool, { schema })`.
- `src/db/users.ts` implements `runIdempotentWorkspaceCommand` with `db.transaction(async tx => ...)`. It owns its own Drizzle transaction and obtains a connection from the global pool.
- That helper performs the existing per-owner advisory lock, idempotency lookup, workspace read/update, ledger transaction upserts, wallet outbox enqueue and idempotency receipt insert in one transaction.
- `enqueueWalletJournalEvent` already accepts either a Drizzle transaction executor or a pg query client, so its persistence can remain on a caller-owned client.
- `src/db/executionControl.ts` exposes `acquireSharedExecutionLeaseInTransaction(client)`, which requires the actual pg `PoolClient`.
- `server.ts` `POST /api/wallet/commands/record-income` performs external Bitcoin verification before persistence, then calls `withSharedExecutionLease(() => runIdempotentWorkspaceCommand(...))`. The STOP lease and Drizzle transaction are therefore on different connections.
- The route currently creates candidate transaction and approval IDs before the idempotency lookup inside the command helper. Exact replay returns the stored response, but the candidate IDs are needlessly regenerated before that lookup.

## Required compatibility design

Do not call the existing global-Drizzle `runIdempotentWorkspaceCommand` inside `withWalletCommandTransaction`. Do not nest a new Drizzle transaction inside the helper and assume it shares the same client.

The next implementation must choose and prove one of these approaches before route migration:

1. **Transaction-scoped Drizzle adapter:** construct a Drizzle executor backed by the exact checked-out PoolClient, use its non-transaction query methods only inside the helper-owned transaction, and demonstrate connection identity in a disposable PostgreSQL test. Confirm exact installed Drizzle/node-postgres types and runtime support; do not hide incompatibility behind an unchecked cast.
2. **Caller-client SQL primitives:** factor the existing command algorithm into a client-accepting core that uses the same PoolClient for owner/advisory locking, idempotency lookup, workspace state, ledger upserts, outbox enqueue and idempotency receipt. Existing public Drizzle wrapper must retain behavior and delegate to a shared implementation only if that does not create a second source of serialization/merge truth.

The preferred result is a single authoritative implementation of workspace merge, ledger projection and outbox enqueue semantics. Avoid maintaining two subtly different serializers.

## S4.100 route contract

After the connection approach is proven:

1. Perform Bitcoin network requests and optional price lookup before opening the protected transaction. Never hold the STOP row lock over network I/O.
2. Capture a verification snapshot containing tx hash, amount, receiving-address-set digest and finality block identity.
3. Open the one-client wallet command transaction. Acquire STOP lease first, then owner lock.
4. Look up `(user_id, idempotency_key)` before generating any candidate transaction/approval IDs.
5. If the key exists, return the original stored response only when the command fingerprint matches; otherwise return conflict.
6. Revalidate the current receiving-address set and exact verification snapshot under the transaction.
7. Reject a transaction hash already recorded in that owner's workspace.
8. Generate transaction and approval IDs only for a new command; append pending settlement transaction and pending approval to the latest workspace.
9. Persist workspace, ledger projection, eligible outbox event and idempotency response on the same client and in the same transaction.
10. Commit before returning the 201/200 response. Rollback every write on failure.
11. Preserve current API response shape, status codes, BTC-only/Mainnet restrictions, separate pending approval and existing wallet journal outbox behavior.

## Required tests before route migration

- Exact replay returns byte-for-byte equivalent durable response and does not create new IDs, duplicate approvals, ledger rows or outbox events.
- Same key with changed payload returns conflict.
- Two concurrent identical submissions serialize and produce one durable transaction/approval.
- Two owners remain isolated.
- STOP engaged before entry blocks before workspace/ledger/outbox/idempotency writes.
- STOP transition races the in-flight command and cannot commit until the command transaction releases its shared lease.
- Injected failure after each persistence boundary rolls back workspace, ledger, outbox and idempotency together.
- Address-set or finality snapshot drift after network verification rejects the write.
- Existing legacy Drizzle wrapper tests remain green and existing callers retain semantics.
- Use only loopback disposable PostgreSQL, fail closed when DATABASE_URL is set, and restore original STOP state in finally.

## Explicit non-goals

No route/runtime migration, new schema or migration, database apply, wallet mutation, approval consumption, journal posting, wallet credit, revenue recognition, Bitcoin provider request, sponsor contact, payment, deployment, credential access, paid resource, backup change or phone operation. No CI/test pass is claimed by this design gate.

## Exit criteria

S4.100 is not complete until the connection adapter is proven against the installed dependency version, caller-client persistence passes the disposable PostgreSQL matrix, the route is migrated without semantic drift, and exact-head CI passes.