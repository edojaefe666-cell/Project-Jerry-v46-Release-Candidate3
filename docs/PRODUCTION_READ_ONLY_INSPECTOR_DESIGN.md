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

### 4.1 Recovery-readiness preflight gate

Before any separately authorized production inspection, the default go/no-go prerequisite is documented evidence of:

- A recent successful backup appropriate to the target database and inspection window.
- Confirmed point-in-time recovery (PITR) coverage and the applicable recovery window.
- Backup retention and accountable restore ownership.
- A recorded restore test demonstrating that the backup/recovery process is usable; a backup-success signal alone is not restore-test evidence.

The accountable database owner and DBA must verify and record these items in the inspection authorization/preflight package. If any item is absent, stale, unverifiable, or outside the owner-approved threshold, the inspection must not proceed under the default policy.

An exception is possible only through a separate, explicit, written decision by both the accountable owner and DBA, recorded in the inspection authorization before any connection or credential provisioning. The decision must identify each waived or modified prerequisite, provide a reason specific to the strictly read-only inspection, document the risk assessment and compensating safeguards, name the approvers, and state its scope and validity window. Silence, schedule pressure, an operator's judgment, or this design document alone cannot waive the gate. If either approver declines or the decision is ambiguous, the default mandatory gate remains in force.

This preflight is a readiness control, not authorization to initiate a backup, restore, PITR operation, failover, or other database change. Those activities are outside the inspector's scope and require their own approvals.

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

This section is the single normative authority for mutually exclusive final statuses. Controlled copies must match its meaning and may not introduce discretionary alternatives. The report must distinguish inventory reconciliation from historical execution proof and schema equivalence.

### 8.1 Five final statuses

- **PASS** — all mandatory authorization, target, TLS, privilege, read-only, snapshot, query-scope, completeness, pre/post, evidence-integrity and audit controls were verified; the exact authorized collection completed; required evidence and audit receipts are durably finalized; and the comparison found no unexplained discrepancy. PASS is limited to the exact authorized target, source role, repository commit, query-set digest, evidence scope and snapshot. It is not production-readiness, historical-execution, exact historical SQL-byte, schema-correctness or release-readiness certification.
- **WARN** — collection controls and evidence integrity are valid and evidence is complete enough for the authorized comparison, but a documented non-fatal limitation remains (for example, legacy provenance is unverified or a replica freshness limitation remains within its approved threshold). WARN cannot mask a failed security control, incomplete required evidence or uncertain identity.
- **FAIL** — collection controls and evidence validity are established, but the completed authorized comparison demonstrates a material discrepancy. FAIL describes evidence, not permission to repair.
- **ERROR** — a known technical execution failure prevents successful completion, while identity and integrity of retained evidence remain established and cleanup is confirmed. ERROR never means the inspection completed successfully.
- **INDETERMINATE** — a required safety or validity property cannot be established, evidence may be incomplete or unreliable, or target/access/snapshot/evidence identity is uncertain. This includes authorization/revocation uncertainty, TLS/target mismatch, unverified privilege/read-only state, unobservable concurrent changes, snapshot inconsistency, incomplete pagination, interruption with unconfirmed cleanup, evidence-integrity uncertainty or missing audit durability.

### 8.2 Final-status precedence

Apply this order; no lower-priority result may mask a higher-priority condition:

1. **INDETERMINATE** if authorization, target, TLS peer, privilege, read-only enforcement, snapshot consistency, completeness, evidence integrity, audit durability or cleanup outcome cannot be established.
2. **ERROR** if a known technical failure or cancellation prevents completion, but all security/identity/evidence validity properties for retained artifacts are established and cleanup is confirmed.
3. **FAIL** if collection and evidence validity are established and the authorized comparison proves a material discrepancy.
4. **WARN** if collection and evidence validity are established, no material discrepancy exists, and only a documented non-fatal limitation remains.
5. **PASS** only if every mandatory control and evidence requirement is satisfied with no unexplained discrepancy or non-fatal limitation.

When multiple conditions exist, choose the highest applicable status. A failed security control or uncertain evidence always overrides FAIL/WARN/PASS.

### 8.3 Partial and terminal execution handling

- STAGING, PARTIAL_FINAL, FINAL_PENDING_AUDIT or REJECTED is not a completed inspection.
- Only FINAL, with all required evidence and independent audit receipts verified, may support a completed report.
- A controlled abort with known technical failure and confirmed cleanup may produce an ERROR partial stop report, visibly marked incomplete; it is not a completed reconciliation.
- Interruption, crash, unconfirmed session cleanup, uncertain snapshot, uncertain evidence commit, missing audit receipt or unverifiable target/privilege state produces INDETERMINATE.
- No partial report may be labeled PASS, WARN or completed reconciliation.
- Report publication as a completed result is prohibited until evidence and audit records are durably finalized and independently verified. A partial stop record may be published only as restricted and explicitly incomplete under the evidence policy.

