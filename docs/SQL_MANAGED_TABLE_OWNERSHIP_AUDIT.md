# SQL-managed table ownership and integrity review

**Scope:** static review of the 19 tables created by the 28 migration files and not declared with `pgTable()` in `src/db/schema.ts`, at the reviewed PR #70 source snapshot.

**Safety:** repository source inspection only. No database connection, credentials, SQL execution, migration application, or production changes.

## Executive summary

The 19 tables are actively referenced by application stores. They are not unused migration leftovers. Keeping them SQL-managed is a defensible architecture choice because the Drizzle schema currently describes only 11 of the database's 30 migration-created tables. Do not add duplicate Drizzle declarations mechanically.

The review identifies three distinct tenancy models:

1. **Global owner-control singleton:** one shared execution latch and its immutable audit.
2. **Canonical application-user tenancy:** journal and wallet outbox data use `users.id` foreign keys and composite ownership constraints.
3. **External owner-UID tenancy:** security, emergency-request receipts, provider budgets, and rate limits partition rows by `owner_uid` in application SQL. These tables do not have a foreign key to `users` and no row-level-security policy was found in the reviewed migrations.

The third model can be intentional where the Firebase UID is the authoritative identity, but isolation depends on verified identity propagation and every query retaining its owner predicate. It needs stronger integration coverage and explicit documentation before being treated as a proven database boundary.

## Table-by-table ownership inventory

| Table | Application owner / access path | Database integrity observed | Review |
|---|---|---|---|
| `journal_accounts` | `src/db/journal.ts`, scoped by `user_id` | FK to `users`; unique owner/account/asset identity; composite owner identity; immutable identity trigger | SQL-managed; strong ownership binding |
| `journal_entries` | `src/db/journal.ts`, scoped by `user_id` | FK to `users`; per-user idempotency and composite identity; reversal FK and unique reversal; status and request-hash checks | SQL-managed; strong ownership binding |
| `journal_lines` | `src/db/journal.ts`, scoped by `user_id` | Composite FKs to same-owner entry and account; positive debit/credit exclusivity checks | SQL-managed; strong ownership binding |
| `wallet_journal_outbox` | `src/db/walletJournalOutbox.ts`, joins `users` and filters authenticated UID | FK to `users`; unique `(user_id,event_key)`; status check; pending-work index | SQL-managed; owner-bound |
| `wallet_journal_outbox_reviews` | `src/db/walletJournalOutbox.ts` | FK to user; composite FK to same-owner outbox event; composite reviewer UID FK to same user; unique acknowledgement; immutable update/delete trigger | SQL-managed; strong database-enforced ownership |
| `jerry_execution_control` | `src/db/executionControl.ts`; singleton `id=1` | Singleton check; transition epoch guard; trigger-written audit; restricted runtime privileges and SECURITY DEFINER functions in later migrations | Global control plane by design; not a per-user table |
| `jerry_execution_control_audit` | Trigger from `drizzle/0024_emergency_stop_audit_integrity.sql` | Unique epoch; append-only update/delete/truncate protections; runtime write privileges restricted | SQL-managed; strong append-only controls |
| `jerry_emergency_stop_requests` | `src/db/emergencyStopRequestStore.ts`, keyed by `owner_uid,request_id` | Composite primary key; action and epoch checks; runtime role receives select/insert while update/delete/truncate are revoked | SQL-managed; owner key is application identity, not a `users.id` FK |
| `jerry_security_approvals` | `src/db/approvalStore.ts`, owner-filtered reads and writes | Owner/status/created index; status check; reservation and consumption state | SQL-managed; owner isolation is application-enforced |
| `jerry_security_approval_audit` | `src/db/approvalStore.ts`, owner-filtered hash chain | Unique entry hash and owner/sequence index; advisory transaction lock serializes per-owner append | SQL-managed; no DB trigger preventing direct update/delete was found |
| `jerry_security_approved_contacts` | `src/db/approvalStore.ts`, owner-filtered | Status check; owner/created index | SQL-managed; owner isolation is application-enforced |
| `jerry_security_audit` | `src/db/approvalStore.ts`, owner-filtered hash chain | Unique entry hash and owner/sequence index | SQL-managed; no DB trigger preventing direct update/delete was found |
| `jerry_security_legacy_audit_archive` | `src/db/approvalStore.ts`, owner-filtered snapshot restore/archive | Owner/id index; JSON source entry | SQL-managed; archive immutability is not database-enforced in reviewed DDL |
| `jerry_owner_rate_limits` | `src/db/rateLimitStore.ts`, authenticated UID and atomic upsert | Composite primary key `(owner_uid,bucket_key)`; nonnegative request count check | SQL-managed; owner isolation is application-enforced |
| `jerry_provider_daily_usage` | `src/db/providerUsageStore.ts`, owner/day atomic reservation | Composite primary key; positive limit and nonnegative counters; token counters widened to bigint | SQL-managed; owner isolation is application-enforced |
| `jerry_provider_token_reservations` | `src/db/providerUsageStore.ts`, owner-filtered reservation settlement | Reservation primary key; positive limit/reservation and status checks; owner/day index | SQL-managed; no FK to daily aggregate row found |
| `jerry_provider_daily_operations` | `src/db/providerOperationStore.ts`, owner/day atomic upsert | Composite primary key; positive limit and nonnegative used count | SQL-managed; owner isolation is application-enforced |
| `jerry_provider_daily_cost` | `src/db/providerCostStore.ts`, owner/day atomic reservation | Composite primary key; positive limit and nonnegative reserved/actual amounts | SQL-managed; owner isolation is application-enforced |
| `jerry_provider_cost_reservations` | `src/db/providerCostStore.ts`, owner-filtered settlement | Reservation primary key; positive limit/reservation and status checks; owner/day index | SQL-managed; no FK to daily aggregate row found |

