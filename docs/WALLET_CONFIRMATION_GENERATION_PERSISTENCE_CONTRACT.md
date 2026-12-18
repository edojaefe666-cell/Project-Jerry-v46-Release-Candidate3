# S4.95 — Durable wallet confirmation-generation persistence contract

## Status and scope

Documentation-only source audit and persistence contract. Reviewed at the S4.94 base commit. This stage does not create a second wallet, settlement, journal, approval or outbox engine. It defines a minimal immutable evidence/provenance projection of the existing wallet transaction lifecycle, needed before sponsorship can safely reference a wallet confirmation generation.

No migration, runtime code, endpoint, DB row, wallet change, journal posting, approval, production DB operation, deployment, credential change or phone operation is performed.

## 1. Source findings

### 1.1 Current authority and persistence

- `JerryState.transactions` is the wallet transaction collection in `workspaces.state_json`.
- The legacy client merge policy preserves authoritative `transactions` from the server and ignores client-supplied replacements.
- The wallet income command uses `runIdempotentWorkspaceCommand` and an exact command string, while on-chain sync/reconciliation uses `updateWorkspaceForUserAtomic`.
- `ledger_transactions` is a per-owner mutable snapshot keyed by `(user_id, tx_ref)`. Its upsert updates the same row when a pending transaction becomes confirmed or reorged.
- The current `ledger_transactions` schema stores amount and fee as double precision, status, tx hash, confirmation depth and verified block height/hash. It does not store `journalCycle`, exact output index, scriptPubKey, output amount, address-set digest, transaction-response digest or verifier version.
- The `WalletTransaction` workspace object does carry optional `journalCycle`, `verifiedBlockHash` and `verifiedBlockHeight`. The durable ledger snapshot omits `journalCycle`.
- `wallet_journal_outbox` stores an event key, tx reference and full JSON payload, unique on `(user_id,event_key)`. The event key is derived from tx ID, event status and cycle/block identity. Claim status, claim token, attempts, errors and processed timestamp are mutable operational fields.
- The outbox worker posts through the existing wallet journal service. The journal idempotency key is generation-aware; journal posting and outbox finalization have a crash-recovery window handled by deterministic replay. The outbox does not store the resulting journal entry ID.
- The wallet journal builder converts the wallet transaction amount and fee into integer satoshis and creates journal lines. It receives the full wallet transaction payload from the outbox, not an immutable normalized generation record.

### 1.2 Consequences

1. `ledger_transactions` cannot be the generation authority: it is mutable, uses floating-point amount fields, and loses `journalCycle`.
2. Workspace JSON is not a safe immutable source for a sponsorship link. It is a current state document, not a normalized append-only chain of confirmation generations.
3. The outbox is a durable delivery queue, not a wallet confirmation ledger. Its mutable claim/retry state and absent journal-entry ID are intentional operational characteristics.
4. Outbox payload and deterministic journal key can help locate an existing journal posting, but they do not establish exact vout evidence or an independent trusted verifier attestation.
5. Existing migration history contains duplicate numeric prefixes (0012 and 0013). Any later migration must be added through the manifest and existing migration audit, not by assuming the next unused numeric prefix.

## 2. Design decision: minimal immutable generation projection

Add one append-only, owner-bound record per wallet confirmation generation. This is not a second wallet balance or transaction authority. The existing wallet command and reconciliation flow remains responsible for deciding the current transaction state; the projection captures the verified generation facts needed to correlate existing outbox and journal work later.

### 2.1 Proposed `wallet_confirmation_generations`

Minimum fields:

- `id uuid PRIMARY KEY`
- `user_id integer NOT NULL REFERENCES users(id)`
- `tx_ref text NOT NULL` (existing stable wallet transaction ID)
- `generation integer NOT NULL CHECK (generation >= 0)`
- `network_id text NOT NULL CHECK (network_id = 'bitcoin-mainnet')`
- `txid varchar(64) NOT NULL CHECK (txid ~ '^[0-9a-f]{64}$')`
- `confirmed_block_height bigint NOT NULL CHECK (confirmed_block_height > 0)`
- `confirmed_block_hash varchar(64) NOT NULL CHECK (confirmed_block_hash ~ '^[0-9a-f]{64}$')`
- `confirmation_depth integer NOT NULL CHECK (confirmation_depth >= 6)` (the existing wallet finality policy threshold; store the observed value)
- `amount_satoshis bigint NOT NULL CHECK (amount_satoshis > 0)`
- `fee_satoshis bigint NOT NULL CHECK (fee_satoshis >= 0)`
- `wallet_journal_idempotency_key text NOT NULL` (exact existing generation key)
- `address_set_sha256 varchar(64) NOT NULL`
- `transaction_details_sha256 varchar(64) NOT NULL`
- `verifier_version text NOT NULL`
- `verified_at timestamptz NOT NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`

