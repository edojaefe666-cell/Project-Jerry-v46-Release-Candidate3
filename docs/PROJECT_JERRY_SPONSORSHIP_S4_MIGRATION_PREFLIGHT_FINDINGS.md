# Project Jerry — Sponsorship S4 Migration Preflight Findings

**Status:** Static source inspection; no migration or test execution  
**Date:** 2026-12-17  
**Candidate source heads:** PR #78 `596bff2c586f552fb0c5b9f978c4eb39d96d0f7a`; PR #74 `29bda7d5e7fe3cb95ea10da32f14c83dc56d5e48`

## 1. Scope

Inspected the migration runner, migration target guards, manifest verifier, read-only ledger inspector, audit migrations 0026/0027, and their manifest entries. This was GitHub source inspection only. No local checkout, Node/Bun test run, disposable PostgreSQL instance, production connection, migration execution, or CI rerun was performed.

## 2. Migration runner and target protections

The PR #69 → #78 runner lineage provides useful safeguards:
- Validate the complete migration manifest before creating a database pool.
- Verify the SHA-256 of the exact SQL bytes before opening the pool.
- Retain verified SQL bytes in memory so a later filesystem change cannot silently alter the executed content.
- Execute each migration transactionally with a migration advisory lock and record the filename in `app_sql_migrations`.
- Keep the migration pool separate from the runtime pool and avoid import-time DB connection.
- In test mode, restrict the migration pool to loopback hosts and approved disposable database names.
- Forced Drizzle push has a separate opt-in, test-mode and loopback database guard; PR #78 rejects URL query parameters except one `sslmode=disable`.

This is a strong baseline for the next isolated verification branch. It does not prove production migration history or database state.

## 3. Manifest snapshot at PR #74

The PR #74 manifest snapshot has:
- Manifest version 1, SHA-256.
- Baseline commit `ef3bd7f6d983c29bdc8fb372f3a877e878eec0ca`.
- 29 migration entries (0000–0027 with historical duplicate prefixes 0012 and 0013).
- 25 entries classified `legacy_unverified`.
- 0026 and 0027 classified `manifest_managed`.
- Explicit grandfathered duplicate-prefix entries for the two 0012 files and two 0013 files.

The 25 legacy classifications are an evidence limitation: checksums bind the current repository snapshot but do not prove which bytes were historically applied to any database. The manifest verifier emits warnings for legacy provenance and grandfathered duplicate prefixes. The runner warns but does not abort on WARN. Do not interpret that as a clean historical migration audit.

## 4. Audit migration ordering and prerequisites

PR #73 adds:
- `0026_shared_security_audit_append_only.sql`
- Manifest entry with SHA-256 `debbfcb497876abb3349bde7a30403ce77474c40c23175a15816ae4584d3ee1d`.

PR #74 adds:
- `0027_dedicated_security_audit_owner.sql`
- Manifest entry with SHA-256 `da15a0b213ec8edb8c2acfab1dbc9432fff5d9df96af0e1785068d6a285ba62a`.

0026 checks that all three shared audit tables and their sequences exist, revokes mutation privileges from PUBLIC/runtime and runtime login members, grants read/append permissions, and installs update/delete/truncate rejection triggers.

0027 introduces the NOLOGIN `jerry_security_audit_owner`, verifies role attributes and runtime membership boundaries, transfers the three audit tables to that owner, checks the associated sequences are owned by the dedicated role, and re-establishes runtime read/append grants.

Non-superuser migration prerequisites are explicit: the migration principal must be a member of the audit-owner role and own the audit tables before transfer; the audit-owner role must have USAGE and CREATE on public. Those conditions require an isolated provisioning test using the same role topology intended for deployment. Do not assume a generic Neon connection role satisfies them.

## 5. Concrete preflight gaps to resolve

1. **Test database allowlist drift:** `src/db/migrationPool.ts` and `scripts/guard-drizzle-push.mjs` allow `jerry_tenant_test`, while `scripts/inspect-sql-migration-ledger.ts` currently accepts only `jerry_test`, `jerry_ci`, `jerry_disposable`, or `jerry_bootstrap` prefixes. Decide whether the ledger inspector should support tenant-test databases and align the allowlists/tests deliberately.
2. **WARN policy:** the migration runner proceeds when manifest validation returns WARN. This is currently triggered by legacy provenance and grandfathered duplicate prefixes. Keep the warning visible and define an owner-reviewed preflight gate for any future production migration; do not relabel legacy history as verified.
3. **Ledger inspector scope:** it compares migration filenames against the repository and manifest in a read-only transaction. It does not verify historical SQL checksums, resulting schema equivalence, or whether the recorded SQL bytes match the current source. Its PASS must not be treated as full migration reproducibility proof.
4. **Audit-owner provisioning:** 0027 requires pre-provisioned role membership and schema grants for non-superuser migration. Add a disposable role-topology test for the exact least-privilege principal; no production role changes.
5. **Append-only verification:** test actual runtime-role INSERT success and UPDATE/DELETE/TRUNCATE denial across all three audit tables, including sequence usage and nested runtime membership. Run after 0027 on the same exact integration SHA.
6. **Migration manifest order:** runner processes the verifier's sorted disk inventory. Verify that this ordering is the intended historical application order and that duplicate prefixes 0012/0013 remain safe because their full filenames are distinct and explicitly grandfathered.
7. **Integration ancestry:** PR #69/#78 and PR #70–#75 are not one proven test lineage. Their patches must be combined on a new disposable branch without importing unrelated Firebase or Android changes by accident.

## 6. Candidate integration composition

For the next controlled branch, the intended source components are:
- PR #69 → #78 migration runner/target-guard lineage.
- PR #70 migration inventory and owner-isolation baseline, with PR #75's forged cross-owner settlement tests restored.
- PR #72 as the sole security-state restore/contact-reactivation candidate; do not stack PR #71.
- PR #73 append-only audit migration.
- PR #74 dedicated audit-owner migration.

Do not blindly merge PR #70's entire patch: it also changes Firebase web configuration and Android OAuth resource values, which are separate release/configuration concerns. Select only the required source changes after full diff review, preserving their original PRs as history. PR #74 also includes an Android instrumentation timeout change unrelated to audit ownership; do not silently bundle it into the sponsorship integration.

## 7. Required verification before sponsorship runtime work

- Build the candidate integration branch with explicit provenance and no force-push.
- Reconcile the full manifest and exact SHA-256 of every numbered SQL file.
- Verify migration-runner tests and Drizzle-push guard tests.
- Run migration bootstrap on empty and partially migrated disposable PostgreSQL databases.
- Exercise the non-superuser migration principal and NOLOGIN audit-owner role.
- Verify runtime cannot inherit audit-owner privileges, own protected audit objects, or update/delete/truncate audit rows.
- Verify append operations and sequence use still work.
- Run owner isolation and adversarial settlement tests, exact-scope approval tests, restore/reactivation race tests, and Emergency STOP fencing.
- Run lint and full CI on the exact final commit and record the run IDs/results.
- Only then begin a separate sponsorship schema/store/API PR.

## 8. Explicit non-actions

No code was merged or cherry-picked. No branch was rewritten. No tests were claimed as passing. No production database, role, migration, Render service, credential, Android installation, encrypted backup, or financial record was changed. No sponsorship API, migration, UI, external outreach, offer acceptance, signature, or payment was implemented.

**Decision:** Migration source review is complete enough to define a disposable integration plan, but it is not proof of compatibility. The allowlist, WARN-policy and audit-owner provisioning questions remain explicit preflight gates.
