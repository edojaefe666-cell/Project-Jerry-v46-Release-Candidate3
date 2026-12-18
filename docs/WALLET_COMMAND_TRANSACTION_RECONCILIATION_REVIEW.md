# S4.96 — Wallet command transaction and reconciliation source review

## Status

Documentation-only source review at S4.95. This review maps the actual wallet income, owner settlement approval, chain reconciliation, workspace persistence, journal outbox and journal posting boundaries. It identifies what must change before S4.95's immutable generation projection can be implemented.

No runtime or migration change, wallet mutation, approval, journal posting, production database operation, deployment, credential change or phone operation was performed.

## 1. Route-by-route source findings

### 1.1 `POST /api/wallet/commands/record-income`

Observed sequence:

1. Authenticated request validates BTC, Bitcoin Mainnet, amount precision, counterparty, note, idempotency header and txid.
2. Creates a new workspace approval object (`kind: settlement`) and transaction ID before persistence.
3. Reads configured receiving addresses under `withSharedExecutionLease`; reserves external service quota.
4. Fetches Blockstream transaction details, status and tip using `dispatchWithSharedExecutionLease`. It checks the lease epoch after responses.
5. Validates the aggregate of outputs to configured receiving addresses, checks six-confirmation finality and optionally captures Coinbase USD reference valuation.
6. Builds a `pending_approval` wallet transaction with txid, block height/hash and approval ID.
7. Re-enters `withSharedExecutionLease`, then calls `runIdempotentWorkspaceCommand`. That helper opens its own Drizzle transaction, acquires the per-user advisory transaction lock, stores workspace JSON, upserts mutable ledger snapshots and stores the idempotency response.

Important consequences:

- The shared STOP lease and the workspace/idempotency transaction are separate DB transactions/connections. The outer lease serializes the request against STOP while the callback runs, but the STOP row lock is not part of the mutation transaction and cannot make the mutation plus audit one atomic unit.
- The settlement approval is a workspace JSON approval object, not a shared high-impact approval row. It is a separate wallet settlement approval flow and must not be silently substituted for sponsorship's `financial_commitment` approval.
- The command's idempotency key is stored by the existing `idempotency_keys` helper, but the new approval ID and transaction ID are generated before entering that helper. An exact replay returns the stored response; the code path still constructs fresh candidate identifiers before replay resolution. A future refactor must ensure replay never persists or exposes a newly generated candidate as the authoritative result.
- Exact output index, scriptPubKey, per-output amount, complete receiving-address-set digest and transaction-details digest are not persisted by this route.
- The route accepts aggregate output value. It is not eligible to create exact-output sponsorship evidence as currently written.

### 1.2 `POST /api/approvals/:id/decision`

Observed sequence for approving a settlement:

1. Performs a preflight read under `withSharedExecutionLease`.
2. Resolves the workspace approval and linked transaction from workspace JSON.
3. Refreshes Bitcoin finality outside the write transaction, using `dispatchWithSharedExecutionLease` and a later epoch-current check.
4. Creates a settlement snapshot from the transaction and validates that snapshot against the latest workspace state inside `runIdempotentWorkspaceCommand`.
5. Commits approval decision and transaction status change in the workspace/idempotency transaction, wrapped by a separate `withSharedExecutionLease`.

The snapshot comparison is a useful stale-data guard, but it is not an atomic chain observation. The external chain can change after the refresh; reconciliation remains necessary. The owner approval is a workspace approval, not a shared financial approval. The transaction becomes journal-eligible only when finality evidence and owner decision are both present.

### 1.3 `POST /api/wallet/commands/reconcile-tx`

Observed sequence:

1. Reads the transaction under a shared STOP lease and dispatches Blockstream status/tip requests with an epoch-fenced lease.
2. Computes finality and detects loss/change of a previously verified block.
3. Requires an idempotency key.
4. Wraps `runIdempotentWorkspaceCommand` in `withSharedExecutionLease`. The workspace transaction re-reads the transaction, checks the txid has not changed, evaluates the current workspace approval, and updates status, finality evidence and `journalCycle`.
5. Calls `ensureWalletTransactionJournaled` after the workspace/idempotency transaction has committed, while still inside the outer shared lease callback.

Consequences:

- The workspace mutation and journal posting are separate DB transactions. If journal posting fails, the reconciliation state may already be committed; the existing journal idempotency/outbox/retry design is relied on for recovery.
- The STOP lease remains held during the callback, but it is on a different connection from the workspace mutation and public journal wrapper.
- Reorg evidence is represented by changing the current workspace transaction status to `reorged`, preserving the prior verified block fields, then advancing `journalCycle` only after independently confirmed reconfirmation and existing owner approval. There is no normalized append-only generation history yet.
- The exact chain response and vout are not persisted as immutable evidence. The reconciliation endpoint refreshes status and tip, not full transaction outputs.