Constraints:

- `UNIQUE(user_id, id)` for owner-composite references.
- `UNIQUE(user_id, tx_ref, generation)` prevents a generation number from being reused by one owner transaction.
- `UNIQUE(network_id, txid, confirmed_block_hash, generation)` is not sufficient alone for cross-owner chain identity; do not use it as a substitute for later global output uniqueness.
- A unique owner/generation/idempotency key constraint ensures one immutable generation maps to one deterministic existing wallet journal identity.
- No caller-supplied user ID. The trusted server command resolves owner UID to internal user ID.
- Append-only trigger rejects UPDATE/DELETE; runtime gets SELECT only. The trusted wallet persistence boundary inserts records; no direct runtime INSERT.
- The record is evidence/provenance, not a spendable balance, new wallet transaction, journal entry or revenue recognition.

Use integer satoshis calculated from the validated BTC decimal representation. Never multiply an imprecise floating-point amount and silently round; reject values that cannot be represented exactly in satoshis. Keep legacy double-precision columns unchanged for compatibility until a separately reviewed migration handles them.

### 2.2 Generation lifecycle events

Add a separate append-only `wallet_confirmation_generation_events` table:

- `id uuid PRIMARY KEY`
- `user_id integer NOT NULL`
- `generation_id uuid NOT NULL`
- `event_type text NOT NULL CHECK (event_type IN ('confirmed','reorged','reconfirmed','disputed'))`
- `event_key text NOT NULL`
- `observed_block_height bigint`, `observed_block_hash varchar(64)`, `observed_confirmation_depth integer`
- `source_event_key text NOT NULL` (the existing wallet outbox event key)
- `verifier_version text NOT NULL`
- `details_sha256 varchar(64) NOT NULL`
- `occurred_at timestamptz NOT NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`

Composite owner FK to generation; unique `(user_id,event_key)`. No update/delete. Event sequence determines lifecycle; the generation row itself never changes. A reorg event references the exact prior generation. A reconfirmation creates a new generation row and event, not an edit to the old row. Disputed evidence blocks automatic linking pending review.

### 2.3 Exact output remains a separate evidence layer

This generation projection intentionally does not pretend to persist selected `vout` data. S4.94's output evidence table remains a separate layer, linked to one generation with a composite owner FK.

A generation can exist while sponsorship exact-output eligibility remains false. Existing legacy transactions without output-level evidence must remain ineligible. Do not backfill a vout index, script, address or output value from an aggregate amount.

## 3. Atomic write path and integration with existing systems

The trusted wallet persistence path must append the generation record and generation event in the same PostgreSQL transaction that persists the authoritative wallet command result and enqueues the existing journal outbox event.

Expected write boundary for a newly confirmed generation:

1. Existing wallet verification/reconciliation obtains the authoritative transaction details and finality observation outside the DB transaction.
2. Validate Bitcoin Mainnet, txid, block identity, finality threshold, transaction amount and fee. Exact output-level evidence is a separate requirement before sponsorship eligibility.
3. Resolve the authenticated owner to `users.id` inside the transaction; acquire the existing per-owner serialization lock and shared Emergency STOP lease using the same client.
4. Persist/update the existing workspace wallet state and mutable `ledger_transactions` snapshot as today.
5. Insert the immutable generation row using the monotonic `journalCycle` and deterministic `getWalletJournalIdentity` / `getWalletJournalEventKey` identity. If the exact generation already exists, compare every immutable field and return it only for an exact match; mismatches are conflicts.
6. Insert the generation lifecycle event idempotently, keyed to the exact existing outbox event key.
7. Enqueue the existing `wallet_journal_outbox` event in the same transaction. Do not introduce another queue.
8. Commit all state, generation evidence and outbox admission together.

The actual existing source uses Drizzle transaction handles for workspace/ledger/outbox persistence. Any future implementation must prove the shared STOP lease is acquired on that same underlying transaction/client. A wrapper that holds a lease on a different client is not sufficient. Reconcile the lock order with current `pg_advisory_xact_lock(hashtext(uid))`, shared execution lease, wallet approval and outbox worker before coding; do not add a second owner-lock convention.

### Reorg and reconfirmation

