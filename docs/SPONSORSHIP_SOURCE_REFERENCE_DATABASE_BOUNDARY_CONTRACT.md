# S4.94 — Sponsorship output evidence and journal source-reference database boundary

## Status

Design contract only, based on source review at S4.93. This document specifies the database invariants and narrow transition boundary required before a migration or runtime implementation is considered. It does not assert that the current schema or live database already provides these objects or guarantees.

## 1. Existing schema facts and hard gaps

The current schema provides:

- `jerry_sponsorship_submissions`, owner-bound to `users`, with pending/pledged lifecycle and immutable pledge approval, terms and evidence digests.
- `storage_objects` with composite owner identity and immutable `content_sha256`.
- `journal_entries` with `UNIQUE(user_id,idempotency_key)`, `UNIQUE(user_id,id)`, posted/draft state, immutable posted entries and unique reversal target.
- `journal_lines` with owner-composite foreign keys, integer atomic units, asset-specific lines and append-only behavior.
- Shared STOP execution lease and append-only hash-linked shared security audit.
- Runtime restrictions on sponsorship submission mutation and shared-audit mutation.

Critical gaps for the proposed linkage:

1. The current wallet transaction is held in application workspace JSON, not a normalized owner-bound durable wallet-receipt table. The DB cannot independently prove that a caller-supplied wallet transaction ID, cycle, block identity and amount came from the authoritative wallet transaction.
2. Current Bitcoin validation aggregates all configured receiving outputs and does not persist a selected vout or script. S4.93's single-output eligibility gate is not implemented.
3. Wallet outbox does not persist the resulting journal entry ID. A deterministic journal key can resolve the posted entry, but only if the exact wallet transaction generation is independently bound.
4. Existing journal account codes are wallet settlement accounts, not an approved sponsorship classification/account mapping.
5. Existing Bitcoin verification uses Blockstream HTTPS responses; a database digest does not turn that response into a provider signature or proof of inclusion.

Therefore, **do not implement the final source-reference function against the current workspace JSON alone**. A trusted, durable, owner-bound wallet confirmation-generation record is a prerequisite. The narrow function can enforce relational consistency and immutability, but cannot independently validate external chain truth.

## 2. Proposed normalized schema

Use separate immutable evidence and linkage records. Do not place client-authored sponsorship status or authoritative financial totals in workspace JSON.

### 2.1 `jerry_sponsorship_bitcoin_output_evidence`

One row per verified exact Bitcoin output candidate.

Required columns:

- `id uuid PRIMARY KEY`
- `owner_user_id integer NOT NULL`
- `submission_id text NOT NULL`
- `evidence_object_id text NOT NULL`
- `network_id text NOT NULL CHECK (network_id = 'bitcoin-mainnet')`
- `txid varchar(64) NOT NULL CHECK (txid ~ '^[0-9a-f]{64}$')`
- `vout_index integer NOT NULL CHECK (vout_index >= 0)`
- `receiving_address text NOT NULL`
- `script_pubkey_hex text NOT NULL` (canonical lowercase even-length hex)
- `script_pubkey_sha256 varchar(64) NOT NULL`
- `amount_satoshis bigint NOT NULL CHECK (amount_satoshis > 0)`
- `wallet_transaction_id text NOT NULL`
- `wallet_journal_cycle integer NOT NULL CHECK (wallet_journal_cycle >= 0)`
- `wallet_confirmation_block_height bigint NOT NULL CHECK (wallet_confirmation_block_height > 0)`
- `wallet_confirmation_block_hash varchar(64) NOT NULL`
- `wallet_journal_idempotency_key text NOT NULL`
- `receiving_address_set_sha256 varchar(64) NOT NULL`
- `transaction_details_sha256 varchar(64) NOT NULL`
- `verifier_version text NOT NULL`
- `verified_at timestamptz NOT NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`

Constraints:

- `UNIQUE(network_id, txid, vout_index)` globally prevents one output being attributed twice, independent of owner or request idempotency key.
- `UNIQUE(owner_user_id, id)` supports composite owner FKs.
- Composite FK `(submission_id, owner_user_id)` to the sponsorship submission's unique owner/id key.
- Composite FK `(evidence_object_id, owner_user_id)` to `storage_objects(id,user_id)`.
- Composite FK `(wallet_receipt_generation_id, owner_user_id)` to the durable wallet receipt-generation table described below.
- A DB trigger rejects UPDATE and DELETE; no runtime INSERT/UPDATE/DELETE grants. Inserts occur only through the controlled transition function.
- The record captures exact output identity and verification provenance. It is not itself a settlement, wallet credit, journal posting or revenue-recognition record.

