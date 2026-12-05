# Phase 2.40B — Reconciliation Lifecycle Port Plan

**Status:** persistence foundation in progress; automatic reconciliation is not implemented by this change set.  
**Target base:** `reconcile/jerry-owner-only-auth` (PR #2, draft).  
**Working branch:** `reconcile/phase2-40b-lifecycle-persistence`.  
**Source reference:** Dropbox `/PROJECT_JERRY_MASTER_ARCHIVES/Project-Jerry-Reconciled-Phase2.40B.zip`.  
**Integration rule:** adapt the historical work; do not copy its old server or journal implementation over the current one.

## Current architecture to preserve

The current canonical branch already has:
- Owner UID enforcement and production fail-closed auth in PR #2.
- Shared execution control and an owner emergency-stop boundary.
- PostgreSQL workspace mutation transactions and per-owner advisory locking.
- Double-entry journal posting, idempotent journal generations, wallet journal outbox and worker recovery.
- Current wallet transaction `journalCycle` semantics.

The Phase 2.40B archive predates the current journal/outbox design. Its reconciliation code must not replace `financialReconciliation.ts`, bypass the shared execution stop, write to the legacy ledger separately, or create journal credits outside the existing outbox.

## Historical capability gaps confirmed

The current PR #2 branch has chain status reconciliation and six-confirmation checks, but it does not yet persist:
- exact verified satoshis;
- the historical receiving address that received those satoshis;
- canonical and observed evidence fingerprints;
- an independent `finalized | reorg_pending | reorged` lifecycle;
- pending-since and structured reconciliation evidence;
- a PostgreSQL reconciliation lease.

Its current reconciliation endpoint can mark a transaction `reorged` when finality is lost, without the richer conservative state/evidence lifecycle in Phase 2.40B.

## Port design and invariants

1. **Exact proof:** persist exact integer satoshis and the historical receiving address at initial settlement verification. Never reconstruct canonical satoshis from a floating-point BTC amount or substitute the owner's current address for missing historical proof.
2. **Canonical fingerprint:** SHA-256 binds Bitcoin Mainnet, transaction hash, historical receiving address, exact satoshis, block hash and block height. Keep the canonical baseline fingerprint separate from the latest observed-chain fingerprint.
3. **Stale-result protection:** capture the canonical fingerprint before external Blockstream calls; after the calls, compare against the current authoritative workspace transaction under the existing owner transaction lock. Do not apply a stale observation.
4. **Provider uncertainty:** API outage, timeout, malformed response, missing historical address or missing canonical satoshi proof is `verification_unavailable`. It must not change financial state or trigger a reversal.
5. **Temporary chain instability:** temporary unconfirmation or disappearance moves the chain lifecycle to `reorg_pending` while preserving the existing financial credit. A timeout/disappearance alone must not automatically reverse funds. The later Phase 2.39 safety note explicitly rejects automatic reversal based solely on disappearance or timeout; it supersedes an earlier 24-hour grace-period note.
6. **Reversal evidence:** a verified exact-output mismatch is the automatic reversal evidence path. Preflight the complete affected set and available authoritative balance/reserve before mutating. Already-reorged entries are excluded to prevent double reversal.
7. **Journal integrity:** all workspace and ledger changes go through the current atomic persistence path. The existing outbox must enqueue eligible journal events in the same transaction. A reversal must target the exact original posted journal generation. A later independent reconfirmation increments `journalCycle` and creates a new, idempotent credit generation only after the reversal is recorded.
8. **Owner-only scheduling:** the scheduled worker must operate only for the configured `JERRY_OWNER_UID`; do not enumerate and reconcile every UID in a multi-tenant database. Missing owner configuration means no scheduled run.
9. **Lease and stop:** use a PostgreSQL lease with heartbeat so only one instance runs the scheduled sweep. All state-changing financial reconciliation must respect the shared execution-control/emergency-stop boundary; never create a side door around the stop.
10. **No external execution:** reconciliation only observes the public Bitcoin chain and updates internal evidence/ledger state. It does not sign, broadcast or send Bitcoin.

## Implementation sequence

- [x] Add typed reconciliation lifecycle/evidence fields to `WalletTransaction`.
- [x] Add corresponding PostgreSQL ledger columns and reconciliation lease table to Drizzle schema.
- [x] Add idempotent migration `0018_bitcoin_reconciliation_lifecycle.sql`.
- [x] Persist all reconciliation fields in the three existing workspace/ledger synchronization paths.
- [x] Add pure canonical fingerprint, eligibility, stale-evidence and reversal-candidate policies with unit tests.
- [ ] Add PostgreSQL integration coverage proving workspace JSON and ledger columns remain identical through lifecycle transitions and rollback together on persistence failure.
- [ ] Capture exact sats/address/fingerprint during initial settlement verification.
- [ ] Port the chain evidence collector and lifecycle state machine into a dedicated service, adapted to current shared authorization/stop and outbox.
- [ ] Add stale-evidence race, provider outage, missing-address, temporary-unconfirmed, exact-output-mismatch, re-mining and repeated-worker tests.
- [ ] Add owner-scoped PostgreSQL lease acquisition, heartbeat, loss handling and release; no global all-users sweep.
- [ ] Add a scheduled worker only after the service and integration tests are green.
- [ ] Run frozen install, TypeScript check, complete tests, PostgreSQL integration suite and Android CI.
- [ ] Reconcile this branch into the official release line only through the documented source-lineage process.

## Verification and safety status

- The six pure policy tests passed locally under Node.js 22.16.0 with TypeScript type stripping (6 passed, 0 failed).
- GitHub Actions attempts on this branch failed before runner allocation and returned no steps/logs. They do not validate or invalidate the code.
- No PostgreSQL migration has been applied to a production database.
- No production service, wallet transfer, provider account, secret, or live financial state was accessed or changed.
- This port is not release-ready until all unchecked gates pass.
