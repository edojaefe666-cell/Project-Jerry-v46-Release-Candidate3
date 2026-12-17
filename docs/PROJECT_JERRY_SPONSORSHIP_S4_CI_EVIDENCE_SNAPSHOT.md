# Project Jerry — Sponsorship S4 CI Evidence Snapshot

**Date:** 2026-12-17  
**Status:** Existing GitHub Actions evidence reviewed; no workflows rerun  
**Scope:** PR source heads only, not a combined integration head

## 1. PR #78 migration-runner lineage

Head: `596bff2c586f552fb0c5b9f978c4eb39d96d0f7a`

Observed workflow runs:
- Jerry CI, run `50049526066`: **success**. The run includes TypeScript lint, SQL migration runner and target guard tests, WP-01 approval decision, wallet outbox owner-isolation, stale task recovery owner-isolation, double-entry journal, tenant-isolation, release verification, and backend container build.
- PostgreSQL bootstrap, run `50049526149`: **success** on PostgreSQL 16 and 17, including fresh, existing-data and partial-history bootstrap.
- Android Native Verification, run `50049526191`: **failure** at connected-release configuration validation.

The Android job's preceding diagnostic APK build, unit tests, lint and Android 10 emulator smoke test all succeeded. The connected-release gate then rejected the checked-in Firebase project/web configuration and Android web client ID alignment. The release APK step was skipped. This is not a successful connected-release APK verification and does not prove installation on the owner's physical Android phone.

## 2. PR #72 security-state candidate

Head: `45d99f9ccaec6eaa062fdcc9d698df762eb1f986`

Observed:
- Jerry CI, run `49958316062`: **success**. Includes SQL-managed owner UID isolation integration, lint, approval decision verification, wallet outbox and task recovery isolation, journal and tenant-isolation gates, release verification and backend container build.
- Android Native Verification: **success** on that branch snapshot.

## 3. PR #74 audit-owner stack

Head: `29bda7d5e7fe3cb95ea10da32f14c83dc56d5e48`

Observed:
- Jerry CI, run `49958542100`: **success**. Includes SQL-managed owner UID isolation integration, TypeScript lint, approval, wallet outbox and stale task recovery checks, double-entry journal and tenant-isolation gates, release verification and backend container build.
- PostgreSQL bootstrap, run `49958542078`: **success** on PostgreSQL 16 and 17, including fresh, existing-data and partial-history bootstrap.
- Database Migration Audit, run `49958542046`: **success**.
- Android Native Verification, run `49958542187`: **success**.

This is useful evidence that the PR #70–#74 lineage has a passing workflow snapshot. It is not proof that the separate PR #69/#78 migration runner has been combined with it or that the combined branch passes.

## 4. PR #75 adversarial owner-settlement tests

Head: `14f2fe3a1fdd20409aacc5c8b5f7eba7686b92e9`

Observed:
- Jerry CI, run `49958576478`: **success**.
- Android Native Verification, run `49958576391`: **success**.

The PR #75 CI result is evidence that its restored cross-owner settlement assertions passed in its own ancestry. The exact final combined integration head still needs to run them again.

## 5. Interpretation

The workflow evidence supports these limited conclusions:
1. The PR #69/#78 migration runner and target guard test suite passed on PR #78's own head.
2. PostgreSQL 16/17 bootstrap tests passed on PR #78 and PR #74 heads.
3. SQL-managed owner UID isolation and the PR #74 security/audit stack passed on PR #74's own head.
4. PR #75's adversarial settlement test additions passed on PR #75's own head.
5. The Android 10 emulator smoke test passed in the PR #78 Android job, but its connected-release config gate failed. PR #74's branch had a successful Android workflow after its separate Firebase/Android configuration changes.

These are separate commits and branches. **No evidence here establishes that the combined migration + PR #72 + PR #73 + PR #74 + PR #75 + PR #78 candidate passes as one integration head.**

## 6. Next verification gate

- Selectively reconcile PR #69/#78 with PR #70–#75, excluding unrelated Firebase/Android changes unless explicitly reviewed as a separate release-configuration fix.
- Resolve the connected-release configuration mismatch on the candidate branch and verify both checked-in Firebase web configuration and Android `default_web_client_id` are identical to the intended Jerry Firebase project configuration.
- Run the migration manifest/checksum verifier, SQL migration runner tests, PostgreSQL 16/17 bootstrap, append-only audit mutation-denial tests, dedicated audit-owner role/grant tests, owner isolation, PR #75 adversarial settlement tests, and PR #72 restore/reactivation/STOP tests on the exact candidate SHA.
- Record run IDs and results. Do not claim success from constituent PRs alone.

## 7. Non-actions

No workflow was rerun, no release APK was signed or published, no emulator or physical phone was modified, no production database or role was touched, no migration was executed against production, and no PR was merged.
