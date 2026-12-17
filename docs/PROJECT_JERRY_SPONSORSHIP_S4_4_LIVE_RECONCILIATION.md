# Project Jerry Sponsorship S4.4 — Live Branch and CI Reconciliation

**Checked:** 2026-12-17  
**Purpose:** Record the refreshed GitHub ancestry and CI evidence before attempting a combined migration/security integration.  
**Scope:** Documentation and verification planning only. No merge, deployment, production database operation, paid resource, sponsor communication, financial acceptance, or payment.

## 1. Refreshed pull-request state

At the time of inspection, PRs #69–#80 and #83–#90 were open, unmerged, and reported mergeable by GitHub. All remain draft except PR #70–#74, which are not draft. Mergeable is a GitHub estimate, not proof that the full combined change set passes tests.

## 2. Migration-safety ancestry

- PR #69 head: `da751a1c44381610486f57176a34464a1a5a3ab9`, based on `work/android-2az7-launch-readiness-20261214`.
- PR #78 head: `596bff2c586f552fb0c5b9f978c4eb39d96d0f7a`, based on PR #69.
- PR #78 adds a disposable-loopback SQL migration target guard and associated tests. It does not include the sponsorship schema.

## 3. Security/audit ancestry decision

- PR #70 head: `f95248734b6a834e863b1423efe167e2e7fa6f02`.
- PR #71 head: `8aa082654d120bbc99258ba673de78bfcb1a82da`; compare against PR #70 reports 2 commits ahead and 4 behind.
- PR #72 head: `45d99f9ccaec6eaa062fdcc9d698df762eb1f986`; compare against PR #70 reports 7 commits ahead and 0 behind.
- PR #73 head: `4709f731ded2dd9568a10a72a73f8069bd23a504`, based on PR #72.
- PR #74 head: `29bda7d5e7fe3cb95ea10da32f14c83dc56d5e48`, based on PR #73.

For the next integration candidate, use the PR #72 → #73 → #74 path for review. Do not stack PR #71 on top of PR #72. This is a branch-selection recommendation, not an approval to merge any PR.

## 4. CI evidence observed for exact heads

| Commit | Observed workflow results |
|---|---|
| PR #69 head | PostgreSQL bootstrap: success; Jerry CI: success; Android Native Verification: failure |
| PR #70 head | Database Migration Audit: success; Jerry CI: success; Android Native Verification: success |
| PR #71 head | Jerry CI: success; Android Native Verification: failure |
| PR #72 head | Jerry CI: success; Android Native Verification: success |
| PR #73 head | Android Native Verification, Database Migration Audit, PostgreSQL Bootstrap, Jerry CI: success |
| PR #74 head | Android Native Verification, Database Migration Audit, PostgreSQL Bootstrap, Jerry CI: success |
| PR #78 head | Jerry CI: success; PostgreSQL Bootstrap: success; Android Native Verification: failure |

These are the workflow runs returned for the listed commit SHAs and pull-request event. They do not constitute a combined-branch test. The Android failures are not sponsorship acceptance criteria, but remain independent release blockers and must not be hidden.

## 5. Integration gate

The migration-safety and security/audit stacks have different ancestry. A clean integration candidate must preserve both histories and include, at minimum:

1. PR #69 migration execution fail-closed changes.
2. PR #78 disposable loopback database target guard.
3. PR #70 migration coverage audit, after checking whether all of its Android/Firebase edits are in scope.
4. PR #72 security-state changes.
5. PR #73 append-only shared audit protections.
6. PR #74 dedicated audit database ownership and runtime privilege boundary.
7. Relevant PR #75 adversarial owner-isolation tests.

Before creating a combined commit, compare the exact trees and inspect conflicting changes in migration runner, package scripts, CI workflow, approval store, and audit migrations. Do not infer compatibility from independent PR checks or GitHub's mergeable flag.

Run the complete migration/bootstrap and security integration suite on a disposable loopback PostgreSQL target. Assert that the test guard rejects remote/non-loopback database URLs, migration order is deterministic, audit rows cannot be updated/deleted/truncated by the runtime role, audit owner privileges are isolated, and cross-owner settlement/approval attempts fail closed.

## 6. Sponsorship implementation remains gated

No sponsorship runtime schema/API is introduced by this checkpoint. Once the integration gate passes, sponsorship implementation should begin with pending records only, owner-scoped evidence references, read-only listing, and strict separation of pending/pledged/settled values. No client-authored lifecycle status, offer acceptance, contract signature, outreach, spending, or fiat settlement is authorized by this document.

Pending and pledged amounts must never be represented as settled cash, realized revenue, wallet balance, reserve, runway, or spendable funds. All eventual financial side effects must reuse the existing high-impact approval, journal, audit, and Emergency STOP controls.

## 7. Explicit non-actions

No existing PR was merged or rewritten. No production database was queried for mutation or changed. No service was deployed. No paid resource or credential was created or changed. No sponsor was contacted, no obligation accepted, and no payment initiated. Phone data and the verified encrypted backup remain outside this work.
