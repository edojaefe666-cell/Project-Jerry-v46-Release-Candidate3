# Project Jerry — Sponsorship S4 Patch Review Findings

**Status:** Static patch review; no code imported or executed  
**Date:** 2026-12-17  
**Base:** Consolidated sponsorship S4 PR #85 head `4b4d35bbb36c24b0eb306453cd65bccac999fbee`

## 1. Scope and method

Inspected GitHub pull-request patches for PRs #69, #70, #71, #72, #73, #74, #75 and #78, alongside their recorded base/head relationships. This was source review only. No branch merges, cherry-picks, CI reruns, local tests, migrations, production database connections or deployments were performed.

The current PR ancestry remains split:
- Migration runner/test safety: PR #69, followed by PR #78.
- Migration inventory and SQL-managed ownership review: PR #70.
- Two competing security-state/audit-restore paths: PR #71 and PR #72, both based on PR #70.
- Append-only audit migration: PR #73 based on PR #72.
- Dedicated audit-owner migration: PR #74 based on PR #73.
- Adversarial owner settlement isolation: PR #75 based on PR #74.
- CodeQL/Dependabot and Android signature work continue in PRs #76 and #77.

## 2. Findings by patch

### PR #69 — SQL migration runner hardening
Patch adds:
- Manifest validation before creating the migration pool.
- Exact-byte SHA-256 verification for SQL files before execution.
- A dedicated migration pool without import-time runtime DB connection.
- Disposable loopback database guard for forced Drizzle push.
- Tests for corrupted manifest, changed SQL bytes and unsafe push targets.

This is a meaningful migration safety baseline. It still requires reconciliation with PR #78's subsequent target-validation changes and the later migration manifest entries.

### PR #78 — test target guard refinement
Patch adds:
- URL query-parameter restrictions to prevent connection target override.
- Migration-pool target validation tests.
- SQL migration runner test coverage in CI.

This should be reviewed as the continuation of PR #69, not treated as an independent migration framework. The exact manifest and runner from the selected integration head must be checked.

### PR #70 — migration inventory and SQL-managed ownership review
Patch adds a read-only migration audit and a SQL-managed table ownership review. The audit documentation correctly warns that static inventory is not proof of live database health or migration reproducibility.

**Regression to resolve:** PR #70 removes the two forged cross-owner settlement assertions from `src/db/sqlManagedOwnerIsolation.integration.test.ts`. Those tests are important because the fixture exercises external owner-UID tenancy. Do not accept PR #70's test version alone as the final isolation coverage.

PR #70 also updates Firebase client configuration. That change is unrelated to sponsorship persistence and must be reviewed independently through the secure configuration/release process; do not copy it into a sponsorship-only change set or expose credentials in chat.

### PR #71 versus PR #72 — competing security-state paths
Both branches are based on PR #70, so neither automatically contains the other.

PR #71 focuses on preserving the live audit chain during backup restore, archiving imported audit entries as untrusted evidence, and verifying the chain after restore.

PR #72 adds a broader security-state path:
- Owner-scoped transaction/advisory locking around approval and contact state changes.
- Fresh approval bound to the exact contact for reactivation.
- Emergency STOP lease around reactivation.
- Restore behavior that keeps imported audit material out of the trusted live chain.
- More extensive restore/contact reactivation integration assertions.

**Selection gate:** do not merge PR #71 and #72 as competing alternatives without a line-level reconciliation. PR #72 appears to cover a broader scope, but its exact audit-restore behavior, lock ordering, API/UI behavior and tests must be compared against PR #71 before choosing. A simple "latest PR wins" rule is not safe.

### PR #73 — append-only shared security audit
Adds migration `0026_shared_security_audit_append_only.sql` and manifest entry. It creates mutation-rejecting triggers and revokes UPDATE, DELETE, TRUNCATE, REFERENCES and TRIGGER privileges from PUBLIC/runtime, while retaining read/append access. It also extends migration bootstrap assertions and integration tests.

This is a required foundation before treating the shared audit stream as protected evidence. The tests and grants must be checked against the exact role graph and migration principal used by the chosen integration branch.