## 2. Persistence helper and lock boundaries

### 2.1 `runIdempotentWorkspaceCommand`

The helper owns a Drizzle transaction and does the following on that transaction:

- `pg_advisory_xact_lock(hashtext(uid))`;
- owner resolution/upsert;
- idempotency-key lookup and command equality check;
- workspace JSON read and updater execution;
- workspace write;
- per-transaction `ledger_transactions` upserts;
- idempotency response write.

It does not acquire the shared STOP lease inside that same transaction. Callers currently wrap it in `withSharedExecutionLease`, which acquires the STOP row lease using a separate PoolClient transaction.

### 2.2 `updateWorkspaceForUserAtomic`

This helper also owns a Drizzle transaction and per-user advisory lock, then updates workspace JSON and mutable ledger snapshot. It likewise does not acquire the shared STOP lease internally.

### 2.3 `enqueueWalletJournalEvent`

The enqueue helper accepts a caller-supplied Drizzle transaction or pg query client and inserts the existing outbox row using `ON CONFLICT (user_id,event_key) DO NOTHING`. This is the right composition point for a future generation record: generation row, lifecycle event, workspace/ledger update and outbox admission should all be written by one caller-owned transaction. Do not create another queue.

### 2.4 Outbox worker and journal

The outbox worker claims rows with its own PoolClient and claim token. For each claimed row it starts a transaction, locks and validates the claim, calls `ensureWalletTransactionJournaled`, and marks the outbox row processed. The worker's shared STOP lease is acquired through `withSharedExecutionLease` on another connection. The journal API was previously refactored to expose caller-transaction functions, but this outbox worker currently calls the public `ensureWalletTransactionJournaled` path; the journal entry and outbox finalization are therefore not a single transaction. Recovery depends on deterministic journal idempotency if the process fails after journal commit and before outbox finalization.

This is an existing crash-recovery pattern, not proof that the outbox and journal write are atomic.

## 3. Transaction-boundary verdict

| Operation | Workspace/ledger transaction | STOP lock same transaction? | Journal transaction | Generation history |
|---|---|---|---|---|
| Record income | `runIdempotentWorkspaceCommand` | No; outer lease uses another connection | Later outbox worker | None |
| Approve settlement | `runIdempotentWorkspaceCommand` | No; outer lease uses another connection | Later outbox worker | None |
| Reconcile transaction | `runIdempotentWorkspaceCommand` | No; outer lease uses another connection | Separate public journal call | Only mutable workspace `journalCycle` |
| Outbox delivery | Outbox claim/finalize transaction | No; outer lease uses another connection | Separate public journal call | None |

The current lease does serialize an admitted callback against STOP transitions while that callback is running. The identified defect is narrower and important: the STOP lock, workspace mutation, generation projection, shared audit and (where appropriate) journal operation do not all share one transaction. A crash/rollback cannot atomically cover all those records. Do not describe the current wrapper as if it were an atomic same-client STOP-fenced mutation.

## 4. Required S4.95 implementation architecture

Before adding immutable generations, introduce one transaction-aware wallet command boundary. Two viable technical approaches exist; select one after a focused implementation spike:

### Option A — pg PoolClient as the canonical financial transaction

- Refactor the workspace command and idempotency helpers to expose caller-transaction variants accepting the same `PoolClient`.
- Add transaction-scoped ledger snapshot and outbox enqueue helpers.
- Acquire `BEGIN`, then the shared STOP lease using `acquireSharedExecutionLeaseInTransaction(client)`, then the existing per-user advisory transaction lock on that same client.
- Resolve owner, read idempotency receipt, update workspace JSON, upsert ledger snapshot, insert immutable generation/event, enqueue existing outbox event and append the shared audit through the transaction-scoped helper.
- Commit once; rollback all state on error.
- Provide a Drizzle-compatible alternative only if it can prove that its transaction callback uses the exact same underlying connection and calls the SQL lease function inside that transaction.

### Option B — Drizzle transaction with SQL lease function on the same transaction

- Keep the Drizzle transaction API, but call `SELECT * FROM public.jerry_acquire_execution_lease()` through that exact Drizzle `tx.execute` before any mutation.
- Resolve and prove the same underlying transaction/client remains in use for every query and nested helper.
- Add transaction-aware journal APIs compatible with the Drizzle transaction if journal work must join this transaction. Do not call a helper that silently opens a new PoolClient.
- Avoid opening a nested `withSharedExecutionLease` or a second pool transaction inside the transaction callback.