## Findings and recommended remediation

### P1 — Prove external-UID tenancy boundaries

The security, emergency receipt, provider-budget, and rate-limit tables use text `owner_uid` keys without `users` foreign keys. Reviewed store queries generally pass and filter the authenticated owner UID, but this is not equivalent to database-enforced row isolation.

Before treating this as a complete isolation boundary:

- Add disposable-PostgreSQL integration tests using two distinct owner UIDs for each owner-scoped store.
- Assert owner A cannot read, settle, consume, restore, or mutate owner B's rows, including guessed reservation/request IDs.
- Verify all route/store entry points receive only server-verified Firebase UIDs, never caller-supplied owner IDs.
- Decide explicitly whether PostgreSQL row-level security or narrowly scoped database roles are appropriate; do not introduce RLS without reviewing connection pooling and role/session identity semantics.

### P1 — Harden security audit immutability

The approval audit is hash-linked, serializes per-owner append with an advisory transaction lock, and has unique entry hashes. The general security audit also has unique hash values. However, the reviewed migrations do not install append-only triggers or table-level mutation restrictions for `jerry_security_approval_audit`, `jerry_security_audit`, or `jerry_security_legacy_audit_archive`.

Recommended next step: define a least-privilege database role and database-enforced append-only policy for these records, with a controlled restore/archive path that preserves evidence. Add tests proving UPDATE, DELETE, and TRUNCATE are denied to the runtime role. Do not apply a privilege migration until the actual production role grants and deployment prerequisites are inspected.

### P2 — Bind provider reservations to daily aggregates

Provider reservation tables are indexed by `(owner_uid,usage_day)`, and store code updates the aggregate and reservation atomically in a SQL statement/transaction. The DDL does not define a composite FK from each reservation to the corresponding daily aggregate row.

Consider a composite unique key plus FK on `(owner_uid,usage_day)`, if it does not conflict with intended retention/settlement behavior. First test reservation creation, settlement, retries, and aggregate cleanup on a disposable PostgreSQL database.

### P2 — Add durable integration coverage

The inspected repository has PostgreSQL integration coverage for journal tenant isolation, outbox review ownership, approval reservation concurrency, and emergency-stop behavior. Provider token and cost tests also contain disposable-PostgreSQL integration cases for concurrent ceilings and exactly-once settlement, but those cases do not prove cross-owner isolation. Provider operation and shared rate-limit coverage remains primarily store-level/unit coverage. Add two-owner PostgreSQL tests for provider token, provider cost, provider operation, and rate-limit isolation.

### P3 — Keep SQL ownership explicit

Maintain this inventory as SQL-managed ownership documentation. A table absent from Drizzle is not itself a defect. If a future change adds a Drizzle declaration, it must preserve the existing SQL constraints, triggers, indexes, and privilege model; avoid a second source of truth.

## Added integration coverage

`src/db/sqlManagedOwnerIsolation.integration.test.ts` adds a disposable-PostgreSQL, two-owner test for provider token budgets, provider cost budgets, provider operation ceilings, and shared rate-limit buckets. It verifies that one owner's reservation/usage does not appear in or consume the other owner's budget, and that settling owner A leaves owner B's reservation unchanged.

The Jerry CI workflow now runs this test only after the disposable PostgreSQL schema/migration preparation step succeeds. The test is gated by `JERRY_OWNER_ISOLATION_TEST_DATABASE=1`, requires a database name containing `test` or `tenant`, and explicitly rejects `NODE_ENV=production`. Its generated owner IDs and rate-limit bucket are unique, and its `finally` block removes only rows for those generated owner IDs.

The integration test has been committed, but its CI result is pending at this snapshot. It does not replace the additional security-audit immutability and emergency-request isolation work identified above.

## Verification boundaries

- The read-only audit workflow successfully syntax-checked and ran the migration audit script, and uploaded its Markdown/JSON report artifact.
- The manifest contained 28 entries; all 28 SQL files were found and their SHA-256 checksums matched.
- This review is static source inspection, not a live PostgreSQL schema or grants inspection.
- Historical migration execution remains unverified for all 28 manifest entries.
- No database journal, deployed schema, runtime grants, RLS policies, or production role memberships were queried.
- No migration was applied and no production state was changed.