- Reorg: append a reorg lifecycle event for the exact prior generation and enqueue the existing reorg outbox event. Do not overwrite the generation row or erase its original block evidence.
- Reconfirmation: only the existing policy-approved transition may increment `journalCycle`; append a new generation with the new block identity and a new confirmed event. Do not reuse the old generation idempotency key.
- Journal reversal/reconfirmation remains handled by the existing wallet journal service and journal idempotency rules. The generation projection only supplies stable references; it does not post or reverse journal entries.
- STOP prevents new financial mutation and outbox posting according to the existing shared execution control. STOP release must not automatically replay queued work.

## 4. Outbox and journal correlation

Keep the existing outbox semantics:

- `(user_id,event_key)` remains the queue idempotency key.
- `claim_token`, stale-claim recovery, retry/backoff and processed state remain operational mutable fields.
- The generation row stores the exact event key and journal idempotency key used by the existing wallet journal policy.
- After journal posting, a later reviewed enhancement may store a journal-entry reference in a separate immutable correlation row, or resolve it by the exact deterministic journal idempotency key and verify owner/status/reversal/lines in one transaction.
- Do not add `journal_entry_id` to mutable outbox payload as an authority shortcut; outbox processing remains at-least-once and the journal key is the existing idempotency boundary.
- Never post a second journal entry for sponsorship. The later source-reference function must link the already-posted wallet journal entry only after validating exact output eligibility and generation identity.

## 5. Idempotency, replay and legacy compatibility

- Reuse existing wallet command idempotency and outbox event-key policy. Do not add a second generic idempotency table.
- Generation idempotency is `(user_id, tx_ref, generation)` plus exact immutable-field comparison; event idempotency is `(user_id,event_key)`.
- A retry with identical generation facts is a no-op/replay. Same generation identity with different txid, block hash, amount, fee, address-set digest, verifier version or journal key is a hard integrity conflict.
- A duplicate outbox event must not create a duplicate generation or generation event.
- Legacy workspace and ledger rows remain readable. Do not manufacture missing generation numbers or exact-output facts from them.
- Backfill may create a clearly marked legacy aggregate snapshot only if the schema has an explicit non-eligible legacy provenance state and the migration can prove owner/txRef/event identity. It must never create exact output evidence, trusted verifier status or sponsorship eligibility.
- Encrypted PostgreSQL backups naturally include new tables after migration; verify restore with the existing backup workflow and preserve pre-migration encrypted backups. No backup rewrite or phone operation is part of this stage.

## 6. Security and test acceptance gates

A future implementation must include disposable PostgreSQL tests for:

1. Owner isolation and composite FK enforcement.
2. Exact generation insert and identical retry.
3. Same generation with changed block, amount, fee, digest, verifier or journal key rejected.
4. Concurrent duplicate generation and event insertions yield one immutable record.
5. Reorg appends event without mutating original generation.
6. Reconfirmation creates a new generation and journal key.
7. Legacy row without cycle/output evidence cannot become eligible through backfill.
8. Workspace, ledger snapshot, generation and outbox admission roll back together on injected failure.
9. STOP engaged blocks generation and outbox admission; STOP race is serialized on the same client.
10. Client workspace payload cannot insert/overwrite generation records.
11. Outbox retry/stale claim cannot alter immutable generation facts.
12. Existing outbox crash recovery and journal idempotency continue to pass.
13. PostgreSQL 16/17 bootstrap, manifest checksum, role ownership, effective privileges and no runtime UPDATE/DELETE/TRUNCATE.
14. Backup/restore round-trip preserves generation and lifecycle rows and their owner bindings.

No test is claimed to have run in this documentation-only stage.

## 7. Explicit blockers

- Exact output index/script/value and full receiving-address-set snapshot are not currently persisted by the verifier.
- The current `ledger_transactions` snapshot omits `journalCycle`; it is not an immutable generation record.
- The current wallet command's trusted verification and owner lock/STOP transaction boundary must be source-reviewed before implementing the same-client write.
- The external Bitcoin HTTPS response is not a provider-signed attestation or cryptographic inclusion proof. A digest records what Jerry observed; it does not independently prove chain truth.
- Sponsorship classification, account mapping, legal recipient and independent review remain separate gates.

## 8. Non-goals

This contract does not change wallet balance semantics, create a wallet/settlement/journal/outbox engine, create or consume approvals, post/reverse journal entries, recognize revenue, release restricted funds, contact sponsors/providers, transfer money, access credentials, change production DB/deployments, or operate the user's phone. It is a source-derived design proposal only.
