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
- [ ] Identity has only the approved catalog and ledger read access; no ownership, superuser, role administration, schema creation, or write capability.
- [ ] Obtain an independently reviewed DBA privilege matrix for the exact query set.
- [ ] Verify authenticated/current role, inherited memberships, elevated role attributes, database/schema/object privileges, ownership, and effective privileges after inheritance. Do not use SET ROLE to make checks pass.
- [ ] Re-check role memberships, elevated attributes, ownership, and effective privileges after collection; abort as INDETERMINATE if relevant state changed or cannot be established.
- [ ] Confirm the connection target independently before connecting and again before finalizing; do not rely solely on an environment variable or copied URL.
- [ ] Require TLS certificate-chain and hostname verification against the exact DBA-attested endpoint (verify-full semantics), approved trust roots, explicit expected hostname/SNI, and mandatory current certificate-revocation checking. Reject invalid, expired, untrusted, hostname-mismatched, revoked, stale, missing, malformed or unverifiable revocation status; no soft-fail, encryption-only mode or insecure fallback. Validate exact driver/libpq/OpenSSL behavior and CRL lifecycle under `docs/PRODUCTION_INSPECTOR_POSTGRES_TLS_COMPATIBILITY_DESIGN.md`.
- [ ] Use an approved secret manager and short-lived credentials; never paste secrets into chat, logs, issue comments, command-line arguments, or evidence files.
- [ ] Enforce an explicit read-only transaction and verify its state before, during, and after evidence collection.
- [ ] Record the database server version and a non-secret target identifier; prove the source role is primary and the server is not in recovery/hot-standby mode at pre/during/post checkpoints. The initial SERIALIZABLE profile rejects standby targets.
- [ ] Define connection, statement, lock, idle-transaction, and transaction-duration bounds and an abort procedure.
- [ ] Use one bounded connection where practicable, deterministic cleanup, and no automatic retries that can change target or widen scope.
- [ ] Execute only reviewed, version-controlled static SQL templates with stable identifiers, hashes, deterministic ordering, bounded results, and documented privileges.
- [ ] Prohibit caller-supplied/dynamic SQL, arbitrary expressions/identifiers, unreviewed functions, SECURITY DEFINER routines, extension functions, stored procedures, and unreviewed views/catalog helpers. Review all query dependencies and built-in expressions for side effects and volatility.

### C. Recovery and operational safety

- [ ] **Mandatory default go/no-go gate:** confirm a recent successful backup appropriate to the target and inspection window, verified PITR coverage/recovery window, backup retention, and named restore ownership.
- [ ] Record recent restore-test evidence and its date; a backup-success status alone is not a restore test.
- [ ] If any prerequisite is absent or an exception is sought, do not proceed under the default gate. An exception requires a separate, explicit written decision by both the accountable owner and DBA, recorded in the inspection authorization before connection or credential provisioning. The record must identify each waived/modified item, inspection-specific rationale, risk assessment, compensating safeguards, approvers, scope, and validity window. Silence, schedule pressure, or operator judgment is not a waiver. If the decision is absent, ambiguous, or not approved by both parties, all prerequisites remain mandatory.
- [ ] Do not initiate a backup, restore, PITR operation, failover, or other database change as part of this read-only inspection. Such activity is outside scope and requires separate approval.
- [ ] Use only the exact owner/DBA-authorized primary target for the initial SERIALIZABLE READ ONLY DEFERRABLE profile. Hot standby/read-replica inspection is out of scope; do not downgrade isolation or switch targets. A future standby profile requires a separate technical design and owner/DBA approval.
- [ ] If primary inspection is necessary, obtain separate explicit owner and DBA approval for that exact target, an agreed maintenance/change window, and a named operational contact. Apply stricter resource bounds and confirm no migration, deployment, failover, incident response, or operational alert makes inspection unsafe.
- [ ] Define how endpoint/failover changes, grants/role changes, and migration/deployment activity are prevented or detected during the full inspection window; check before and after collection.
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
- [ ] Object ownership and effective privilege metadata relevant to every queried object and routine.
- [ ] Collection time, query/tool/template versions and hashes, exact repository commit, target attestation, transaction/snapshot metadata, and evidence hashes.
- [ ] Deterministic ordering for all result sets; if pagination is required, stable keyset ordering, page boundaries, and gap/duplicate checks.
- [ ] Record expected and actual row counts where independently available, returned counts, query completion, truncation state, server version, timestamps, and timezone.
- [ ] Define whether ledger and catalog evidence must share one consistent snapshot; if so, use one bounded read-only transaction with documented isolation and do not mix snapshots silently.
- [ ] Re-check target identity, read-only state, and effective privileges before finalizing. Any unexpected endpoint/failover, privilege/grant change, or migration/deployment activity aborts the run.
- [ ] Evidence is minimized: exclude application row contents, credentials, personal data, and unrelated schemas.

