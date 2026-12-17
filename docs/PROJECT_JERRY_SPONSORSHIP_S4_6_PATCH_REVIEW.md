# Project Jerry Sponsorship S4.6 — Patch-Level Integration Review

**Checked:** 2026-12-17  
**Parent:** `3f9f607547c8ff9a6d2dae9a6968a304f3bf17bd` (S4.5 documentation checkpoint)  
**Scope:** Review of actual PR patches #69, #70, #72, #73, #74, #75 and #78. No source-code integration or database execution.

## 1. Confirmed complementary changes

### Migration runner and test-target safety (#69 and #78)
- PR #69 refactors `scripts/apply-sql-migrations.ts` to validate the complete migration manifest before creating a database pool, and introduces an isolated migration-pool module.
- PR #78 adds test-mode database-target validation to that pool. It rejects remote hosts, non-disposable names, unsupported URL schemes, and unsafe connection-string query parameters; it adds focused unit tests.
- PR #78 also adds runner/target-guard tests to the CI test command.
- These changes are complementary in intent, but require a combined-tree test of every environment path: production migration URL requirement, test loopback restriction, discrete PG variables, URL query parameters, and pool creation only after manifest validation.

### Security-state and audit hardening (#72, #73, #74)
- PR #72 is the coherent security-state candidate relative to PR #70; PR #71 is a diverged alternative and should not be stacked on it.
- PR #73 adds append-only protections for shared security audit tables.
- PR #74 adds a dedicated NOLOGIN audit-owner role migration and updates the disposable bootstrap test to provision and validate that role.
- PR #74 changes the SQL-managed owner-isolation integration test by removing forged cross-owner settlement assertions. PR #75 restores and expands those adversarial cases in both forged directions, including zero-usage settlement/release attempts. The integration candidate must include PR #75's restored coverage.
- PR #75 also changes CI concurrency grouping to include the GitHub event name. Preserve this only if it is still correct for the current workflow design.

## 2. Important non-obvious integration risks

1. **Migration manifest and order:** PR #74 appends migration 0027 and updates the manifest checksum. The combined manifest must be regenerated/verified against the exact final SQL files and deterministic order; do not copy a manifest from one stale branch.
2. **Audit-owner provisioning:** Migration 0027 requires a NOLOGIN owner role and membership granted only to the migration principal. Bootstrap fixtures must establish the same role graph and clean up only roles they created. Validate non-superuser migration behavior and failure messages; a passing superuser-only bootstrap is insufficient.
3. **Runtime privileges:** Verify the actual runtime role cannot become the audit owner, alter protected table ownership, disable triggers, or update/delete/truncate append-only audit rows. Verify only the intended migration principal can assume the owner role.
4. **Owner isolation coverage:** PR #75 is required to retain adversarial forged-owner tests removed in PR #74. Confirm the tests run in CI and use a loopback-only disposable database with DATABASE_URL unset.
5. **Migration target guard:** Test both `MIGRATION_DATABASE_URL` and fallback `DATABASE_URL`, query-parameter overrides, IPv4/IPv6/localhost normalization, and discrete environment variables. Verify a rejected test target fails before opening any pool.
6. **PR #70 scope:** PR #70 contains migration audit work, SQL-managed ownership documentation and tests, but also changes Android OAuth/Firebase configuration and native smoke-test timing. The Firebase and Android changes are unrelated to the sponsorship migration foundation and should not be silently swept into a database-only integration.
7. **Test suite composition:** Preserve migration bootstrap, SQL-managed owner isolation, append-only audit tests, approval/STOP tests, migration runner unit tests and existing financial/settlement regressions. A narrow test command is not sufficient evidence for the full stack.

## 3. Candidate stack to evaluate

- Migration safety: PR #69 → PR #78.
- Security/audit: PR #70 baseline (select only database-relevant changes) → PR #72 → PR #73 → PR #74 → PR #75.
- Do not add PR #71 as a competing restore patch.
- Reconcile overlapping files explicitly: `.github/workflows/ci.yml`, `package.json`, `scripts/apply-sql-migrations.ts`, `src/db/migrationPool.ts`, `scripts/test-sql-migration-bootstrap.ts`, `drizzle/migration-manifest.json`, SQL audit migrations and owner-isolation integration tests.

This is a candidate evaluation plan, not proof that the candidate stack has been merged or tested. The branches have divergent ancestry; use a real Git three-way merge/cherry-pick workflow in a controlled repository checkout, preserve parent provenance, and resolve conflicts with full file context.

## 4. Required disposable PostgreSQL verification

On the exact integration commit:
- Run clean bootstrap, pre-existing schema, and partial migration-history cases.
- Apply migrations twice and verify deterministic journal/checksum behavior.
- Exercise migration runner manifest corruption and prove no pool is created before validation.
- Assert test mode rejects all remote/production targets and connection-string host overrides.
- Verify audit owner role is NOLOGIN, non-superuser, non-BYPASSRLS, has no unexpected memberships, and is reachable only from the migration principal.
- As the application runtime role, prove append works but UPDATE, DELETE and TRUNCATE fail on each protected audit table.
- Prove owner A cannot settle/release owner B's reservation in either direction.
- Run approval ownership, Emergency STOP fencing, ledger and settlement regression suites.
- Preserve CI logs/artifacts for the exact tested SHA. No claim of success until those exact runs complete.

## 5. Sponsorship gate remains closed

Do not add sponsorship migrations or runtime endpoints until the above combined candidate passes. The first implementation should support only owner-scoped pending sponsor/offer records and evidence references, with read-only listing. No client-controlled status transitions, pledged/settled mutation, acceptance, signature, outreach, payment, fiat settlement, or new parallel approval/audit/wallet/task engine.

Pending and pledged amounts remain excluded from cash, realized revenue, wallet balances, reserves, runway and spendable funds. Any future obligation or payment must reuse the existing high-impact approval, journal, audit and Emergency STOP controls.

## 6. Explicit non-actions

No PR merged, no existing branch rewritten, no production database changed, no deployment or paid resource created, no credentials changed, no sponsor contacted, no obligation accepted, and no payment initiated. No phone data or backup operation occurred.
