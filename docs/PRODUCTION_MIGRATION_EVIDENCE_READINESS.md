# Production SQL Migration Evidence Readiness

Status: planning checklist only — not production authorization.

## Purpose and limits

This document defines the evidence and safeguards required before a separately authorized, read-only production migration-ledger reconciliation may be considered.

This stage does not connect to any production system, request or store production credentials, inspect production data, change database permissions, run migrations, repair schema, or authorize deployment.

The current `scripts/inspect-sql-migration-ledger.ts` CLI is intentionally restricted to `NODE_ENV=test` and disposable database names matching the `jerry_test`, `jerry_ci`, `jerry_disposable`, or `jerry_bootstrap` prefixes. Do not bypass or weaken that restriction for production use. A future production inspection mechanism, if approved, must be separately designed, reviewed, tested, and explicitly authorized.

## Repository evidence baseline

At the time this checklist was prepared:

- Branch: `work/wp-01-owner-isolation-stage-2ae`
- Reviewed commit: `2e5916edb38b170e400cd298b8448474446f979d`
- Migration manifest: `drizzle/migration-manifest.json`
- Manifest inventory: 28 numbered SQL migration files.
- All manifest entries are `legacy_unverified`.
- Manifest SHA-256 values anchor the repository snapshot; they do not establish historical execution.
- The migration ledger records migration filenames and application timestamps, not checksums of the SQL bytes executed.
- Existing CI verifies the inspector against disposable PostgreSQL 16 and 17 databases; this is not production evidence.

Reconfirm the branch, commit, manifest validation result, and CI run links at the time of any future review. Do not treat the values above as a substitute for a fresh source review.

## Evidence required before any production inspection

### A. Authorization and target identity

- [ ] Written, explicit owner authorization for a read-only inspection, separate from this planning approval.
- [ ] Named accountable database owner and independent reviewer.
- [ ] Exact production environment, database, host identity, and intended schema scope confirmed through an approved inventory source.
- [ ] Maintenance/change window and operational contact recorded.
- [ ] Explicit statement that no migration, DDL, DML, repair, grant, revoke, or deployment is authorized.
- [ ] No credentials, tokens, connection strings, private keys, or secret values included in the evidence package.

### B. Access and connection safeguards

- [ ] DBA provisions a dedicated least-privilege identity for the approved inspection only.
- [ ] Identity is read-only at the database level and has only the catalog and ledger read access required by the reviewed query plan.
- [ ] Confirm the connection target independently before connecting; do not rely solely on an environment variable or copied URL.
- [ ] Require verified TLS where supported; reject untrusted certificates.
- [ ] Use an approved secret manager and short-lived credentials; never paste secrets into chat, logs, issue comments, or evidence files.
- [ ] Enforce read-only transaction/session behavior and verify it before querying application tables.
- [ ] Record the database server version and a non-secret target identifier.
- [ ] Define query timeout, statement timeout, lock timeout, connection timeout, and an abort procedure.
- [ ] Confirm the planned queries cannot acquire write locks or invoke functions with side effects.

### C. Recovery and operational safety

- [ ] Confirm a recent successful backup and point-in-time recovery coverage with the database owner.
- [ ] Confirm backup retention and restore ownership.
- [ ] Record the latest restore-test evidence and date; a backup-success status alone is not a restore test.
- [ ] Confirm no active migration or deployment is in progress.
- [ ] Agree on stop conditions and escalation contacts before the inspection.
- [ ] Do not initiate a backup, restore, failover, maintenance action, or migration as part of this read-only stage.

### D. Repository and migration evidence

- [ ] Pin the exact reviewed Git commit and branch; preserve the commit SHA.
- [ ] Run the repository migration-manifest validator against that exact commit and retain its output.
- [ ] Preserve the manifest file and its SHA-256 digest.
- [ ] Preserve the complete numbered migration filename inventory and file hashes.
- [ ] Obtain any historical release artifacts, deployment records, migration logs, prior schema snapshots, and DBA change records that can substantiate actual execution.
- [ ] For each legacy migration, record provenance as verified only when supported by independent historical evidence. Otherwise retain `legacy_unverified`.
- [ ] Do not infer execution from a file's presence, timestamp, manifest checksum, current schema, or a CI bootstrap result.