The existing ledger inspector compares repository filenames, manifest inventory, and ledger names. It does not validate the historical SQL bytes, SQL effects, schema equivalence, or production readiness. Any schema-catalog comparison requires a separately reviewed specification and must remain read-only.

## Reconciliation rules

The status contract in `docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md`, section 8 (as clarified by sections 14.5 and 14.8), is the sole normative definition. The five-state definitions reproduced below are a controlled operational copy for checklist users, not an independent or competing contract. Whenever design section 8 changes, this copy must be updated in the same coordinated documentation change and reviewed for exact semantic equivalence. If any wording differs or conflicts, design section 8 governs; do not resolve a conflict by weakening its controls or status precedence.

- **PASS** — required evidence was collected completely, target/access/read-only controls were verified, and the defined comparison found no unexplained discrepancy. PASS is limited to the specifically authorized comparison, query set, evidence scope, and snapshot; it is not production-readiness, historical-execution, or schema-correctness certification.
- **WARN** — evidence is complete enough to report, but legacy provenance remains unverified or a documented non-fatal ambiguity requires human interpretation.
- **FAIL** — a material, supported discrepancy is present, such as a ledger entry without a matching repository/manifest artifact or a manifest integrity failure, provided collection controls and evidence completeness are otherwise valid.
- **ERROR** — a technical failure occurred or a required query could not be completed safely.
- **INDETERMINATE** — target identity, privilege state, TLS identity, read-only enforcement, completeness, snapshot consistency, or evidence integrity could not be established.

Safety-control failures and incomplete/truncated evidence must never be downgraded to WARN or PASS. ERROR or INDETERMINATE takes precedence when the validity or completeness of evidence cannot be established; FAIL applies to a material discrepancy only when the evidence and collection controls are otherwise valid. WARN is reserved for complete-enough evidence with a non-fatal ambiguity.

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
- Query results are truncated, incomplete, inconsistently snapshotted, missing pages, or cannot be tied to the pinned repository commit.
- Effective privileges, TLS peer identity, endpoint identity, or post-collection checks cannot be established.
- A grant/role change, unexpected endpoint/failover change, or migration/deployment activity occurs during collection.
- The approved encrypted evidence store, access policy, retention rule, or integrity mechanism is unavailable.
- Any request is made to repair, mutate, or bypass a safeguard during the inspection.

Report the stop reason. Do not attempt an automatic fix.

## Required evidence package and acceptance

The future evidence package should contain:

1. Authorization record and named reviewers.
2. Target identity attestation (non-secret).
3. Read-only access, effective-privilege matrix, and full TLS peer-identity verification record.
4. Backup/PITR and restore-test attestations, unless an explicit owner/DBA decision recorded in the authorization documents a different prerequisite.
5. Pinned repository commit, manifest validation output, and file hashes.
6. Raw ledger/catalog outputs stored only in the approved encrypted, access-controlled evidence location; never as public repository content, public CI artifacts, issue attachments, chat messages, or unrestricted logs.
7. A separate sanitized summary containing only minimum review details.
8. Reconciliation report with every discrepancy classified under the authoritative status contract.
9. Query-template identifiers/hashes, snapshot and completeness metadata, source role/freshness, evidence hashes, collection timestamps, tool versions, and reviewer sign-off.
10. Evidence access/export audit, retention/deletion policy, encryption/key-management details, and explicit limitations/unresolved historical provenance.

Acceptance of a future read-only reconciliation requires independent review of the evidence package and explicit owner sign-off. Any remediation, migration execution, privilege change, production code change, merge, or deployment requires a separate proposal and separate authorization.

## Current disposition

**Planning checklist prepared; production inspection not authorized or performed.**

Production migration history, production ledger consistency, and live schema equivalence remain unverified.


## Cross-document alignment note — Stage 2AZ.3.29F

The production inspector design specification, especially sections 14.1–14.8, supplies the detailed control requirements and section 8 supplies the authoritative five-state status contract. This checklist is intended to be consistent with that contract and must not weaken it.

Backup/PITR and restore-test evidence remain mandatory by conservative default. An owner/DBA decision is still required to confirm whether these are mandatory go/no-go prerequisites for a strictly read-only inspection. Until that decision is explicitly recorded in the future inspection authorization, the checklist requirements remain in force.

The threat-model review's original conclusion is preserved as the historical assessment. Its follow-up addendum records that the eight design clarification topics were incorporated into the design specification; it does not represent a new independent security review, implementation approval, or production authorization.