### 2.2 Required durable wallet receipt-generation prerequisite

Before the output-evidence table can be treated as owner-verifiable, add a normalized immutable wallet receipt-generation record, e.g. `jerry_wallet_receipt_generations`, with:

- owner user ID and stable wallet transaction ID;
- Bitcoin Mainnet txid, journal cycle, confirmed block height/hash;
- authoritative wallet transaction amount in integer satoshis;
- durable deterministic journal idempotency key;
- exact-output eligibility metadata or a reference to the verified output evidence;
- state for confirmed, reorged and reconfirmed generations;
- unique owner/transaction/cycle and owner/journal-key identities;
- immutable generation rows plus append-only reorg/reconfirmation events.

This table must be populated by the trusted wallet verification/reconciliation path in the same durable command boundary as the authoritative wallet transaction/outbox event, or by a separately reviewed transactionally safe migration from existing workspace state. Do not infer it from an untrusted API payload or create it from the sponsorship linker. Existing legacy wallet records without exact output evidence remain ineligible for automatic sponsorship linkage.

This is a prerequisite, not an approved implementation in this stage. Exact event producer, compatibility migration, and outbox transaction design need their own source review and tests.

### 2.3 `jerry_sponsorship_journal_source_refs`

One immutable row links one verified output leg to one existing posted journal entry.

Required columns:

- `id uuid PRIMARY KEY`
- `owner_user_id integer NOT NULL`
- `submission_id text NOT NULL`
- `output_evidence_id uuid NOT NULL`
- `wallet_receipt_generation_id uuid NOT NULL`
- `journal_entry_id bigint NOT NULL`
- `journal_idempotency_key text NOT NULL`
- `asset text NOT NULL CHECK (asset = 'BTC')`
- `network_id text NOT NULL CHECK (network_id = 'bitcoin-mainnet')`
- `amount_atomic_units bigint NOT NULL CHECK (amount_atomic_units > 0)`
- `pledge_approval_id text NOT NULL`
- `pledge_scope_hash varchar(64) NOT NULL`
- `pledge_terms_hash varchar(64) NOT NULL`
- `classification_policy_id uuid NOT NULL` and `classification_policy_digest varchar(64) NOT NULL` only after the separately approved classification registry exists;
- `account_mapping_digest varchar(64) NOT NULL` only after a qualified mapping is approved;
- `idempotency_key varchar(128) NOT NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`

Constraints:

- Composite owner FKs to submission, evidence, wallet receipt generation and `journal_entries(user_id,id)`.
- `UNIQUE(output_evidence_id)`, `UNIQUE(network_id, txid, vout_index)` via a durable unique reference to evidence, `UNIQUE(owner_user_id, idempotency_key)`, and `UNIQUE(owner_user_id, journal_entry_id)` for the initial one-output/one-existing-entry contract.
- Check `asset = 'BTC'`, network and exact amount.
- FK to a journal entry is not enough: the transition function must verify `status='posted'`, `reversal_of IS NULL`, exact owner, exact deterministic idempotency key and exact journal-line totals.
- Runtime has SELECT only. No direct INSERT/UPDATE/DELETE. The narrow SECURITY DEFINER function inserts the row.
- UPDATE/DELETE/TRUNCATE are rejected by trigger and privileges; corrections use separate append-only lifecycle events.

The policy and mapping columns remain blockers until the classification registry and qualified approval process are implemented. Do not use a placeholder or default classification digest to bypass that gate. The source-reference record may be staged as provenance-only in a future reviewed design, but must not cause recognition or restricted-balance release until policy approval is present.

### 2.4 `jerry_sponsorship_settlement_lifecycle_events`

Append-only owner-bound events for `settled_linked`, `reorged_or_reversed`, `disputed_or_ambiguous`, and later reinstatement/reconfirmation states.

