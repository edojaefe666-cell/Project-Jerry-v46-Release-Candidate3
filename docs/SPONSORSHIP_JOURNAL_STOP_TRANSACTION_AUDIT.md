# S4.71 — Journal Posting and Emergency STOP Transaction Audit

**Status:** Source audit and corrective design only. No runtime, schema, production database, or deployment change.
**Base:** S4.70 journal reconciliation contract (PR #109).

## 1. Audited journal schema

The current journal is defined principally by `drizzle/0004_double_entry_journal.sql` and `drizzle/0005_journal_posting_engine.sql`.

- `journal_accounts` is owner-scoped by `user_id`; account code and asset are unique per owner.
- `journal_entries` is owner-scoped, has an owner/idempotency-key uniqueness constraint, a nullable `request_hash`, and an optional owner-scoped `reversal_of` reference. A unique constraint prevents more than one direct reversal of an original entry.
- `journal_lines` references both the owner-scoped entry and account. Amounts are nonnegative BIGINT atomic units; each line has exactly one positive debit or credit.
- Posted entries and lines are immutable. A draft can be sealed once as posted, and a deferred constraint checks that the entry has at least two lines and balances separately for each asset.
- `src/db/journal.ts` canonicalizes the posting request, checks BIGINT bounds, serializes an owner/idempotency key, writes the draft, accounts and lines, then seals it. Replays with a changed request digest conflict. Reversals are new linked entries.

There is currently no sponsorship source-reference foreign key in these journal tables. A description is not an authoritative source link.

## 2. STOP lease transaction defect

The current public journal entry points call:

- `postJournalEntry()` → `withSharedExecutionLease(() => postJournalEntryWithinLease(input))`
- `reversePostedJournalEntry()` → `withSharedExecutionLease(() => reversePostedJournalEntryWithinLease(input))`

The helper `withSharedExecutionLease()` obtains a lease through `acquireSharedExecutionLease()`, which holds a PostgreSQL client/transaction and shared execution-control row lock. However, both `*WithinLease` functions independently call `createPool().connect()`, then begin and commit a different transaction for journal writes.

Consequently, the STOP row lock and the journal mutation do not share the same PoolClient or transaction. The wrapper's `finally` releases its lease only after the callback returns, but that does not make the second transaction atomic with the lease. The current code therefore does not establish the required same-transaction STOP fence for journal posting or reversal.

This is a source-level finding. It is not evidence of a production incident, and this audit does not attempt a live database test.

## 3. Required correction before sponsorship posting

Refactor the journal transaction boundary so one caller-owned PoolClient is used for all of the following:

1. Acquire the PoolClient and execute `BEGIN`.
2. Acquire the canonical shared execution lease/row lock using that exact client and transaction; fail closed if STOP is engaged or the shared control row is missing.
3. Resolve the authenticated owner, acquire idempotency/advisory locks, and revalidate the immutable request on that client.
4. Write journal entry, accounts, lines, and posted state on that same client.
5. For a sponsorship posting, also write the settlement source-reference, settlement transition, approval consumption where required, and hash-linked audit on that same client.
6. Commit once; on any error, roll back all durable changes before releasing the client.

The transaction-scoped lease primitive must not begin, commit, or release the caller's transaction. Existing convenience wrappers may remain only if they delegate to a transaction-scoped implementation without creating a second client or nested transaction. Do not add a second STOP system.

Apply the same correction to reversals and every other high-impact journal mutation. Keep the lock order explicit and consistent with the existing STOP, owner, idempotency, approval-audit, and journal locks. Avoid remote provider calls while holding the lease.

## 4. Source-reference schema direction

After the transaction correction is independently reviewed, add a narrow immutable relation rather than overloading journal descriptions. The relation should:

- bind internal owner ID and authenticated owner UID;
- use a fixed source type `sponsorship_settlement`;
- reference the immutable sponsorship submission and pledge;
- bind provider/rail, receiving destination, canonical provider transaction identity, asset, integer atomic-unit amount, evidence digest, canonical posting digest, and journal entry;
- enforce owner-scoped composite foreign keys;
- enforce one canonical settlement identity to one journal entry and one journal entry to one source reference;
- reject changes/deletes after commit; corrections use explicit linked records and journal reversals.

Do not implement the relation in this stage. Provider transaction identity must be namespaced by the verified rail and receiving destination. Partial/split settlements remain disabled until separately designed.

## 5. Required disposable-PostgreSQL tests

Before this boundary is accepted:

- STOP lease acquisition and journal write are observed on the same PoolClient/transaction.
- A concurrent STOP request serializes against posting: either posting commits before STOP engages, or posting is rejected; no write commits after STOP has won the row lock.
- Missing control row and engaged STOP fail closed.
- Failure after entry insert, line insert, source-reference insert, approval consumption, or audit append rolls back every part.
- Exact retries return the same posted entry and source reference; changed payload conflicts.
- Cross-owner source, pledge, provider identity, and journal references are rejected.
- Duplicate provider settlement and duplicate journal linkage are rejected by database constraints.
- Runtime role cannot update/delete source links or bypass the narrow transition boundary.
- Reversal creates a new entry and immutable linkage; it never mutates the original.
- Tests use disposable local PostgreSQL and synthetic fixtures only. No production database, live provider, funds, sponsor contact, deployment, or paid resource.

## 6. Disposition

**Journal schema inspection:** completed.
**Same-transaction STOP guarantee in current journal posting path:** not established; corrective refactor required.
**Sponsorship source-reference schema:** not implemented.
**Sponsorship settlement adapter or posting:** not implemented.
**Fiat/bank settlement and sponsorship revenue recognition:** not enabled.

S4.71 is an audit and design gate. Do not proceed to live sponsorship settlement implementation until the shared journal transaction boundary is corrected, independently reviewed, and covered by race/rollback tests.
