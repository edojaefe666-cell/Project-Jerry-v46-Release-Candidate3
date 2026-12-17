# Project Jerry Sponsorship S4.5 — Integration Conflict and Test Gate

**Checked:** 2026-12-17  
**Parent:** S4.4 reconciliation commit `43a6960c003633069bf875b982c7d717bd9a15aa`  
**Scope:** Read-only source comparison and integration planning. No code integration, merge, deployment, production database operation, or financial action.

## 1. Exact branch comparison

Comparing PR #78 migration-safety head `596bff2c586f552fb0c5b9f978c4eb39d96d0f7a` with PR #74 audit-owner head `29bda7d5e7fe3cb95ea10da32f14c83dc56d5e48` reports a diverged history: 26 commits ahead and 41 behind in the comparison direction. GitHub reports changes across CI, server/security approvals, migration manifest, migration bootstrap test, audit migrations, and owner-isolation tests.

This is not a clean fast-forward. Do not attempt to treat either branch as a drop-in replacement for the other.

## 2. Concrete overlap and compatibility risks

- PR #78's migration guard adds `src/db/migrationPool.ts` and updates the migration runner to validate manifest and test target before opening a pool.
- The PR #69/PR #78 lineage changes migration runner and bootstrap foundations.
- PR #74 adds migration `0027_dedicated_security_audit_owner.sql`, updates `drizzle/migration-manifest.json`, and modifies `scripts/test-sql-migration-bootstrap.ts` to create and grant the audit-owner role for disposable bootstrap verification.
- PR #74's bootstrap test now creates/checks `jerry_security_audit_owner` and exercises membership setup. The migration-safety lineage has its own bootstrap-test and migration-runner assumptions.
- PR #74's `src/db/sqlManagedOwnerIsolation.integration.test.ts` is not present at the PR #78 ref, so the combined candidate must include it and ensure its environment guard remains loopback-only.
- The CI workflow is changed in the migration-safety lineage; the combined workflow must retain both migration-target guard tests and security/audit bootstrap and isolation tests.
- PR #74's migration manifest and migration ordering must be regenerated/validated against the exact combined tree, not copied as a stale manifest.

The inspection identifies shared migration/bootstrap surfaces and divergent histories. It does not prove a textual conflict in every file; it proves that a controlled three-way integration and tests are required.

## 3. Required integration sequence

1. Use PR #69 → #78 as the migration-safety foundation.
2. Bring in PR #70 migration audit only after reviewing its unrelated Android/Firebase changes and selecting only in-scope changes.
3. Integrate PR #72 → #73 → #74 security and audit changes; do not add PR #71 as a second competing restore patch.
4. Reconcile `scripts/apply-sql-migrations.ts`, `src/db/migrationPool.ts`, `scripts/test-sql-migration-bootstrap.ts`, `drizzle/migration-manifest.json`, CI workflow, audit migrations and role grants.
5. Ensure audit owner is non-login, runtime cannot own or mutate protected audit rows, and bootstrap tests exercise the exact production-like privilege boundary using only disposable loopback databases.
6. Run clean empty, existing-schema and partial-history PostgreSQL bootstrap cases; rerun migration application for idempotency; verify checksums and deterministic ordering.
7. Run SQL-managed owner isolation, approval owner isolation, audit append-only privilege assertions, STOP fencing, and migration target rejection tests on the exact combined commit.
8. Require all relevant CI checks on the combined commit before sponsorship runtime work begins.

## 4. Sponsorship remains blocked from live execution

No sponsorship tables, endpoints, or lifecycle mutations are added in this stage. After the integration gate passes, implement pending records first, owner-scoped evidence references, and read-only listing. Pledged and settled transitions remain later phases requiring existing approval and verified settlement evidence. Pending/pledged values are not cash, realized revenue, wallet balance, runway, reserve, or spendable funds.

## 5. Explicit non-actions

No PR was merged, no existing branch was rewritten, and no production database was changed. No deployment, paid resource, credential change, sponsor outreach, offer acceptance, signature, payment, phone installation, app-data clearing, or Emergency STOP release occurred.
