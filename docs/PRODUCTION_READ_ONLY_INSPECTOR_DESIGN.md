# Production Read-Only Migration Inspector — Design Specification

Status: design only — no implementation or production authorization.

## 1. Purpose and boundary

Specify a future, separately reviewed mechanism for collecting production migration-ledger and schema-catalog evidence without changing the target database.

This specification does not authorize a production connection, credential request, query, permission change, migration, repair, code implementation, merge, or deployment. Any implementation and any actual production inspection require separate proposals and explicit owner authorization.

The existing scripts/inspect-sql-migration-ledger.ts remains restricted to NODE_ENV=test and disposable database names. Its guard must not be weakened, bypassed, or repurposed. A future production inspector must be a separate entry point with an independently reviewed safety boundary.

## 2. Non-goals

The inspector must never:
- Apply, replay, repair, rename, insert, update, or delete migration-ledger records.
- Create, alter, drop, truncate, or otherwise modify database objects.
- Change grants, roles, ownership, configuration, extensions, or persistent database settings.
- Call migration runners, application startup paths, repair utilities, or arbitrary caller-supplied SQL.
- Treat matching filenames, timestamps, manifest hashes, or CI results as proof of historical SQL execution.
- Claim live schema correctness, production release readiness, or verified legacy provenance merely because inspection completes.
- Connect when target identity, TLS identity, access level, or read-only behavior cannot be independently verified.

## 3. Separation from the disposable-test inspector

A future implementation must:
1. Use a distinct production-specific module and CLI entry point; do not add a production mode flag to the current test CLI.
2. Avoid importing or invoking scripts/apply-sql-migrations.ts, migration runners, database bootstrap code, or application modules with startup side effects.
3. Keep the current NODE_ENV=test and disposable-database-name checks intact.
4. Use an explicit production-target allowlist/attestation model reviewed by the owner and DBA. A URL or environment variable alone is not proof of target identity.
5. Be independently tested and reviewed before any production inspection is proposed.

The production-specific code must fail closed if target attestation or safety controls are absent. It must not silently fall back to the test inspector or another database.

## 4. Authorization and target attestation

Before a future production run, require separate written authorization naming:
- The accountable owner and database owner.
- The independent reviewer/operator.
- Exact environment, database identity, approved host identity, and schema scope.
- Approved inspection window and operational contact.
- Exact repository commit and manifest to compare.
- Permitted evidence categories and retention/access policy.
- Explicit prohibition on mutation, remediation, migration, privilege changes, merge, and deployment.

Confirm target identity independently against an approved inventory/DBA attestation. At connection time, compare the attested identity with server-reported values such as database name, server address/port where available, server version, and authenticated database role. Do not log connection strings or secret-bearing values.

Any mismatch, ambiguity, unavailable identity field, or unexpected endpoint/failover change must abort with INDETERMINATE. No retry against another target is permitted without a new review.

## 5. Connection and access controls

A future implementation must require:
- A dedicated DBA-provisioned identity with least privilege.
- Database-level and object-level permissions limited to the approved read scope; no ownership, superuser, role administration, schema creation, or write privileges.
- Verified TLS with certificate-chain and hostname verification; reject invalid, expired, or untrusted certificates. Never offer an insecure TLS fallback.
- Credentials delivered through an approved secret manager with short lifetime and restricted audience; never accept secrets pasted into source, command-line arguments, chat, issue comments, or evidence files.
- Explicit connection, statement, lock, and idle-transaction timeouts.
- A bounded connection pool, preferably one connection for a single inspection, and deterministic cleanup.
- No automatic retry that could silently change target or widen scope.

Verify the authenticated role and effective read-only privileges before reading application metadata. Permission checks must cover the actual approved database/schema/table scope. If effective privilege state cannot be established, abort.

## 6. Read-only transaction enforcement

For every inspection connection:
1. Begin an explicit PostgreSQL read-only transaction.
2. Verify the transaction reports read-only before any ledger or catalog query.
3. Apply bounded transaction-local timeouts.
4. Execute only reviewed, static SELECT statements against explicitly approved catalog and ledger objects.
5. Re-check read-only transaction state before evidence collection is considered complete.
6. Commit the read-only transaction or roll it back on error, then close the connection cleanly.

Do not execute caller-provided SQL, multi-statement SQL, DDL, DML, CALL, DO, COPY, SET ROLE, session-authorization changes, or functions/procedures whose side effects are not demonstrably absent. Catalog queries must be reviewed for lock behavior and bounded execution.

A read-only transaction is defense in depth, not a substitute for least-privilege permissions or target verification. Inability to confirm transaction mode is an immediate abort.

## 7. Query and evidence scope

Subject to separate authorization, planned evidence is:

### Repository-side evidence
- Exact Git commit SHA and branch/ref.
- Validated migration-manifest content and digest.
- Complete numbered migration filename inventory and SHA-256 hashes.
- Manifest validator version and result.
- Provenance classification for each migration, retaining legacy_unverified unless independent historical evidence supports a stronger classification.