Either option must preserve the existing per-user advisory lock and current unique idempotency semantics. The shared STOP lease should be acquired before the owner lock to match the established high-impact transaction ordering. Audit helper and approval lock order must be checked for deadlocks.

## 5. Approval, network and STOP sequence

Network calls must not be performed while holding a database transaction or STOP row lock.

Recommended sequence:

1. Authenticate and validate request; resolve an idempotency command fingerprint.
2. Read-only preflight obtains owner-bound transaction and receiving-address snapshot.
3. Dispatch external Bitcoin requests under the existing short STOP epoch fence; record response bytes/digests, exact output details and verifier version.
4. Confirm the STOP epoch remains current. If it changed or STOP is engaged, discard the observation for mutation purposes and return a blocked/retry result.
5. Begin the one DB transaction; acquire shared STOP lease on that same client; acquire owner advisory lock; re-read and compare all owner-bound transaction, address snapshot, approval and idempotency facts.
6. For owner settlement approval, require the exact existing workspace settlement approval and exact finality snapshot. Do not create or consume a second shared approval in parallel.
7. Persist the wallet state, immutable generation and append-only event, existing ledger snapshot and existing outbox event; audit the operation in the same transaction.
8. Commit. Outbox delivery remains an existing asynchronous process; it must independently acquire STOP protection before journal side effects.

For sponsorship pledge and accounting, the existing shared `financial_commitment` approval remains a separate, exact-scope owner authorization. It does not replace the wallet settlement approval and must not be consumed by this wallet command.

## 6. Generation-specific rules

- Initial final confirmation: create generation 0 (or the explicitly defined first-generation value) once the transaction reaches the existing owner-approved, six-confirmation journal-eligible state. Pending/unapproved observations do not create a final settlement generation.
- Reorg: append a reorg event against the exact prior generation. Do not edit/delete prior generation evidence.
- Reconfirmation: only after the existing generation policy confirms the previously reorged transaction and the existing owner approval remains valid, create the next generation and a new deterministic journal event key.
- If the owner approval is rejected, stale or missing, do not create a journal-eligible generation.
- A duplicate/replay with identical facts returns the original generation. Same generation identity with different txid, block, amount, fee, address digest, verifier or event/journal key is an integrity conflict.
- Existing workspace `journalCycle` and outbox event-key policy remain compatibility inputs. The new immutable generation projection is not allowed to invent or silently renumber old cycles.
- The generation record is provenance only. It does not itself credit a wallet, post a journal entry, settle a sponsorship, or recognize revenue.

## 7. Tests required before implementation is accepted

Use disposable PostgreSQL and existing test harnesses. Required tests:

1. STOP row lock and workspace mutation are proven to use the same transaction/client.
2. STOP racing with record-income, approval decision and reconciliation cannot commit a partial wallet/generation state.
3. Idempotent exact replay returns the same transaction ID, approval ID and generation; changed command on same key conflicts.
4. A simulated failure between workspace, ledger, generation, audit and outbox writes rolls all of them back.
5. Concurrent record-income requests for same txid cannot create duplicate generation/evidence or inconsistent approval objects.
6. Owner receiving-address changes between network preflight and commit block the write.
7. Settlement approval snapshot changed after network refresh blocks approval.
8. Reorg appends an event and preserves prior generation; reconfirmation creates a new generation only under existing approval policy.
9. Outbox retry, stale claim and crash after journal commit preserve one journal entry and one generation.
10. STOP blocks outbox posting and no automatic replay occurs after STOP release.
11. Existing workspace reset/merge, idempotency, ledger sync, journal outbox and encrypted backup/restore tests remain green.
12. PostgreSQL 16/17 migration bootstrap, tenant isolation, role privileges and append-only constraints pass.

No tests are claimed in this documentation-only review.

## 8. Explicit blockers and non-goals

Blocking findings:

- STOP lease and financial mutation are currently separate DB transactions/connections.
- Workspace transaction idempotency creates candidate approval/transaction IDs before replay lookup.
- Workspace settlement approval is distinct from shared sponsorship financial approval.
- Generation history is currently mutable workspace state; ledger snapshot omits generation cycle.
- Outbox journal delivery and finalization rely on idempotent crash recovery rather than one shared transaction.
- Exact vout/script evidence and trusted verification governance remain absent.

No code, migration, wallet/approval/journal mutation, sponsor communication, payment, production DB operation, deployment, credential or phone action was performed.
