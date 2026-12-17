# Project Jerry — Sponsorship S3 Integration Gate

**Status:** Repository ancestry and implementation gate; no runtime changes  
**Date:** 2026-12-17  
**Parent:** Sponsorship S2 persistence contract (PR #83)

## 1. Why this gate exists

S2 specifies owner-scoped sponsorship persistence and requires append-only lifecycle events, protected by database-level controls. The repository currently has multiple open, unmerged PR stacks. A sponsorship migration built on only one stack could accidentally omit migration runner protections, append-only audit enforcement, or runtime-role hardening.

This gate records the actual ancestry observed before any sponsorship migration is authored. It is not approval to merge any PR, deploy, or mutate a production database.

## 2. Observed open PR stacks

All PRs below were queried on 2026-12-17. All were open and unmerged at inspection time.

### Migration/test gate stack
- PR #69: `fix/fail-closed-sql-migration-execution-gate-20261215`, head `da751a1c44381610486f57176a34464a1a5a3ab9`, base `work/android-2az7-launch-readiness-20261214`.
- PR #78: `fix/test-sql-migration-target-guard-20261217`, head `596bff2c586f552fb0c5b9f978c4eb39d96d0f7a`, based on PR #69 head.
- PR #79: sponsorship roadmap, current head `f4df4d4de7d2e8463017aa7dcaf737226fe23840`, based on PR #78 head.
- PR #80: S1 source map, head `3782e87bd322621c0cb712eb09e345b63033e5a3`, base branch is PR #79 branch at base SHA `bf44f1c68469f212b65fac1556bfbfa2cfbc191d`.
- PR #83: S2 persistence contract, head `d3b5d9184b62c6e9b04eefbfc146a408e2ab35d9`, based on PR #80 head.

**Ancestry warning:** PR #79's current head (`f4df4d4...`) is newer than the base SHA recorded by PR #80 (`bf44f1c...`). PR #80/83 therefore do not automatically include every current PR #79 branch change. Refresh and reconcile this delta before implementation.

### Security audit / Android stack
- PR #70: migration coverage, head `f95248734b6a834e863b1423efe167e2e7fa6f02`.
- PR #71: append-only audit restore, head `8aa082654d120bbc99258ba673de78bfcb1a82da`, based on PR #70.
- PR #72: security audit restore rebased, head `45d99f9ccaec6eaa062fdcc9d698df762eb1f986`, based on PR #70.
- PR #73: append-only shared security audits, head `4709f731ded2dd9568a10a72a73f8069bd23a504`, based on PR #72.
- PR #74: dedicated security audit owner, head `29bda7d5e7fe3cb95ea10da32f14c83dc56d5e48`, based on PR #73.
- PR #75: adversarial owner settlement isolation, head `14f2fe3a1fdd20409aacc5c8b5f7eba7686b92e9`, based on PR #74.
- PR #76: CodeQL/Dependabot baseline, head `8ea73004687120abea53ca3eadf1c061ae896967`, based on PR #75.
- PR #77: Android APK signature verification, head `47ad8a7abac2c935025f96d3c57fc84299e2ab74`, based on PR #76.

**Ancestry warning:** PRs #70–#77 are a separate chain from PR #78/#79/#80/#83. The sponsorship design branch does not inherit the append-only audit and dedicated audit-owner changes from PRs #73/#74. The migration coverage stack is also not inherited merely because both stacks are open and individually mergeable.

## 3. Required reconciliation before a sponsorship migration

1. Re-query PR state, base/head SHAs, mergeability and checks; do not rely on this snapshot after branch movement.
2. Compare the migration manifest and migration runner across PR #69/#70/#78 ancestry. Resolve any migration prefix, checksum, or runner differences before allocating the next migration identifier.
3. Verify that the audit-hardening changes in PRs #73/#74 are still correct and compatible with the current approval schema and runtime privilege model.
4. Build one reviewable integration branch containing the selected migration-safety and audit-hardening changes plus the sponsorship docs. Use explicit merge/cherry-pick commits with preserved provenance; never rewrite or force-push another open PR branch.
5. Run the repository's disposable PostgreSQL migration suite, role/privilege assertions, append-only audit tests, tenant isolation tests and migration checksum checks on that exact integration head.
6. Only then author the sponsorship migration and store layer. Keep the implementation PR draft until all focused CI checks pass.

## 4. S3 implementation boundaries

After reconciliation, implement only:
- owner-scoped sponsor and offer records;
- evidence references to owner-validated private storage objects;
- server-owned creation/listing of pending records;
- immutable append-only lifecycle event foundation;
- read-only owner-authenticated register API.

Do not implement pledged or settled state transitions in this stage. Do not add fiat settlement, bank integrations, contract acceptance, sponsor outreach, payment execution, wallet balances, or venture-level journal attribution. Pending/pledged amounts remain excluded from cash, realized revenue, reserve and spendable balances.

Generic workspace sync must not accept sponsorship-shaped client state. The shared high-impact approval system, journal, wallet, task engine, audit controls and Emergency STOP remain the only authorities for their existing responsibilities.

## 5. Gate status

- [x] Current open PR ancestry inspected.
- [x] Separate migration and audit-hardening stacks identified.
- [x] Sponsorship S2 design linked to its exact parent head.
- [ ] PR #79 → #80 base delta reconciled.
- [ ] Migration safety and audit-hardening ancestry integrated by explicit, reviewable commits.
- [ ] Disposable PostgreSQL and security checks pass on one exact combined head.
- [ ] Sponsorship schema/store/API implementation begins.

**Decision:** Do not author or run a sponsorship database migration until the branch ancestry and database audit/role controls are reconciled. This is a safety sequencing constraint, not a claim that Jerry is production-ready.