### Database-side evidence
- Non-secret target identifier, database name, server version, authenticated role, collection timestamp, and verified TLS/read-only status.
- Presence and definition of public.app_sql_migrations.
- Complete migration_name and applied_at ledger values, with timezone/normalization documented.
- Approved catalog metadata for migration-managed objects: tables, columns, constraints, indexes, sequences, ownership, and relevant privileges.
- Query-set version, inspector version, and evidence hashes.

Do not collect application row contents, credentials, personal data, unrelated schemas, or unrelated operational metadata. Prefer narrow allowlisted catalog queries over broad catalog dumps.

## 8. Reconciliation and status model

The report must distinguish inventory reconciliation from historical execution proof and schema equivalence.

- PASS — required evidence was collected completely, target/access/read-only controls were verified, and the defined comparison found no unexplained discrepancy. PASS is limited to the stated comparison; it is not production-readiness or historical-execution certification.
- WARN — evidence is complete enough to report, but legacy provenance remains unverified or a documented non-fatal ambiguity requires human interpretation.
- FAIL — a material, supported discrepancy is present, such as a ledger entry without a matching repository/manifest artifact or a manifest integrity failure.
- ERROR — a technical failure occurred or a required query could not be completed safely.
- INDETERMINATE — target identity, privilege state, TLS identity, read-only enforcement, completeness, or evidence integrity could not be established.

A repository migration missing from the ledger is not permission to apply it. It may be pending, renamed, or represented by another historical artifact. Unexpected ledger entries require historical artifact recovery and owner review. No discrepancy may trigger automatic repair.

## 9. Stop conditions

Abort immediately, preserve evidence already collected, and report the reason if:
- Target identity or approved scope does not match exactly.
- TLS verification fails or an insecure fallback would be required.
- The authenticated role has write/administrative capability, or effective privileges cannot be established.
- Read-only transaction state cannot be confirmed before or during inspection.
- A query requires elevated privileges, exceeds its timeout, or behaves outside the reviewed plan.
- An active migration/deployment or operational condition makes inspection unsafe.
- Ledger/catalog evidence is missing, malformed, truncated, inconsistent, or outside approved scope.
- The endpoint changes unexpectedly or failover invalidates the attestation.
- Anyone requests a bypass, permission change, repair, migration, or other mutation.

Do not attempt to fix the cause from the inspector. A renewed attempt requires review and, where scope or target changes, fresh authorization.

## 10. Output, audit, and evidence integrity

The future report should provide machine-readable JSON and a concise human-readable summary, including:
- Overall status and explicit scope statement.
- Target attestation identifier (non-secret) and collection timestamp.
- Repository commit, manifest digest, inspector/query-set versions.
- Read-only/TLS/role verification outcomes.
- Counts and classified findings, with references to evidence records.
- Evidence-file digests and a manifest of collected artifacts.
- Warnings, omissions, stop conditions, and limitations.
- Reviewer sign-off fields, initially unset.

Audit logs must record authorization reference, operator identity, start/end, target identifier, inspector version, query-set version, status, and evidence digest. Logs must not contain credentials, connection strings, tokens, private keys, or application data. Raw evidence must be stored only in the approved access-controlled location and retained under the approved policy.

Never label an item historically verified solely because its current file hash matches the repository manifest.

## 11. Required verification before production use is proposed

Before a future production inspection can be considered, a separately approved implementation must pass:
- Unit tests for fail-closed behavior, target mismatch, invalid configuration, and status classification.
- Disposable PostgreSQL integration tests for read-only transaction enforcement, least-privilege behavior, timeouts, missing-ledger handling, and catalog query completeness.
- Negative tests proving attempted writes are rejected and the inspector itself never changes ledger rows or schema objects.
- Tests for invalid TLS certificates and hostname mismatch using controlled test infrastructure.
- Tests proving secrets are absent from stdout, stderr, structured reports, and audit logs.
- Static review confirming no migration runner, repair path, DDL/DML, arbitrary SQL, or application startup side effect is reachable.
- CI verification against disposable databases only.
- Independent code/security review and DBA review of the exact query set and required privileges.

Passing disposable tests does not authorize production access. A later production run still requires separate explicit owner authorization and DBA target/access attestation.

## 12. Future evidence acceptance

A future read-only reconciliation is acceptable only when an independent reviewer can reproduce repository-side validation, verify evidence hashes, confirm authorization and target attestations, inspect query/tool versions, and account for every finding and limitation.

Any remediation, migration execution, privilege change, production code change, merge, or deployment is a separate work item requiring a separate proposal and explicit authorization.

## 13. Current disposition

**Specification prepared for review only.** No production inspector has been implemented under this stage. No production connection or query has been made. The current CLI remains disposable-test-only. Production migration history, live ledger consistency, and live schema equivalence remain unverified.