### PR #74 — dedicated audit owner
Adds migration `0027_dedicated_security_audit_owner.sql` and manifest entry. It introduces a NOLOGIN `jerry_security_audit_owner`, transfers ownership of the shared audit tables, and attempts to ensure runtime identities cannot inherit audit-owner or superuser authority. It requires the migration principal to have the required membership/ownership and schema privileges; non-superuser deployment prerequisites are explicit.

This is a security-sensitive migration. Before adoption, verify:
- Provisioning instructions are compatible with the actual Neon migration role and its grants.
- No runtime login or nested runtime role can become an audit-owner member.
- All table and sequence grants are least-privilege and match runtime inserts.
- The migration is idempotent/restart-safe under partial failure and its bootstrap tests cover both superuser and non-superuser migration paths.
- The exact SQL hash matches the manifest on the final integration head.

### PR #75 — restore adversarial owner-settlement assertions
PR #75 re-adds forged owner-A/owner-B settlement attempts for provider-token and provider-cost reservations, including zero-usage release attempts, and checks that neither owner's reserved/actual totals are corrupted. It also tests duplicate settlement rejection.

This is the corrective test coverage that should accompany the PR #70 owner-isolation fixture change. Confirm the final integration branch includes these tests and that the SQL-managed owner-isolation job actually runs in CI.

## 3. Migration sequence implications

The inspected audit-hardening stack assigns:
- `0026_shared_security_audit_append_only.sql` to PR #73.
- `0027_dedicated_security_audit_owner.sql` to PR #74.

The migration manifest on the earlier sponsorship source snapshot ended at `0025_execution_control_runtime_privileges.sql`. Do not allocate `0028` or any other next prefix until the exact combined branch's manifest, SQL directory, hashes, historical duplicate-prefix allowlist, and migration journal assumptions have been re-read.

## 4. Recommended integration order

1. Start from the current PR #79 sponsorship roadmap head, not the diverged PR #80 branch.
2. Bring in the PR #69 → #78 migration-runner/test-gate lineage after comparing the complete diffs and manifest.
3. Bring in the PR #70 migration inventory/owner-isolation baseline, but ensure PR #75's adversarial owner settlement assertions are present in the final test file.
4. Compare PR #71 and #72 in full; select one reconciled security-state implementation. Do not stack both blindly.
5. Apply PR #73 append-only audit protection and then PR #74 dedicated audit owner only after their prerequisites and role model are validated.
6. Run disposable PostgreSQL bootstrap tests on empty and partially migrated histories, manifest/checksum verification, role graph and grant tests, append-only mutation-denial tests, cross-owner isolation tests, migration runner target guard tests, lint and full CI.
7. Only after a single exact integration head passes may a separate sponsorship runtime implementation PR begin.

## 5. Sponsorship-specific implications

- Do not create sponsorship lifecycle events in a mutable or runtime-owned audit table.
- The future lifecycle event store should use equivalent database-level append-only protections and owner isolation; it must not assume application code alone makes records immutable.
- A dedicated audit-owner role is not a substitute for owner-scoped application authorization.
- Do not use the approval audit as the sponsorship ledger. Approval decisions, sponsorship lifecycle events, verified settlement and journal postings remain distinct evidence types.
- Pending and pledged amounts remain excluded from cash, revenue and spendable balances.
- No sponsorship migration, endpoint, UI, sponsor outreach, offer acceptance or payment is implemented by this patch review.

## 6. Review status

- [x] Migration runner hardening patch inspected.
- [x] Test target guard refinement inspected.
- [x] Static migration inventory/ownership audit inspected.
- [x] Competing PR #71/#72 scope distinction recorded.
- [x] Append-only audit migration inspected.
- [x] Dedicated audit-owner migration inspected.
- [x] PR #75 adversarial settlement test restoration inspected.
- [ ] Complete PR #71/#72 line-level reconciliation and selected-path decision.
- [ ] Reconcile all migration files and manifest on one integration branch.
- [ ] Execute disposable PostgreSQL/role/tenant tests on exact combined head.
- [ ] Begin sponsorship schema/store/API implementation.

**Decision:** The patch review supports a safe integration plan but does not establish that any of these PRs have passed together. Keep every source PR open and unmerged until the combined verification gate is met.
