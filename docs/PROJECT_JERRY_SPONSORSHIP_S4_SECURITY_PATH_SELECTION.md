# Project Jerry — Sponsorship S4 Security-Path Selection Record

**Status:** Static source comparison and candidate selection; not a merge authorization  
**Date:** 2026-12-17  
**Base:** Sponsorship S4 consolidated branch at `4b4d35bbb36c24b0eb306453cd65bccac999fbee`

## 1. Fresh PR state

At review time, GitHub reported:
- PR #71 open, unmerged; head `8aa082654d120bbc99258ba673de78bfcb1a82da`, base SHA `351a938f39be216873d77bc16ef3d8c34c0e7651`.
- PR #72 open, unmerged; head `45d99f9ccaec6eaa062fdcc9d698df762eb1f986`, base SHA `f95248734b6a834e863b1423efe167e2e7fa6f02`.
- PR #73 open, unmerged; based on PR #72 head.
- PR #74 open, unmerged; based on PR #73 head.
- PR #75 open, unmerged draft; based on PR #74 head.
- PR #78 open, unmerged draft; based on PR #69 head.
- Sponsorship PRs #85 and #86 remain open, draft and unmerged.
- Corrective PR #87 remains open, draft and unmerged. Its base is the accidental documentation commit on `main`; therefore the accidental document is still present on `main` pending review and merge of #87.

These are snapshots and must be refreshed before any future integration action.

## 2. PR #71 versus PR #72

### Shared objective

Both PR #71 and PR #72 change the shared security backup-restore behavior so a restore does not erase the live security audit chain. Imported audit records are retained as legacy/untrusted archive evidence rather than being appended as verified live-chain entries. Both add assertions that pre-restore audit history survives and that the live chain remains verifiable.

### PR #71 scope

PR #71 modifies:
- `src/db/approvalStore.ts`
- `src/db/approvalStore.integration.test.ts`

It preserves existing live audit rows, stops deleting the legacy archive, and inserts imported backup records into the archive idempotently. Its restore integration test checks that the prior marker and restore event remain in the verified chain and that imported backup material is archived.

### PR #72 scope

PR #72 includes the same core audit-preserving restore behavior, and extends the path with:
- Owner-scoped advisory transaction locking around shared approval, contact and restore mutations.
- Restored contacts forced to `revoked`, regardless of the status recorded in the backup.
- Fresh, exact-contact-scope, one-time owner approval before reactivation.
- Emergency STOP execution lease around the contact reactivation endpoint.
- UI flow to request, approve and consume the exact contact reactivation authorization.
- Tests for no-approval reactivation, wrong-contact approval, one-time consumption, and restore/reactivation races.
- Revised integration-test cleanup to avoid deleting immutable audit rows.

### Selection

**Preferred candidate for further integration review: PR #72. Do not stack PR #71 on top of PR #72.**

Reason: PR #72 contains the audit-preserving restore behavior and adds the contact reactivation authorization, STOP fencing and concurrency protections. PR #71 is an earlier/narrower alternative, not an independent prerequisite. Importing both risks duplicate or conflicting edits to the same restore implementation and tests.

This is a source-level candidate selection only. It does not claim PR #72 is proven correct or approved for production. PR #72 still requires the exact final integration tests and review described below.

## 3. Remaining PR #72 review risks

1. **Audit test fixture cleanup:** PR #72 avoids deleting append-only audit rows in cleanup. This is compatible with immutable evidence, but it leaves per-test owner-scoped audit/archive rows in the disposable database. Verify test isolation and cleanup strategy without weakening append-only guarantees.
2. **Advisory lock key:** `hashtext(ownerUid)` is a 32-bit key. Collisions can cause unrelated owners to serialize (availability/performance issue), though they do not by themselves grant cross-owner access. Consider a stable two-key advisory-lock scheme or another collision-resistant owner-lock mapping, and test concurrent owners.
3. **Lock ordering:** Confirm every mutation path uses the same owner lock and lock order. In particular, review owner identity derivation on all approval decisions and ensure the authenticated actor is constrained to the target owner.
4. **STOP semantics:** The route acquires the shared execution lease for reactivation; verify the lease is acquired before any mutation and that lease failure leaves approval/contact state unchanged.
5. **UI state:** The browser checks the approved-approval list for convenience, but server-side exact scope, owner, expiry, status and one-time consumption remain authoritative. Test stale UI state, expired approvals, duplicate submissions and owner switching.
6. **Restore race:** Verify the concurrency test actually exercises both transaction orderings, not just a single scheduler outcome; assert both approval and contact final states.
7. **Audit schema dependency:** The preserved audit chain still requires the append-only and dedicated-owner database controls from PRs #73/#74 to be verified together with the selected runtime code.

## 4. Integration candidate lineage

Candidate lineage for the next disposable integration branch:

1. Current sponsorship S4 consolidated base: `4b4d35bbb36c24b0eb306453cd65bccac999fbee`.
2. Migration runner hardening lineage: PR #69 → PR #78.
3. SQL-managed migration inventory/ownership baseline: PR #70.
4. Security-state candidate: PR #72 (not PR #71).
5. Append-only audit: PR #73.
6. Dedicated audit owner: PR #74.
7. Adversarial owner-settlement tests: PR #75.

This is a proposed review order, not yet a compatible combined branch. PR #69/#78 and PR #70–#75 ancestry must be reconciled explicitly. Do not assume PR #75 contains migration-runner changes or that the branches can be combined without conflicts.

## 5. Verification still required

Before a sponsorship migration or runtime API is authored:
- Inspect complete migration manifests and exact SQL files from the selected candidate heads.
- Confirm migration prefixes, checksums, duplicate-prefix allowlists, and journal semantics on one exact branch.
- Review PR #72's complete implementation and tests with the selected migration runner and audit-role schema.
- Verify the dedicated audit-owner role provisioning against actual Neon migration/runtime role capabilities, without connecting to or modifying production.
- Run disposable PostgreSQL bootstrap and upgrade tests, including partially migrated states.
- Test append-only UPDATE/DELETE/TRUNCATE denial using the runtime role; test allowed append path.
- Test audit owner/runtime membership and grant boundaries.
- Test owner isolation, approval exact-scope binding, STOP fencing and concurrent restore/reactivation.
- Run full CI and record results against the exact final integration SHA.

## 6. Explicit non-actions

No PR was merged or closed. No branch was force-pushed or rewritten. No code was cherry-picked. No migration was executed. No production database, hosting service, credential, Android installation, backup or financial record was changed. No sponsor outreach, offer acceptance, signature or payment was performed.

**Decision:** Use PR #72 as the sole security-state candidate for further disposable integration review; retain PR #71 as an unmerged alternative/reference. Do not begin sponsorship runtime implementation until the combined migration, audit, STOP and tenant-isolation test gate passes.