### E. Read-only database evidence to collect, if separately authorized

- [ ] Database identity and PostgreSQL version, excluding secrets and sensitive host details.
- [ ] Presence and definition of `public.app_sql_migrations`.
- [ ] Complete `migration_name` and `applied_at` ledger rows, with timestamps normalized and timezone recorded.
- [ ] Relevant schema/table/column/constraint/index/sequence inventory from PostgreSQL catalogs.
- [ ] Object ownership and privilege metadata relevant to the migration-managed schema.
- [ ] Collection time, query/tool version, exact repository commit, and evidence hashes.
- [ ] Evidence is minimized: exclude application row contents, credentials, personal data, and unrelated schemas.

The existing ledger inspector compares repository filenames, manifest inventory, and ledger names. It does not validate the historical SQL bytes, SQL effects, schema equivalence, or production readiness. Any schema-catalog comparison requires a separately reviewed specification and must remain read-only.

## Reconciliation rules

Classify findings without automatically changing the database:

- **PASS** — only when the approved comparison has no unexplained discrepancies and all evidence prerequisites are met.
- **WARN** — legacy provenance remains unverified, evidence is incomplete, or an item requires human interpretation.
- **FAIL** — ledger entries have no matching repository/manifest file, invalid ledger names exist, or a material unexplained discrepancy is found.
- **ERROR / INDETERMINATE** — target identity, permissions, query completeness, evidence integrity, or connection safety cannot be established.

Specific handling:

- A repository migration absent from the ledger is not proof of failure; it may be pending, historically renamed, or represented by a different deployment artifact. Stop for review; do not apply it.
- A ledger entry without a matching repository file or manifest entry is a stop condition requiring historical artifact recovery and owner review.
- A manifest entry absent from the repository is a repository-integrity failure.
- Matching filenames and timestamps do not prove that the exact current SQL bytes were executed.
- Since the ledger has no per-migration checksum, do not claim historical SQL-byte verification from ledger data.
- A matching migration ledger does not prove that the current database schema is equivalent to the expected schema.
- Do not automatically rename ledger entries, insert missing entries, delete unexpected entries, rerun migrations, or repair schema.

## Stop conditions

Stop immediately and preserve the evidence collected so far if:

- The target cannot be independently identified.
- The connection identity has write privileges or its privileges cannot be verified.
- Read-only transaction enforcement cannot be confirmed.
- TLS identity verification fails.
- A query unexpectedly attempts a write or requires elevated privileges.
- A migration/deployment is active or the inspection could interfere with one.
- The ledger is missing, malformed, or materially inconsistent.
- Query results are truncated, incomplete, or cannot be tied to the pinned repository commit.
- Any request is made to repair, mutate, or bypass a safeguard during the inspection.

Report the stop reason. Do not attempt an automatic fix.

## Required evidence package and acceptance

The future evidence package should contain:

1. Authorization record and named reviewers.
2. Target identity attestation (non-secret).
3. Read-only access and TLS verification record.
4. Backup/PITR and restore-test attestations.
5. Pinned repository commit, manifest validation output, and file hashes.
6. Raw, access-controlled read-only ledger/catalog query outputs.
7. Reconciliation report with every discrepancy classified.
8. Evidence integrity hashes, collection timestamps, tool versions, and reviewer sign-off.
9. Explicit limitations and unresolved historical provenance.

Acceptance of a future read-only reconciliation requires independent review of the evidence package and explicit owner sign-off. Any remediation, migration execution, privilege change, production code change, merge, or deployment requires a separate proposal and separate authorization.

## Current disposition

**Planning checklist prepared; production inspection not authorized or performed.**

Production migration history, production ledger consistency, and live schema equivalence remain unverified.
