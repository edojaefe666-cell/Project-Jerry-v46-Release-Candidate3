# Project Jerry — Sponsorship S4 Consolidated Branch Reconciliation

**Status:** Documentation consolidation complete; runtime integration blocked pending audit/migration verification  
**Date:** 2026-12-17  
**Base:** Current PR #79 roadmap branch head `f4df4d4de7d2e8463017aa7dcaf737226fe23840`

## 1. Reconciliation result

A fresh GitHub compare was run against the exact PR heads on 2026-12-17:

- PR #79 current head: `f4df4d4de7d2e8463017aa7dcaf737226fe23840`.
- PR #80 S1 head: `3782e87bd322621c0cb712eb09e345b63033e5a3`.
- Comparing PR #79 head to PR #80 head returned **diverged**, with PR #80 two commits ahead and five commits behind. The merge base was `fb958dff0278b26263c3b38611e908966e09361e`.
- The two commits on the current PR #79 branch include a modification to `docs/JERRY_FUNDING_F1_SOURCE_MAP_THREAT_MODEL.md` (55 additions, one deletion). This is part of the newer funding-roadmap work and must not be lost.
- PR #83 S2 is one commit ahead of the old S1 head; PR #84 S3 is based on PR #83. They inherit the old branch ancestry, not the current PR #79 branch head.

## 2. Safe consolidation performed

A new branch was created from the exact current PR #79 head. The following three stage documents were copied as new, traceable commits onto that branch:

1. `docs/PROJECT_JERRY_SPONSORSHIP_S1_SOURCE_MAP_AND_THREAT_MODEL.md`
2. `docs/PROJECT_JERRY_SPONSORSHIP_S2_PERSISTENCE_CONTRACT.md`
3. `docs/PROJECT_JERRY_SPONSORSHIP_S3_INTEGRATION_GATE.md`

This is a content-level documentation consolidation, not a Git merge or cherry-pick of the old divergent commits. It preserves the current funding-roadmap changes and leaves PRs #79, #80, #83 and #84 untouched and unmerged. Original stage PRs remain available as provenance/history.

## 3. What this does not reconcile

The separate database migration and security audit PR stack remains unmerged and is not silently imported by this documentation consolidation:

- Migration/test lineage: PR #69 and PR #78.
- Audit-hardening lineage: PRs #70–#74.
- Adversarial settlement and security automation lineage: PRs #75–#77.

The actual diffs, migration manifest, migration runner, audit triggers, dedicated audit-owner role, and runtime grants must be inspected together on a proposed integration head before sponsorship migrations are authored. A documentation copy does not establish that those controls are present or compatible.

## 4. Required S4 code-integration procedure

1. Re-fetch all PR heads and states immediately before integration; this record is a dated snapshot.
2. Inspect the actual patches and changed migrations for PRs #69–#78 and #70–#77. Identify duplicate migration prefixes, migration manifest/checksum changes, and incompatible assumptions.
3. Select one migration-safety lineage and one audit-hardening lineage based on actual code and tests. Do not combine competing PR #71 and #72 audit-restoration alternatives without reviewing their diffs.
4. Build a temporary integration branch using explicit merge commits or carefully reviewed cherry-picks, preserving provenance. Never force-push or rewrite existing PR branches.
5. Run disposable PostgreSQL migration tests, role/privilege checks, append-only audit mutation-denial tests, owner-isolation tests, migration manifest/checksum verification and the repository's full CI on that exact branch.
6. Only after those checks pass, begin the sponsorship schema and store implementation as a separate draft PR. No production database migration or deployment.

## 5. Sponsorship implementation boundaries remain unchanged

- S2 relational persistence contract is a design requirement, not runtime functionality.
- First runtime slice remains server-authoritative creation/listing of pending sponsor and offer records.
- Evidence references must be private, owner-validated storage objects.
- Pledged status requires exact-term owner approval in a later stage.
- Settled status must derive from supported verified settlement and journal reconciliation; current inspected wallet adapter is Bitcoin Mainnet-specific.
- Pending and pledged values are not cash, realized revenue, reserves, or spendable balances.
- Do not add duplicate approval, wallet, ledger, task or audit systems.
- Emergency STOP must fence every future financial/external side effect.
- No sponsor outreach, offer acceptance, contract signature, payment, fiat settlement, production DB mutation, deployment or paid resource is part of this stage.
- The seeded $600 task remains demo data and is excluded from live sponsorship totals.

## 6. S4 acceptance status

- [x] Divergence between PR #79 and PR #80 measured using exact commit SHAs.
- [x] Current PR #79 funding-roadmap changes preserved as the base.
- [x] S1/S2/S3 documents consolidated onto a fresh branch without rewriting old branches.
- [x] Existing draft PRs left open and unmerged.
- [ ] Actual migration/audit patches reviewed together.
- [ ] One compatible code-integration head established.
- [ ] Disposable PostgreSQL, least-privilege, append-only audit and tenant-isolation tests pass.
- [ ] Sponsorship schema/store/API implementation begins.

**S4 decision:** Documentation ancestry is consolidated. Code-level integration is not yet verified, so no sponsorship migration or runtime register implementation is claimed complete.