### 8.4 Gate and stop-reason matrix

| Gate / condition | Required status if gate fails | Stop reason examples |
|---|---|---|
| Authorization signature, issuer authority, validity, revocation, trusted time or scope cannot be verified | INDETERMINATE | AUTH_INVALID, AUTH_REVOKED, AUTH_EXPIRED, AUTH_SERVICE_UNAVAILABLE, AUTH_SCOPE_MISMATCH |
| Nonce already claimed, claim result ambiguous or durable atomic claim unproven | INDETERMINATE | AUTH_REPLAY, NONCE_CLAIM_UNCERTAIN |
| Recovery-readiness preflight absent or exception invalid | INDETERMINATE | RECOVERY_PREFLIGHT_FAILED |
| Target attestation, endpoint, database/cluster identity, proxy or source role mismatch | INDETERMINATE | TARGET_ATTESTATION_INVALID, TARGET_IDENTITY_MISMATCH, UNAPPROVED_PROXY, SOURCE_ROLE_MISMATCH |
| TLS chain, hostname, revocation or trust-root policy cannot be verified | INDETERMINATE | TLS_PEER_MISMATCH, TLS_REVOCATION_UNAVAILABLE, TLS_TRUST_POLICY_INVALID |
| Credential lease audience, role, target, expiry or privilege-matrix digest mismatch | INDETERMINATE | CREDENTIAL_LEASE_INVALID, PRIVILEGE_MISMATCH |
| Effective role attributes, inherited memberships, ownership or query privileges cannot be established or are unsafe | INDETERMINATE | PRIVILEGE_MISMATCH |
| Read-only transaction or approved snapshot/isolation cannot be verified | INDETERMINATE | READ_ONLY_UNVERIFIED, SNAPSHOT_INCONSISTENT |
| Query not allowlisted, digest mismatch or dependency safety unresolved | INDETERMINATE | QUERY_NOT_ALLOWLISTED, QUERY_DIGEST_MISMATCH |
| Bounded query/connection operation fails, with target/evidence validity intact and cleanup confirmed | ERROR | QUERY_EXECUTION_ERROR, CONNECTION_ERROR, OPERATOR_CANCELLED |
| Timeout/resource bound exceeded with confirmed cleanup and reliable stop evidence | ERROR | RESOURCE_BOUND_EXCEEDED |
| Required result truncated, page missing/duplicated, row count inconsistent or snapshot incomplete | INDETERMINATE | RESULT_INCOMPLETE, SNAPSHOT_INCONSISTENT |
| Concurrent endpoint, privilege, migration, deployment or failover change cannot be ruled out | INDETERMINATE | CONCURRENT_CHANGE |
| Connection interruption, process crash or session cleanup unconfirmed | INDETERMINATE | CONNECTION_INTERRUPTED, CLEANUP_UNCONFIRMED |
| Evidence artifact missing/altered, hash mismatch or store commit uncertain | INDETERMINATE | EVIDENCE_INTEGRITY_FAILED, EVIDENCE_STORE_UNAVAILABLE |
| Independent audit receipt absent, audit durability uncertain or event sequence inconsistent | INDETERMINATE | AUDIT_RECEIPT_MISSING, AUDIT_FINALIZATION_UNCERTAIN |
| Evidence/audit valid and complete, but material authorized comparison discrepancy exists | FAIL | RECONCILIATION_DISCREPANCY |
| Evidence valid, no material discrepancy, only documented non-fatal ambiguity remains | WARN | NON_FATAL_PROVENANCE_LIMITATION |
| All mandatory controls and evidence complete, no discrepancy or limitation | PASS | NONE |

A query error with uncertain target identity, connection interruption or incomplete evidence is INDETERMINATE, not ERROR. Cleanup uncertainty always produces INDETERMINATE. ERROR is permitted only when cleanup and retained-evidence integrity are positively established.

### 8.5 Stable stop-record requirements

Every stop record must include a versioned machine-readable reason code, sanitized explanation, gate/state, trusted UTC timestamp, execution and authorization IDs, last verified checkpoint, non-secret target-attestation reference, evidence completeness, package state, cleanup status and escalation owner. Exclude credentials, connection strings, private keys, secret-bearing diagnostics and unrelated application data.

Stop reasons are diagnostic only. They never trigger automatic retry against a different target, role, credential provider, query set or snapshot, nor repair, migration, permission change or failover.

A repository migration missing from the ledger is not permission to apply it. Unexpected ledger entries require historical artifact recovery and owner review. No discrepancy may trigger automatic repair.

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


## 14. Mandatory threat-model clarifications

This section incorporates the mandatory clarifications from the design threat-model review. These are design constraints for any separately approved future implementation; they do not authorize implementation or production access.

