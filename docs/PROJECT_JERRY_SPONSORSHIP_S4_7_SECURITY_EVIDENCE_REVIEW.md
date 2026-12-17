# Project Jerry Sponsorship S4.7 — Security Boundary and CI Evidence Review

**Date:** 2026-12-17  
**Parent checkpoint:** S4.6 patch review commit `a6496a54bf5645e13e7ed8fa5c2adbd401faeea9`  
**Reviewed source refs:** PR #73 head `4709f731ded2dd9568a10a72a73f8069bd23a504`; PR #74 head `29bda7d5e7fe3cb95ea10da32f14c83dc56d5e48`; PR #75 head `14f2fe3a1fdd20409aacc5c8b5f7eba7686b92e9`.

## 1. What the source review confirms

### Dedicated audit ownership (#74)
Migration `0027_dedicated_security_audit_owner.sql`:
- Requires `jerry_security_audit_owner` to be NOLOGIN and without superuser, create-role, create-database, replication or BYPASSRLS attributes.
- Requires the migration principal to be able to assume the owner role; rejects an application runtime membership path to the owner.
- Transfers the three shared security audit tables to the dedicated owner.
- Grants the runtime role SELECT and INSERT on those tables, while revoking table rights from PUBLIC, runtime, and roles in the runtime membership graph.
- Transfers/checks the associated sequences and limits runtime sequence access to USAGE.
- Requires schema CREATE/USAGE for the dedicated owner, with explicit provisioning required for a non-superuser migration principal.

### Append-only protection (#73)
Migration `0026_shared_security_audit_append_only.sql` installs UPDATE/DELETE and TRUNCATE rejection triggers on the three shared audit streams, revokes mutation privileges, and grants runtime read/append access. The dedicated owner in #74 adds a separate ownership boundary: runtime cannot alter the tables or disable their triggers merely by holding ordinary DML privileges.

### Adversarial owner isolation (#75)
The SQL-managed owner-isolation integration test rejects forged cross-owner token and cost settlement attempts in both directions, including zero-usage/zero-cost attempts that would release reservations. It verifies the other owner's reserved and actual usage remain unchanged. It also checks independent operation ceilings and rate-limit buckets.

## 2. Exact-commit CI evidence observed

These are workflow results associated with the exact commit SHAs listed below, not a combined integration result.

| Commit / PR | Workflow results observed |
|---|---|
| PR #73 head `4709f731ded2dd9568a10a72a73f8069bd23a504` | Jerry Android Native Verification: success; Database Migration Audit: success; PostgreSQL Bootstrap Verification: success; Jerry CI: success |
| PR #74 head `29bda7d5e7fe3cb95ea10da32f14c83dc56d5e48` | Jerry Android Native Verification: success; Database Migration Audit: success; PostgreSQL Bootstrap Verification: success; Jerry CI: success |
| PR #75 head `14f2fe3a1fdd20409aacc5c8b5f7eba7686b92e9` | Jerry CI: success; Jerry Android Native Verification: success |

Interpretation:
- #74 has evidence that its own migration, bootstrap, audit and CI workflows passed at its exact head.
- #75 has evidence that its own CI and Android workflows passed at its exact head.
- #75's recorded workflow set does not include the PostgreSQL Bootstrap Verification or Database Migration Audit workflows shown for #74.
- None of these runs proves that the divergent migration-safety branch (#78) and the complete #72→#73→#74→#75 security chain pass together on one commit.

## 3. Security test coverage limitations to preserve

- The bootstrap test explicitly exercises fresh, existing-data and partial-history databases, repeated migration runs, audit-owner restrictions, runtime append permissions, denial of direct audit mutation and denial of direct STOP-table writes.
- The bootstrap's controlled STOP test deliberately exercises a controlled resume to verify the audited transition and lease behavior. This is a disposable test fixture, not authorization to release Jerry's real Emergency STOP.
- PR #75's owner-isolation test covers provider token/cost budgets, operation ceilings and rate limits. It is not sponsorship owner-isolation coverage; sponsorship tables and APIs do not yet exist.
- The append-only trigger migration alone is not the entire security boundary. Preserve both the trigger protections and dedicated ownership/privilege boundary.

## 4. S4.7 conclusion

**Source-level security design: substantially evidenced. Combined integration: still unverified.**

The strongest current evidence is that PR #74's exact head passed its own PostgreSQL bootstrap, migration audit and CI workflows, while PR #75's exact head passed its own CI and Android workflows. The remaining gate is a single controlled integration candidate containing migration safety plus the selected security/audit chain, with the full relevant workflows run against that exact SHA.

No claim is made that this candidate has been assembled, that all branches are compatible, or that a production database is ready.

## 5. Next required engineering action

Use a controlled Git checkout to construct the candidate without merging existing PRs or rewriting their branches. Resolve and review the shared-file overlaps, then run:
1. Migration manifest verification and migration runner/target-guard unit tests.
2. Fresh/existing/partial disposable PostgreSQL bootstrap and idempotency tests.
3. Dedicated audit-owner role and append-only privilege tests.
4. PR #75 adversarial owner-isolation tests.
5. Existing approval, Emergency STOP, journal and settlement regression tests.
6. All relevant CI workflows on the exact integration SHA.

If the environment available to the engineer cannot perform a real Git checkout and execute disposable PostgreSQL, stop at this evidence boundary rather than representing documentation or isolated PR checks as integration.

## 6. Explicit non-actions

No PR merged, no existing branch rewritten, no source integration commit created, no production database accessed or changed, no deployment or paid resource created, no credential changed, no sponsor contacted, no obligation accepted, no payment initiated, and no phone or backup operation performed.