Each event binds source-ref ID, owner, event type, exact wallet generation, exact original/reversal journal entry IDs, evidence digest, actor, approval reference when required, idempotency key and timestamp. Unique owner/idempotency key. No updates/deletes. A reorg event must reference the exact wallet reversal entry; it must not create another reversal.

## 3. Narrow database transition function

Proposed signature:

`public.jerry_link_sponsorship_output_to_wallet_journal(p_submission_id text, p_output_evidence_id uuid, p_wallet_receipt_generation_id uuid, p_journal_entry_id bigint, p_idempotency_key text, p_actor_uid text)`

It returns the immutable source-reference row. It must not accept caller-supplied owner ID, amount, asset, txid, vout, status, pledge approval scope, journal key or classification outcome as authoritative facts. Those are re-read from bound rows.

### Function requirements

- `LANGUAGE plpgsql SECURITY DEFINER`, fixed `search_path = pg_catalog, public`; fully qualify every object.
- Owned by a dedicated NOLOGIN sponsorship-transition owner (or the reviewed table-owner role) that is not a runtime member, not superuser, not BYPASSRLS and has only necessary SELECT/INSERT rights.
- Revoke all function rights from PUBLIC; grant EXECUTE only to `jerry_runtime`. Runtime receives no direct INSERT/UPDATE/DELETE on protected tables.
- Database guard triggers reject direct mutation except when `current_user` is the trusted function owner; trigger must still enforce immutable-row and legal-transition invariants.
- Resolve authenticated actor UID against `users`; require actor to equal the owner UID. Derive owner_user_id from the submission; never trust a caller-supplied owner.
- Acquire the shared `jerry_acquire_execution_lease()` at the beginning of the transaction before taking domain-row locks. Caller and function must operate in the same transaction. The caller should acquire the same lease on the same PoolClient before approval/audit operations; the function's acquisition is a defense-in-depth recheck.
- Lock submission, pledge approval, evidence, wallet receipt generation and journal entry in a documented consistent order. Reuse existing lock order; avoid acquiring approval/audit advisory locks after domain locks if that conflicts with the established approval flow.
- Require submission status `pledged`; exact owner, pledge approval, scope, terms and evidence digest must match.
- Require output evidence owner/submission/evidence-object binding; exact network, txid/vout, script digest, satoshi amount, verifier version and finality snapshot.
- Require wallet generation owner, transaction ID, cycle, txid, block height/hash, integer satoshi amount and deterministic journal key to equal the evidence row. Require generation state still final/confirmed and not reorged.
- Require exactly one matching configured receiving output as recorded by the trusted verifier. The database can validate the immutable attestation row and its digest bindings; it cannot independently prove the external Bitcoin chain from a digest alone.
- Require journal entry owner and ID, posted status, no reversal-of value, exact expected idempotency key derived from the wallet generation, and no posted reversal targeting it.
- Aggregate journal lines by asset/account and require the exact BTC satoshi debit/credit mapping. Reject unexpected BTC lines, zero/multiple lines if the approved mapping requires a single account pair, and any imbalance. Do not infer a qualified sponsorship accounting classification from the wallet account names.
- Require one output-evidence row and one journal source reference only. Exact replay returns the original row only if every immutable binding matches; same idempotency key or output with changed owner/submission/evidence/generation/journal/amount is a conflict.
- Insert the immutable source-reference row, append the shared hash-linked security audit through the existing transaction-scoped helper, and append lifecycle event if the state transition requires one, all on the caller's same PoolClient and transaction.
- No network I/O, storage download, FX quote, chain query, wallet posting, journal posting or external side effect inside the function.
- On any validation, uniqueness or audit failure, raise an error and roll back the source-reference and lifecycle writes. Existing wallet journal/outbox records remain untouched.

### Transaction owner and audit ownership caveat

The existing pledge function is owned by the sponsorship table owner and calls the shared execution lease. The shared security audit tables have a separate dedicated NOLOGIN owner. Do not transfer audit ownership or grant runtime broad privileges to make a new function work. The new transition owner needs only the narrowly required SELECT/INSERT capabilities through existing supported helper patterns. A migration must prove the ownership graph, role memberships, direct/inherited privileges and function ACLs, including no PUBLIC EXECUTE and no runtime ownership/BYPASSRLS.

## 4. Atomicity, ordering and idempotency

The service must use one PoolClient:

