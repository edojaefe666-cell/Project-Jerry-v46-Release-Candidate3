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

## Journal-generation compatibility (required adaptation)

The current `walletJournalPolicy.ts` builds the journal event identity from `journalCycle` and `verifiedBlockHash`. The older Phase 2.40B code clears block/finality fields on `reorg_pending` and `reorged`, and updates the block hash on re-mining. Copying that behavior would break the current journal generation identity or create a duplicate credit.

Therefore the port must:
- Preserve the original verified block hash/height, exact sats, receiving address and canonical fingerprint as the original settlement proof while the chain state is pending or reorged. Set `isVerifiedOnChain=false` when current finality is uncertain, but do not erase the original journal identity.
- Store the latest chain observation in `reconciliationEvidence` and `reconciliationObservedEvidenceFingerprint`; do not overwrite the original canonical proof merely because a transaction was re-mined into a different block.
- If the same settlement reappears and is final again before any reversal, restore `isVerifiedOnChain=true` while retaining the existing journal generation identity, so the outbox idempotency key does not create a duplicate credit.
- Only after the original journal generation has been reversed may an independently re-confirmed settlement increment `journalCycle` and establish a new verified block identity for the new credit generation.
- Keep the reversal event linked to the exact original posted journal entry. Add regression tests for pending → re-mined without duplicate credit, reorged → re-confirmed with exactly one new cycle, and duplicate/out-of-order observations.

Initial settlement recording now obtains exact `receivedSatoshis` from the transaction outputs and persists the single historical receiving address. Payments split across multiple configured receiving addresses are rejected until the evidence model explicitly supports multi-address output sets.

## Implementation sequence

- [x] Add typed reconciliation lifecycle/evidence fields to `WalletTransaction`.
- [x] Add corresponding PostgreSQL ledger columns and reconciliation lease table to Drizzle schema; exact satoshis use PostgreSQL `bigint` / Drizzle `bigint({ mode: 'number' })` so valid Bitcoin values cannot overflow 32-bit integers.
- [x] Add idempotent migration `0018_bitcoin_reconciliation_lifecycle.sql`.
- [x] Persist all reconciliation fields in the three existing workspace/ledger synchronization paths.
- [x] Add pure canonical fingerprint, eligibility, stale-evidence and reversal-candidate policies with unit tests.
- [x] Add a pure conservative lifecycle decision layer and 12 targeted test cases; execution of the new suite is still pending.
- [x] Add wallet journal identity regression tests for pending observation, exact-generation reversal and new-cycle reconfirmation.
- [x] Capture exact satoshis, the single historical receiving address and canonical/observed fingerprints at initial settlement verification; reject split-address payments until their proof model is explicit.
- [ ] Add PostgreSQL integration coverage proving workspace JSON and ledger columns remain identical through lifecycle transitions and rollback together on persistence failure.
- [x] Refactor the owner-requested `/api/wallet/commands/reconcile-tx` path to fetch transaction outputs, status and chain tip; verify exact historical satoshis/address; and apply the conservative lifecycle decisions through the existing idempotent workspace command and shared execution lease.
- [x] Use exact stored satoshis in the reconciliation output validator; do not convert the historical value back through a BTC floating-point amount.
- [x] Preserve the original financial status, original verified block and journal generation when the chain is temporarily missing/unconfirmed or an exact-output mismatch is flagged for manual reversal preflight. A disappearance/timeout is not an automatic reversal.
- [x] Reject stale observations if status, journal cycle, original block, exact amount/address, or canonical/observed fingerprint changed while external evidence was being collected.
- [x] Require the original posted journal generation to have a linked posted reversal before a reorged transaction can create a new journal cycle.
- [ ] Add an autonomous scheduled worker using the owner-scoped lease only after the endpoint and PostgreSQL integration tests pass.
- [ ] Add route-level and PostgreSQL-backed stale-evidence race, provider outage, missing-address, temporary-unconfirmed, exact-output-mismatch, re-mining and repeated-worker integration tests.
- [x] Add owner-scoped PostgreSQL lease acquisition, renewal/heartbeat and release helpers. They derive scope only from `JERRY_OWNER_UID`; missing owner configuration disables the lease, and no tenant enumeration is used.
- [x] Add seven lease unit test cases and include them in the release test command; execution is pending until a runner is available.
- [x] Add an opt-in PostgreSQL integration test for concurrent lease acquisition, expiry takeover, renewal after expiry and owner-safe release; execution is pending a disposable database-enabled CI run.
- [x] Extend the existing PostgreSQL journal integration test to verify that each confirmation generation is only considered reversed when its own posted reversal is linked by `reversal_of`; execution remains pending.
- [ ] Add a scheduled worker only after the service and integration tests are green.
- [ ] Run frozen install, TypeScript check, complete tests, PostgreSQL integration suite and Android CI.
- [ ] Reconcile this branch into the official release line only through the documented source-lineage process.

## Verification and safety status

- The original six pure policy tests and six settlement-proof tests passed locally under Node.js 22.16.0 before the lifecycle/lease additions. The lifecycle suite now contains 14 tests and the lease suite contains seven unit tests; an opt-in PostgreSQL lease concurrency test and additional journal-reversal integration assertions have been added. The settlement suite now also has three exact-satoshi tests. These additions are in the release test command but have **not yet been executed** because GitHub Actions fails before runner allocation. The route refactor and 64-bit migration have not yet passed a full TypeScript/build/integration run. Do not mark them passed until a real test run completes.
- GitHub Actions attempts on this branch failed before runner allocation and returned no steps/logs. They do not validate or invalidate the code.
- No PostgreSQL migration has been applied to a production database.
- No production service, wallet transfer, provider account, secret, or live financial state was accessed or changed.
- This port is not release-ready until all unchecked gates pass.