### 14.1 Static query allowlist and side-effect exclusion

- The inspector must execute only version-controlled, static SQL templates that have been reviewed and versioned as part of the implementation.
- No caller-supplied SQL, dynamic SQL fragments, arbitrary expressions, dynamic identifiers, or user-selected query parameters beyond validated scalar filters may be accepted.
- Do not invoke user-defined functions, SECURITY DEFINER functions, extension functions, stored procedures, or unreviewed catalog helpers.
- Do not query arbitrary views. If a view is ever required, its definition, ownership, dependencies, rules, and execution behavior must be reviewed and explicitly allowlisted before use.
- Prefer direct reads from documented PostgreSQL system catalogs and the explicitly approved migration ledger. Any expression or built-in function used by a query must be reviewed for volatility and side effects.
- Query templates must have stable identifiers, source hashes, deterministic ordering, bounded result sizes, and a documented purpose and privilege requirement.
- The query-set version and each template hash must be included in the evidence package.

A read-only transaction does not make an arbitrary SELECT safe. If query dependencies cannot be reviewed, omit that query and report the evidence gap rather than widening access.

### 14.2 Complete role and effective-privilege verification

Before reading ledger or schema metadata, a future implementation must verify and record (without secrets):

- Authenticated session role and current role.
- Role memberships and inherited role capabilities relevant to the session.
- Superuser, role-creation, database-creation, replication, bypass-row-level-security, and other elevated role attributes available in the supported PostgreSQL version.
- Database CONNECT/TEMPORARY privileges and schema USAGE/CREATE privileges for the approved scope.
- Table, sequence, routine, and other object privileges relevant to every query.
- Ownership of the database, schemas, ledger, queried objects, and any referenced view or routine.
- Effective privileges after inheritance and role settings, not merely direct grants.

A DBA must provide an independently reviewed privilege matrix for the exact query set. The inspector must abort if any unexpected write, ownership, role-administration, or other elevated capability is present, or if the effective privilege state cannot be established. Do not attempt SET ROLE or other session identity changes to make the check pass.

The DBA must define how concurrent grant or role-membership changes are prevented or detected during the approved window. Re-check relevant role and privilege state after collection; if it changed, mark the result INDETERMINATE and preserve the evidence.

### 14.3 Full TLS peer identity verification

TLS must provide both encryption and authenticated peer identity:

- Require certificate-chain validation against approved trust roots.
- Require hostname verification against the exact DBA-attested endpoint name (equivalent to PostgreSQL verify-full behavior).
- Specify expected hostname and SNI explicitly where the client stack supports it.
- Require certificate revocation checking as a mandatory peer-identity gate. Reject expired, not-yet-valid, untrusted, revoked, stale-status, unavailable-status, or unverifiable-status certificates. Soft-fail is prohibited; if current revocation status cannot be established, abort as INDETERMINATE.
- The selected client stack and PKI profile must provide a reviewed revocation mechanism and a defined maximum status age before implementation acceptance. For PostgreSQL libpq, the documented CRL inputs are `sslcrl` / `sslcrldir` (or `PGSSLCRL` / `PGSSLCRLDIR`); a configured, current CRL must be verified as actually enforced by the selected build. Do not assume libpq provides OCSP support. Use OCSP only if the chosen client stack explicitly supports and independently validates responder identity and response freshness. A missing, stale, expired, inaccessible or unverifiable revocation source is a hard abort.
- Do not accept encryption-only modes, disabled verification, self-signed certificates without approved trust, or insecure fallback.
- Record non-secret verification outcome, expected peer identity, and trust-policy version.

Controlled tests must prove that both an untrusted certificate and a trusted certificate with the wrong hostname cause a fail-closed abort.

### 14.4 Primary-only source-role policy and operational bounds

**The initial production-inspector consistency profile is primary-only. Hot standby/read-replica inspection is out of scope and must be rejected before evidence collection.** This is a conservative architecture constraint, not evidence that any production primary has been approved or that a DBA has attested a target.

The reason is PostgreSQL's documented isolation support: SERIALIZABLE isolation is unavailable in hot standby; REPEATABLE READ is the strictest isolation level available there. The current profile must not silently downgrade to REPEATABLE READ or describe standby evidence as equivalent to the primary profile. A future standby profile requires a separate technical design, explicit limitations and acceptance semantics, version/query-specific validation, and separate owner and DBA approval before it can be added.

For the primary-only profile, require separate explicit owner and DBA approval for the exact primary target, database, source role, maintenance/change window and operational contact. Verify that the connected server is not in recovery/hot-standby mode and that its source role remains primary at all required checkpoints. Any failover, switchover, recovery-mode transition or endpoint/source-role ambiguity aborts as INDETERMINATE; never reconnect or continue against a new target.