1. `BEGIN`.
2. Acquire shared STOP lease on this client.
3. Resolve owner and lock the pledged submission.
4. Revalidate durable wallet generation, evidence, journal entry and exact approval/classification prerequisites.
5. Consume any required fresh shared approval through the transaction-scoped approval primitive, with exact scope; do not create a second approval system.
6. Call the narrow database transition function on the same client.
7. Append shared security audit on this same client (or have the function append it exactly once; never duplicate it).
8. `COMMIT`; rollback on any failure.

Choose one audit writer. If the SECURITY DEFINER function appends the audit, the application service must not append a duplicate event. If the application appends it, the function must verify the expected same-transaction audit event as the pledge function does. The chosen pattern must be tested for rollback and audit-chain continuity.

Lock order must be documented against `consumeSharedApprovalInTransaction`, `appendSharedSecurityAuditInTransaction`, `jerry_acquire_execution_lease()` and journal posting. Do not introduce a deadlock by acquiring submission/journal locks before a lock that another flow takes first.

The deterministic source-reference identity must be derived from immutable owner/submission/output/generation/journal binding. Exact replay returns the same row; mismatched replay is a hard conflict. A journal posting is never created by this transition.

## 5. Lifecycle and revenue boundary

A source-reference row proves provenance linkage only. It does not itself make the receipt realized revenue.

- Pending/pledged/chain-confirmed-but-unjournaled: excluded from settled cash, wallet balance and realized revenue.
- Settled-linked: only after exact journal reference is committed and the independently approved classification policy authorizes its treatment.
- Restricted grant: liability/restricted-fund accounting remains separate; no automatic spendable balance.
- Reorg/reversal: append event referencing exact existing reversal; revenue recognition must be corrected only through approved linked accounting reversal/correction.
- Disputed/ambiguous: freeze automatic recognition and require owner review.
- In-kind, reimbursement, conditional award, repayable support, equity-linked or service/advertising sponsorship: require their own qualified classification and accounting mapping; BTC receipt provenance does not choose classification.

No classification or account mapping is selected by this contract.

## 6. Migration and security acceptance gates

A future migration must:

- Add the durable wallet receipt-generation prerequisite before enabling the source-reference function.
- Create owner-composite unique keys and FKs; validate all FK targets and delete restrictions.
- Create the exact-output evidence, source-reference and append-only lifecycle tables with global output uniqueness.
- Add table-owner/transition-owner roles and prove NOLOGIN/no elevated attributes/no runtime membership.
- Grant runtime SELECT only and EXECUTE only on the narrow function; explicitly deny direct table mutation and function PUBLIC access.
- Add immutable update/delete/truncate guards and test bypass resistance.
- Use a migration manifest checksum and audit the exact migration order/parent checksums. Do not assume an ordinal migration prefix is unused; this repo has duplicate 0012 and 0013 prefixes.
- Verify function owner, fixed search path, effective privileges, inherited memberships, table/sequence ACLs and RLS/tenant isolation in PostgreSQL 16 and 17 bootstrap tests.
- Verify STOP lease behavior, transaction rollback, audit append-only/hash continuity, uniqueness races, lock ordering and exact replay under concurrent requests.
- Verify journal line/account mapping against actual schema and wallet journal builder; do not assume a particular pair of accounts without inspecting the live migration/source contract.
- Include a disposable-DB test proving no cross-owner linkage, no cross-owner journal reference, no direct mutation, no duplicate output use, no draft/reversed/wrong-generation journal link and no source-reference write when STOP is engaged.

## 7. Explicit blockers and non-goals

Blocking prerequisites:
1. Durable owner-bound wallet confirmation-generation record; current workspace JSON alone is insufficient.
2. Exact-output verifier and persisted vout/script evidence; current aggregate verifier is insufficient.
3. Trusted verification-source governance; HTTPS response digest is not provider signature or chain proof.
4. Existing wallet journal entry with deterministic generation identity and verified line mapping.
5. Approved sponsorship classification/account mapping before any revenue recognition.
6. Qualified reviewer and policy activation lifecycle before enabling policy-bound accounting.

This stage is design-only. No migration, schema, role, grant, function, endpoint, service, evidence row, source-reference row, wallet transaction, approval, journal posting, accounting classification, revenue recognition, sponsor/provider contact, payment, production DB operation, deployment, credential change or phone operation is performed or authorized.
