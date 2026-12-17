# Project Jerry Sponsorship S4.8 — Exact Source Integration Map

**Date:** 2026-12-17  
**Migration-safety source:** PR #78 head `596bff2c586f552fb0c5b9f978c4eb39d96d0f7a`  
**Selected security chain endpoint:** PR #77 head `47ad8a7abac2c935025f96d3c57fc84299e2ab74`  
**Security chain:** #72 → #73 → #74 → #75 → #76 → #77

## 1. Current branch status

The checked PRs remain open and unmerged: #69, #72, #73, #74, #75, #76, #77, #78, and corrective PR #87. The PR #94 evidence document is also open and unmerged.

PR #78 and PR #77 histories are divergent: 35 commits ahead and 41 behind in the comparison direction, with merge base `2383b572cc1cb3712edaadbfdaf0b936a1240604`. Do not assume a linear stack or merge these PRs without constructing and testing a candidate.

## 2. Exact shared-file map

| File | PRs touching it | Required treatment |
|---|---|---|
| `.github/workflows/ci.yml` | #78 and #75 | #78 adds the SQL migration runner/target-guard test step. #75 changes the concurrency group to include event name. Preserve both changes and validate the resulting workflow. |
| `src/db/sqlManagedOwnerIsolation.integration.test.ts` | #74 and #75 | #74 introduces the test file; #75 strengthens it with bidirectional forged-owner and zero-value settlement attempts. Keep #75's final version. |
| `scripts/test-sql-migration-bootstrap.ts` | #74 | Preserve audit-owner setup, non-superuser migration test, runtime privilege assertions and fresh/existing/partial database cases. |
| `drizzle/migration-manifest.json` | #74 | Preserve migrations 0026 and 0027 with correct order/checksums and reconcile with #78's manifest validation. |
| `src/db/migrationPool.ts`, `src/db/migrationPool.test.ts`, `scripts/guard-drizzle-push.mjs`, `scripts/guard-drizzle-push.test.mjs`, `package.json` | #78 | Preserve loopback/disposable target guard, URL query-parameter rejection, and migration-runner tests. |
| `.github/workflows/database-migration-audit.yml` and audit migration files | #73 lineage | Preserve audit migration and audit checks; ensure the workflow runs on the final integration SHA. |

The CI workflow changes are in distinct hunks (test-step insertion versus concurrency-key change), but this is not proof of a successful merged workflow. The owner-isolation test is a sequential edit: #75's stronger version must supersede #74's earlier test body.

## 3. Recommended controlled integration order

1. Start from the selected security chain endpoint #77, retaining #72→#73→#74→#75→#76→#77 ancestry.
2. Apply PR #78's migration-safety changes as a separate reviewed patch set. Do not stack competing PR #71.
3. Reconcile `.github/workflows/ci.yml`, preserving both the #78 test step and #75 concurrency change.
4. Keep #75's final owner-isolation test and #74's bootstrap, manifest and audit-owner work.
5. Verify migration manifest order/checksums and document provisioning of the NOLOGIN audit-owner role and migration-principal membership.
6. Run migration runner/target guard tests; fresh, existing-data and partial-history disposable PostgreSQL bootstrap/idempotency tests; audit-owner and append-only privilege tests; adversarial owner-isolation tests; approval, Emergency STOP, journal and settlement regressions; and all relevant workflows on one exact integration SHA.

## 4. Remaining gate

**The file-level route is mapped; the combined source candidate has not been built or tested.**

The available GitHub operations expose file, commit and tree metadata but no repository checkout or PostgreSQL execution environment. Do not claim that a documentation update or isolated PR checks complete the integration. A controlled Git checkout and disposable PostgreSQL environment are still required.

## 5. Safety boundary

No PR merged, no branch rewritten, no source integration commit created, no production database accessed or changed, no deployment or paid resource created, no credential changed, no sponsor contacted, no obligation accepted, no payment initiated, and no phone or backup operation performed.
