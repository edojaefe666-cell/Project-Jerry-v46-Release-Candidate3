# S4.88 — Source-Reference / Journal Compatibility Review

## 1. Status and scope

Source-level review of S4.87 against the repository's actual journal schema and posting implementation at base commit `893e3beb0d229d81f9e72c1420f67c2bb9f7a769`. This is a documentation-only review. It does not query a live database catalog, execute SQL, create a migration, or prove deployed role grants.

Reviewed:
- `drizzle/0004_double_entry_journal.sql`
- `drizzle/0005_journal_posting_engine.sql`
- `src/db/journal.ts`
- `drizzle/0028_pending_sponsorship_submissions.sql`
- `drizzle/0029_sponsorship_runtime_permissions_and_idempotency.sql`
- `drizzle/0031_sponsorship_pledge_transition.sql`
- S4.87 source-reference design.

## 2. Confirmed compatibility

### 2.1 Owner-bound journal relationship is supportable

`journal_entries` has both `UNIQUE (user_id, id)` and `UNIQUE (user_id, idempotency_key)`. A future source-reference table can therefore use a composite owner-bound foreign key `(owner_user_id, journal_entry_id) REFERENCES journal_entries(user_id, id)`, rather than an application-only ownership check.

The sponsorship submission already has an internal owner key and an owner-bound composite evidence FK. Migration 0031 adds pledge binding fields and a narrow SECURITY DEFINER transition function. These are useful patterns to reuse, not reasons to introduce another ownership or approval system.

### 2.2 Journal amounts are line-level and asset-specific

`journal_lines` stores `asset`, `debit_units` and `credit_units` as integer BIGINT values. Journal accounts are also asset-specific, and the posting trigger requires each line's asset to match its tenant-owned account. A posted entry is checked for debit/credit equality separately for every asset.

Consequently, a journal entry is not a single-asset amount record. It may contain lines for multiple assets, provided each asset balances independently. The source reference cannot safely assert that one `received_amount_atomic` equals the whole journal entry. It must reconcile a specific settlement asset and amount to the designated asset-specific journal lines or to a separately defined posting allocation.

### 2.3 Posted journal entries are immutable; corrections are separate

The journal permits only a draft-to-posted transition. Posted entries cannot be updated or deleted; journal lines cannot be updated or deleted. Reversals are new entries linked through `reversal_of`, and the schema enforces at most one reversal per original entry. The source-reference relation must preserve the original reference and represent subsequent reversal/refund/dispute events separately.

### 2.4 Caller-owned transaction primitive now exists

`postJournalEntryInTransaction(client, input)` acquires the shared STOP lease and writes through the caller's PoolClient without managing BEGIN/COMMIT. This enables journal posting, source-reference insertion and shared audit append to share one transaction, provided every operation uses that exact client. The public wrapper is unsuitable for an atomic multi-record workflow because it owns and commits its own transaction.

## 3. Required corrections to S4.87

### P0 — Define asset-specific reconciliation, not entry-total equality

S4.87's one-settlement-leg-to-one-journal-entry cardinality is not sufficient to reconcile multi-asset journal entries. The journal schema allows multiple asset groups in one entry. Before implementation, choose and enforce one of these explicit contracts:

1. **Single-asset entry contract (preferred for initial release):** each settlement leg posts to a journal entry containing lines for exactly one asset. Enforce that invariant in the posting path or source-reference database boundary; require the settlement asset and amount to reconcile exactly to the approved designated receipt account lines. Fees/withholding in another asset must be a separate, independently identified leg and posting.
2. **Allocation contract:** introduce immutable per-asset/per-component allocation rows that map a settlement leg's gross, net, fees and withholding to specific journal-line groups. Every allocation must reconcile exactly, and each asset must balance independently. This is more expressive but materially more complex.

Do not silently sum across assets, infer an FX rate, or compare a receipt amount to a mixed-asset entry total. A market quote is not a journal allocation.

### P0 — Enforce posted/non-reversal status at the database boundary

The composite FK proves owner and entry identity, but cannot prove that the referenced entry is posted or is not itself a reversal. The source-reference insertion boundary must lock and inspect the journal entry and enforce:
- `status = 'posted'`;
- `reversal_of IS NULL` for the canonical settlement posting;
- required source-specific idempotency key and exact posting digest;
- required asset-specific line reconciliation.

A trigger or narrow SECURITY DEFINER function must enforce these conditions against direct SQL as well as the service path. Do not rely on a prior application SELECT. The function should be owned by the migration/table-owner principal, use a fixed safe search_path, revoke PUBLIC execution, grant only the narrow runtime entry point, and fail migration if owner/privilege assumptions are not met.

### P0 — Prevent direct runtime fabrication of references

Migration 0029 demonstrates that PostgreSQL grants are additive and that `jerry_runtime` receives only SELECT/INSERT on the pending-submission table, with explicit checks against inherited UPDATE/DELETE/TRUNCATE and related privileges. Migration 0031 uses a table-owner-owned SECURITY DEFINER function as the sole runtime-callable pledge transition.