Use one bounded connection, narrow indexed ledger reads, bounded catalog queries and output, explicit connection/statement/lock/idle-transaction timeouts, and no automatic retries. The DBA must confirm that no migration, deployment, failover or incident-response activity makes the inspection unsafe.

### 14.5 Snapshot consistency and completeness

For the initial primary-only profile, the proposed transaction baseline is one bounded `SERIALIZABLE READ ONLY DEFERRABLE` transaction for the complete approved catalog/ledger collection. This is not a profile for hot standby. If the safe snapshot cannot be obtained within the approved bound, abort; do not fall back to REPEATABLE READ, READ COMMITTED, multiple snapshots or another endpoint.

Before implementation, validate this model against the exact supported PostgreSQL versions and the complete allowlisted query set, including system-catalog visibility, catalog/ledger snapshot behavior, lock behavior, deterministic pagination and concurrent DDL/role/grant changes. A transaction snapshot does not prove that external operational events or every transient privilege/DDL change were absent; retain DBA-approved change-control/role-grant monitoring or an enforceable freeze for the entire collection interval. If a required change cannot be observed or excluded, status is INDETERMINATE.

- Pin all repository evidence to an immutable commit SHA before collection.
- Use deterministic ordering for every result set.
- If pagination is necessary, use a stable ordering/keyset strategy and record every page boundary; verify that all pages completed with no gaps or duplicates.
- Record expected and actual row counts where independently available, returned row counts, truncation status, query completion, server version, collection timestamps, and timezone.
- Ledger and catalog evidence for the initial primary-only profile must be collected from one consistent database snapshot using a single bounded `SERIALIZABLE READ ONLY DEFERRABLE` transaction. This profile is not valid on hot standby. Do not silently downgrade isolation, mix snapshots or switch targets.
- Verify the primary source role and recovery state before, during and after collection; any failover, switchover or recovery-state transition invalidates the run.
- Re-check target identity, transaction read-only state, and relevant role/privilege state before finalizing the report.
- Any truncation, incomplete page, inconsistent snapshot, unexpected concurrent migration, or failed post-check must prevent PASS. Use ERROR or INDETERMINATE depending on the cause.

Do not extend transaction duration or increase query scope to force a complete result. If the approved consistency model cannot be met safely, stop and report the limitation.

### 14.6 Evidence confidentiality, integrity, and retention

Separate raw evidence from sanitized summaries:

- Raw ledger/catalog evidence is restricted operational data. Store it only in an owner-approved, access-controlled, encrypted evidence location.
- Grant access only to named reviewers/operators on a need-to-know basis; record access and export events.
- Do not publish raw evidence as public repository content, public CI artifacts, issue attachments, chat messages, or unrestricted logs.
- Store sanitized summaries separately and include only the minimum details needed for review.
- Define encryption at rest and in transit, key ownership/rotation, retention period, secure deletion, backup handling, and legal/operational hold requirements before collection.
- Hash each raw artifact and a top-level evidence manifest. Bind the manifest to the authorization reference, target attestation, repository commit, query-set version, tool version, and collection time.
- Audit logs must be append-only or tamper-evident and stored separately from the inspector host.
- Never include credentials, connection strings, tokens, private keys, personal data, or application row contents.

If an approved evidence store, access policy, retention rule, or integrity mechanism is unavailable, do not collect production evidence.

### 14.7 Concurrent endpoint, privilege, and migration changes

The approved inspection window must define how infrastructure and database changes are controlled or detected.

- Confirm the endpoint and target attestation before connection and again before finalizing the report.
- Abort if DNS/endpoint identity, TLS peer identity, database identity, or failover state changes unexpectedly.
- The DBA must attest that the inspection role's grants and memberships will remain stable during the window, or provide an approved mechanism to detect changes.
- Re-check role membership, elevated attributes, object ownership, and effective privileges after collection.
- Confirm no migration/deployment is active before collection and check again before finalizing.
- If a migration begins, a role/privilege change occurs, or a failover invalidates target identity during collection, stop immediately. Do not resume automatically against the new state.
- Preserve completed evidence with an explicit partial/aborted status; a partial run cannot be PASS.

### 14.8 Narrow PASS semantics

PASS means only that the specifically authorized, versioned evidence collection and comparison completed under verified controls and found no unexplained discrepancy within its declared scope and snapshot.

PASS does not mean:
- Every historical migration executed successfully.
- The exact historical SQL bytes match the current repository files.
- The live schema is semantically or operationally correct.
- Production is secure, healthy, or release-ready.
- Unobserved schemas, objects, privileges, or data are correct.
- No drift exists outside the exact reviewed query set.

Every report must display its scope and these limitations adjacent to the status. Legacy provenance remains legacy_unverified unless independent historical evidence supports a stronger claim.