A source-reference table must not simply grant unrestricted INSERT to `jerry_runtime`: that would allow a compromised service path to manufacture provenance links without passing rail verification, approval, STOP, journal and audit checks. Prefer runtime SELECT plus EXECUTE on a narrow SECURITY DEFINER transition function. That function must validate a durable, authenticated rail-verifier attestation and the exact journal/source binding, acquire the canonical STOP lease, and append the shared audit on the same transaction. The function must not claim that a digest alone proves receipt authenticity or finality.

### P0 — Specify how attestation becomes trusted

The current source inventory identifies an existing Bitcoin Mainnet verification path, but no generic fiat/bank sponsorship settlement attestation. S4.87 correctly does not assume a fiat rail. Before any source-reference implementation, a supported rail needs a versioned verifier result with authenticated provenance, receiving-account/beneficiary binding, exact transaction and leg identity, asset/network, amount, finality/freshness, replay protection and reversal/reorg handling. External network calls remain outside the database transaction; the transaction revalidates the durable verifier result and its version.

### P1 — Clarify cardinality around journal reversals and multi-component receipts

The current journal schema permits only one reversal per original entry. A source reference should point to the original posted non-reversal entry; reversal/chargeback/refund entries need separate immutable event lineage and must not overwrite or re-point the original source reference.

A provider transaction with several outputs or asset legs requires distinct canonical leg identities. A single receipt leg whose accounting treatment requires multiple asset groups cannot be forced into the one-entry/one-asset simplification without the explicit allocation contract above.

## 4. Transaction sequence

The compatible initial sequence is:

1. Complete rail verification outside the DB transaction and persist/authenticate a versioned attestation.
2. Acquire one PoolClient and `BEGIN`.
3. Acquire the shared STOP lease on that client before taking submission/journal row locks.
4. Revalidate owner, pledged submission, exact terms/evidence, active approved policy/mapping, reviewer evidence and attestation freshness.
5. Call `postJournalEntryInTransaction(client, ...)` on the same client. Its STOP lease acquisition is transaction-scoped and must be compatible with the already-held lease; confirm lock behavior in disposable PostgreSQL tests before relying on nested acquisition.
6. Invoke the narrow source-reference DB transition on that same client. It locks and validates the posted journal entry and performs asset-specific reconciliation.
7. Append the shared security audit using the transaction-scoped helper on that client.
8. Commit. Any failure rolls back journal posting, source reference and audit together.

No external provider request, sponsor contact or other network side effect may occur while holding the transaction open.

## 5. Migration and ownership requirements

A future migration must be additive and checksum-manifested. It must:
- create the source-reference table under the same controlled migration/table-owner model used by the sponsorship transition;
- define owner-bound composite FKs to submissions, evidence and `journal_entries(user_id,id)`;
- add exact unique constraints for canonical provider-leg identity, owner-scoped idempotency and one-reference-per-journal-entry;
- enforce append-only behavior and reject UPDATE/DELETE/TRUNCATE for runtime and inherited runtime logins;
- avoid granting runtime direct INSERT;
- expose only the narrow function, with fixed search_path, explicit owner verification, PUBLIC revoke and narrowly scoped EXECUTE grant;
- validate required SELECT/EXECUTE privileges for the function owner and STOP lease;
- include PostgreSQL 16/17 bootstrap, effective privilege, tenant isolation, direct-SQL bypass, concurrency, STOP race, idempotency, rollback, multi-asset and reversal tests.

The source review does not establish the live database owner, effective inherited grants, deployed migration state or current production catalog. Those require isolated bootstrap tests first and a separately approved live readiness process later.

## 6. Decisions still blocked

No migration should be authored until the following are settled:
- initial single-asset-only contract versus explicit multi-asset allocation model;
- exact receipt-account and fee/withholding account mapping;
- supported settlement rail and verifier attestation trust model;
- source identity and partial-installment semantics for that rail;
- approved classification and restriction/recognition policy;
- qualified independent review requirements;
- refund, chargeback, dispute and chain-reorganization treatment.

These are not safe to infer from sponsor name, submission amount, existing wallet balances, or an estimated Business Lab revenue field.

## 7. Verification and non-goals

This review is based on repository source at the stated commit only. No live database was queried. No migration or runtime code was added. No test or CI result is claimed by this document. Exact-head CI must be checked after the review PR is opened.

No policy was activated; no approval was created or consumed; no settlement, journal, wallet, revenue, restriction or sponsorship record was changed; no sponsor/provider was contacted; no payment, deployment, credential change or phone operation occurred.

## 8. Recommendation

Retain S4.87 as a design proposal, but do not translate it directly into SQL. The first implementable slice should use a **single-asset journal-entry contract** and a narrowly scoped SECURITY DEFINER insertion boundary, unless a documented business requirement proves that multi-asset allocations are necessary. Rail attestation and classification governance remain independent prerequisites; a source-reference table must never be treated as proof of settlement or revenue.
