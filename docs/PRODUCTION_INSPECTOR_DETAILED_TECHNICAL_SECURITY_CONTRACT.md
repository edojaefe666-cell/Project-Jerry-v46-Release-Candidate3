# Production Read-Only Inspector — Detailed Technical Security Contract

Status: documentation-only technical contract — not implementation approval and not production authorization.

Stage: 2AZ.3.29M  
Parent architecture: `docs/PRODUCTION_INSPECTOR_ARCHITECTURE_ISOLATION_CONTRACT.md`  
Independent architecture review: `docs/PRODUCTION_INSPECTOR_ARCHITECTURE_ISOLATION_REVIEW.md`  
Normative behavior: `docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md`  
Control traceability: `docs/PRODUCTION_INSPECTOR_IMPLEMENTATION_TRACEABILITY.md`  
Branch: `work/wp-01-owner-isolation-stage-2ae`

## 1. Purpose, authority and non-goals

This document resolves the nine documentation findings F-01 through F-09 from Stage 2AZ.3.29L by defining implementation-neutral schemas, state transitions, validation rules and acceptance evidence for a possible future production read-only migration inspector.

This document is subordinate to the normative production inspector design. If any wording conflicts, the normative design governs, especially its authoritative five-state status contract in section 8 and its security clarifications in section 14. This document adds technical precision; it does not relax any existing control.

This is not source code, an executable specification, a selected cryptographic implementation, a credential request, a production connection plan, a DBA approval or a production authorization. Logical field names below are proposed contract fields, not existing repository interfaces.

The following remain prohibited:
- Modifying or weakening the disposable-only guard in `scripts/inspect-sql-migration-ledger.ts`.
- Importing or invoking `scripts/apply-sql-migrations.ts`, `scripts/test-sql-migration-bootstrap.ts`, migration runners, repair tools or schema mutation commands.
- Importing `src/db/index.ts`, application startup, application pools or runtime services.
- DDL, DML, CALL, DO, COPY, role switching, grant changes, migration, repair, backup, restore, PITR, failover, merge or deployment.
- Arbitrary SQL, dynamic SQL fragments, caller expressions, unreviewed functions, views, routines or extension helpers.
- Automatic fallback to another target, endpoint, role, credential provider, query set, connection or inspector.

## 2. Common contract conventions

### 2.1 Versioning and canonicalization

Every authorization, target attestation, credential lease reference, query-set manifest, pre/post observation, evidence manifest and report must carry:
- A schema identifier and explicit schema version.
- A unique record or execution identifier.
- Issued/observed timestamp in UTC using an unambiguous RFC 3339 representation.
- Issuer or producer identity and verification result where applicable.
- A cryptographic digest over a deterministic canonical representation.
- The policy/design version under which it was evaluated.

Canonical serialization must define field ordering, Unicode normalization, number representation, null/absent handling, timestamp precision, and rejection of duplicate or unknown security-critical fields. Hash/signature verification must operate on the canonical bytes, not a reserialized display form. Unsupported schema versions, duplicate keys, malformed encodings or ambiguous fields fail closed.

The concrete signature algorithm, key type, canonical serialization standard and trust-root distribution must be selected and reviewed in a separate implementation design. No algorithm is approved merely by being mentioned here.

### 2.2 Time and identity

All validity decisions use a trusted, monitored UTC clock. The implementation design must set a maximum permitted clock skew and define behavior when trusted time is unavailable. Local wall-clock time alone is not sufficient to validate authorization expiry.

Human and service identities must be stable, attributable identifiers from approved identity systems. Display names and email text alone are not identity proof. Approval identity, operator identity and service identity must be separately recorded.

### 2.3 Fail-closed rule

If a required field is missing, duplicated, unverifiable, stale, revoked, out of scope, or inconsistent with another trusted record, the next gate is denied. The system must not infer consent or authority from a chat message, branch, commit, CI result, successful test, operator assertion or earlier approval for a different scope.

## 3. F-01 — Authorization record lifecycle and replay protection

### 3.1 Required authorization record

A future signed authorization record must contain, at minimum:

| Field | Requirement |
|---|---|
| `schema_id`, `schema_version` | Recognized authorization schema and supported version |
| `authorization_id` | Globally unique, non-reusable identifier |
| `execution_nonce` | Cryptographically unpredictable, unique per intended inspection |
| `policy_version` | Exact security policy and design version |
| `purpose` | Read-only migration-ledger/catalog reconciliation only |
| `owner_approver` | Verified owner identity, authority, approval timestamp and signature |
| `dba_approver` | Distinct verified DBA identity, authority, approval timestamp and signature |
| `operator` | Named permitted operator/service identity |
| `target_attestation_id` | Exact immutable target attestation reference and digest |
| `database_scope` | Exact database, permitted schemas and explicitly excluded scope |
| `source_role_policy` | Initial profile is primary-only; standby is rejected unless a separately reviewed profile is approved |
| `repository_commit` | Immutable full commit SHA and repository identity |
| `query_set` | Exact query-set version and digest |
| `credential_policy` | Approved secret broker/audience/role policy reference |
| `recovery_preflight` | Backup/PITR/restore evidence references or a fully approved exception record |
| `resource_limits` | Connection, statement, lock, idle, transaction, result and time bounds |
| `window` | Not-before, expiry and approved inspection window |
| `evidence_policy` | Approved store, encryption/access policy, retention and deletion authority |
| `stop_contacts` | Named operational/DBA escalation identities |
| `status` | Issued, active, revoked, cancelled, expired, superseded or consumed |
| `signatures` | Verifiable owner and DBA approval signatures over the same canonical payload |

Owner and DBA approvals must bind the same payload digest. If either approval changes the scope, the prior approval is invalid and a new record is required. Neither approval may be inferred from a combined or delegated signature unless the authority model explicitly proves distinct principals and independent approval.

### 3.2 Issuer and authority verification

The implementation design must identify the authoritative identity provider and trusted signing-key registry for the owner and DBA roles. It must define:
- How each approver's identity is authenticated.
- How current authority to approve this exact environment and scope is established.
- How key rotation, expiration, revocation and compromise are handled.
- How separation of duties is enforced across owner, DBA, operator and reviewer.
- How signatures are verified and how verification evidence is retained without exposing private keys.

A valid signature from an identity that no longer holds the required authority is not sufficient.

### 3.3 Lifecycle and replay prevention

Authorization states are monotonic for a given authorization ID:
- **DRAFT:** incomplete and unusable.
- **ISSUED:** both required approvals are present; not yet active.
- **ACTIVE:** within validity window, not revoked/cancelled/consumed, and all pre-connection gates pass.
- **REVOKED / CANCELLED / EXPIRED / SUPERSEDED:** terminal; cannot be reactivated.
- **CONSUMED:** execution attempt has claimed the nonce; cannot be reused for another attempt.

Before credential retrieval and again immediately before opening the database connection, the inspector must verify signature, authority, time window, status, target, commit, query-set digest and nonce state against the authoritative authorization service or signed revocation/consumption feed. The nonce claim must be atomic and single-use. A failed or ambiguous claim denies execution. A failed run requires a new authorization ID and nonce; do not resume under a consumed authorization.

Emergency stop must be available to the owner and DBA through an independently authenticated control path. Once observed, cancellation is terminal for that execution. If the revocation service is unavailable or its freshness cannot be established, do not retrieve credentials or connect.

### 3.4 Recovery-readiness preflight

Backup success, PITR coverage/recovery window, retention, named restore owner and restore-test evidence remain mandatory by default before credential retrieval or connection. An exception requires a separate explicit written decision by both the accountable owner and DBA, bound to the authorization record before credential provisioning. It must enumerate each changed/waived prerequisite, rationale, risk, compensating controls, approvers, exact scope and validity window. No exception may be inferred from missing evidence, urgency or operator judgment. The inspector never initiates backup, restore or PITR.

## 4. F-02 — Target attestation and TLS peer binding

### 4.1 Target attestation record

The approved target attestation must be independently issued by the DBA/infrastructure authority and contain:

- Unique attestation ID, schema version, issue/expiry time and revocation status.
- Exact environment, database identity and permitted schema scope.
- Expected DNS hostname and port, expected TLS SNI/hostname and approved certificate identity constraints.
- Approved trust-root bundle identifier/version and certificate policy.
- Explicitly approved proxy, pooler or gateway identities, if any; otherwise none are permitted.
- Expected PostgreSQL server-reported identity fields available and approved for verification, including database name, server version and stable cluster/system identity where safely available.
- Permitted source role is primary only for the initial SERIALIZABLE profile. Standby/hot-replica targets are explicitly excluded and must be rejected before credentials or evidence queries. A future standby profile requires separate design and owner/DBA approval.
- Approved network route or endpoint inventory reference where available.
- DBA issuer identity, signature and canonical payload digest.

The attestation must not contain passwords, private keys, tokens or full secret-bearing connection strings.

### 4.2 Connection-time binding

Before the connection is opened, validate the authorization's target-attestation ID and digest, attestation signature, validity and revocation status.

During TLS negotiation:
1. Verify the full certificate chain to the approved trust roots.
2. Verify the certificate identity against the exact expected hostname/SNI using verify-full-equivalent behavior.
3. Require mandatory certificate revocation checking under the selected, reviewed client/PKI profile. Reject expired, revoked, stale, unavailable or unverifiable revocation status; soft-fail is prohibited. For PostgreSQL libpq, use its documented CRL configuration (`sslcrl` / `sslcrldir`, or `PGSSLCRL` / `PGSSLCRLDIR`) only after verifying enforcement and freshness behavior for the exact libpq/OpenSSL build. Do not assume libpq provides OCSP support; use OCSP only if the selected client stack explicitly supports and validates responder identity and freshness. If revocation status cannot be proven current, abort as INDETERMINATE.
4. Reject encryption-only TLS, disabled verification, insecure fallback and silent proxy substitution.
5. Record non-secret peer certificate identity/fingerprint, negotiated TLS properties and trust-root version.

After authentication, compare server-reported database/cluster identity, current database, authenticated role and source role with the approved attestation and authorization. A hostname match alone is not sufficient. A server-reported name alone is not sufficient. The independent DBA attestation and verified TLS peer must agree.

If an approved proxy/pooler terminates TLS, the design must specify the independently verifiable proxy identity and the authenticated backend-target attestation mechanism. If end-to-end backend identity cannot be proven to the required standard, the target is INDETERMINATE and inspection stops.

### 4.3 Endpoint changes

DNS re-resolution, connection-pool rerouting, failover, endpoint change, certificate rotation or source-role change during an inspection is not an automatic continuation event. Abort the execution. A new endpoint or role requires a new target attestation and a new authorization. Never retry against a different address or primary/replica.

## 5. F-03 — Credential lease and capability contract

### 5.1 Credential lease metadata

The broker may return secret material only to the approved inspector process after all authorization and recovery gates pass. The non-secret lease metadata must identify:
- Lease ID and broker issuer.
- Exact audience and resource/endpoint identity.
- Exact database and permitted role.
- Permitted authentication mechanism and minimum privilege policy reference.
- Issued-at and expiry timestamps.
- Execution nonce and authorization ID binding.
- Revocation/rotation reference and lease status.
- Secret-handling classification and no-export policy.

The credential itself must never appear in logs, exception messages, reports, CLI arguments, source files, CI artifacts, telemetry, environment dumps, crash dumps where controllable, or evidence manifests.

### 5.2 Capability restrictions

The credential must be:
- Short-lived and scoped to the exact target, database, role and execution.
- Read-only by database privilege design, not merely by a client-side flag.
- Unable to create roles/databases/schemas, alter privileges, execute migrations or perform administrative operations.
- Issued only after owner/DBA authorization and recovery preflight have passed.
- Delivered over an authenticated protected channel directly to the inspector process.
- Revocable and subject to expiry; no renewal that broadens scope.

Where the provider supports one-time issuance or binding to a single execution, use it. If it does not, the implementation design must document the limitation and provide equivalent containment, such as a short lease, strict audience binding, atomic nonce claim and explicit revocation. No credential provider fallback is permitted.

### 5.3 Secret lifecycle

The inspector must minimize in-memory lifetime, avoid unnecessary copies, redact all error paths and ensure child processes receive no secret. The design must address process isolation, crash handling, memory exposure limits, log redaction tests and lease revocation on abort. If the secret manager cannot prove the requested resource/role scope or lease validity, deny connection.

## 6. F-04 — Abort, cancellation and partial-evidence state machine

### 6.1 Execution states

A future execution must use explicit states:

`CREATED → AUTHORIZED → PREFLIGHTED → CREDENTIAL_LEASED → CONNECTED → SESSION_VERIFIED → COLLECTING → POSTCHECKED → EVIDENCE_FINALIZING → COMPLETE`

Any state before COMPLETE may transition to `ABORTING`, then to one terminal state:
- `ABORTED`: controlled stop with cleanup attempted.
- `INCOMPLETE`: partial evidence retained under the approved policy; no completion claim.
- `FAILED_CLEANUP`: session or resource cleanup could not be confirmed; escalation required.

No terminal state transitions back to an active state. A new attempt requires a new authorization and nonce.

### 6.2 Abort triggers

Abort immediately on:
- Owner/DBA cancellation or authorization revocation.
- Authorization expiry or trusted-clock failure.
- Target/TLS/server identity mismatch.
- Privilege, role, ownership or read-only state mismatch.
- Query hash/version mismatch or unapproved query dependency.
- Statement, lock, connection, transaction, result-size or total-duration bound exceeded.
- Unexpected migration, deployment, failover, role/grant change or operational incident.
- Snapshot, pagination or completeness failure.
- Connection reset, server termination, process interruption or inability to verify post-state.
- Evidence-store or audit-store failure.
- Request to widen scope, switch target/provider or bypass a safeguard.

### 6.3 Cleanup and interruption handling

On abort, the inspector must:
1. Stop scheduling new queries and reject new work.
2. Attempt bounded transaction rollback and deterministic connection close using the same verified session.
3. Avoid any reconnect, retry against another endpoint, automatic resume or alternate credential source.
4. Record cleanup outcome and last verified state.
5. Revoke or allow expiry of the execution-bound credential lease according to broker policy.
6. Notify named stop contacts if cleanup cannot be confirmed.
7. Mark all collected evidence as partial/incomplete and prohibit PASS.
8. Finalize only the permitted partial-evidence manifest if the approved store is available.

If the process crashes or the network disappears, no claim of successful rollback or session closure may be made. The report records cleanup as unconfirmed and identifies the required DBA-side session check/escalation. The inspector must not attempt a new connection to clean up.

## 7. F-05 — Canonical pre/post attestation and comparison

### 7.1 Observation schema

Capture pre-collection and post-collection observations using the same versioned schema. Each observation includes:
- Execution and authorization IDs.
- Target-attestation ID and digest.
- TLS peer identity and certificate/trust-root reference.
- Server/database/cluster identity and server version.
- Authenticated/current role and permitted source role.
- Effective privilege and role-membership evidence digest.
- Read-only transaction state and transaction/snapshot identity where available.
- Approved query-set ID/digest and repository commit SHA.
- Operational activity indicators required by the DBA-approved policy.
- Verified primary role and recovery/hot-standby state at pre-collection, required checkpoints and post-collection.
- Trusted UTC observation time and collection completeness.

### 7.2 Comparison classes

| Attribute | Required comparison |
|---|---|
| Authorization ID, nonce, target attestation and scope | Exact identity; authorization must remain active |
| TLS peer identity, expected hostname and trust-root policy | Exact approved identity; any change aborts |
| Database/cluster identity and database name | Exact match |
| Authenticated role and effective privilege policy | Exact approved role/capability state; unexplained grant, membership, ownership or attribute change aborts |
| Read-only transaction state | Must remain verified at required checkpoints |
| Query-set and repository commit digests | Exact immutable match |
| Source role | Must remain within the exact authorized source-role policy; role switch/failover aborts |
| Snapshot identity and completeness | Must satisfy the approved consistent-snapshot model; any unaccounted snapshot change or incomplete page aborts |
| Source role/recovery state | Must remain primary and not in recovery/hot-standby mode at all required checkpoints; any transition or ambiguity aborts as INDETERMINATE |
| Operational activity indicators | No prohibited migration/deployment/failover/incident overlap; unavailable required monitoring is INDETERMINATE |
| Time and duration | Must remain inside authorization window and configured bounds |

No field may be treated as “best effort” if it is required for target, privilege, read-only or evidence validity. The implementation design must define catalog queries and external attestations that observe these properties without adding unsafe query dependencies.

### 7.3 Monitoring during collection

Where a required property can change during collection, it must be monitored at the approved checkpoints or protected by an independently attested operational freeze. A pre/post comparison alone is not sufficient if an intermediate change could invalidate the snapshot and then be reversed before post-check. If continuous observation or an enforceable freeze is unavailable for a security-critical property, the inspector must stop or the design must explicitly classify the resulting evidence as INDETERMINATE.

## 8. F-06 — Evidence and audit durability lifecycle

### 8.1 Evidence package states

Evidence package states are:
- `STAGING`: collection artifacts are being written; never presented as complete.
- `PARTIAL_FINAL`: abort occurred; available artifacts and omissions are hashed and clearly marked incomplete.
- `FINAL_PENDING_AUDIT`: all required evidence artifacts are durable and hashes verified, but required audit finalization is outstanding.
- `FINAL`: all required artifacts, top-level manifest and independent audit records are durably committed and verified.
- `REJECTED`: integrity, policy or consistency verification failed.

Only `FINAL` may support a completed inspection report. Neither `PARTIAL_FINAL` nor `FINAL_PENDING_AUDIT` can be represented as successful completion or PASS.

### 8.2 Commit and integrity sequence

The future implementation design must define an atomic or recoverably idempotent protocol that:
1. Writes each artifact to the approved encrypted store under a unique execution namespace.
2. Verifies each artifact's stored digest and metadata.
3. Writes a top-level manifest binding authorization, target attestation, repository commit, query-set digest, tool version, pre/post observations, timestamps, row counts, pagination/completeness and artifact digests.
4. Commits the evidence package state.
5. Writes independently attributable audit events for authorization claim, gate outcomes, connection, query execution, aborts, cleanup, evidence finalization and reviewer access.
6. Verifies the final audit receipt and package state before issuing a completed report.

The audit system must be independently administered from the inspector host and evidence store. The inspector cannot rewrite or delete audit history. If audit or evidence storage is unavailable, no local/public fallback is permitted.

### 8.3 Failure behavior and retention

Storage retries, if allowed, must be bounded, idempotent and limited to the same approved store; they must never trigger a database reconnect. A failed artifact write, digest mismatch, missing audit receipt or uncertain durable commit prevents FINAL. Partial artifacts may be retained only if the authorization's evidence policy permits it; otherwise they must be securely discarded under an auditable deletion procedure.

Raw restricted evidence and sanitized summary remain separate. No production raw evidence may enter public GitHub, ordinary CI artifacts, issues, chat, unapproved local disk or unrestricted logs. Retention, legal hold, access, export and deletion must be owner-approved and auditable.

## 9. F-07 — Separation of duties and approval matrix

### 9.1 Required roles

| Role | Responsibility | May not self-approve |
|---|---|---|
| Accountable owner | Defines purpose, scope, risk acceptance, evidence policy and authorizes exact inspection | Implementation, DBA attestation or own operator execution |
| Database owner/DBA | Attests target, role/privilege matrix, query set, operational window, recovery readiness and stop contacts | Owner approval or own implementation |
| Requestor | Submits the inspection need and proposed scope | Owner/DBA approval unless independently holds and exercises that authority with distinct approval record |
| Operator | Runs the approved inspector within the authorized window | Owner approval, DBA attestation, own security/code acceptance |
| Implementer | Designs/builds the future tool under a separate implementation approval | Independent code/security review or DBA approval |
| Independent security reviewer | Reviews threats, isolation, secrets, TLS, evidence and fail-closed controls | Approval of own implementation |
| Independent code reviewer | Reviews source, dependency graph, tests and traceability | Approval of own code |
| Release/operations reviewer | Verifies CI, operational controls and release separation | Production authorization |

### 9.2 Separation rules

- Owner and DBA approvals must be distinct identities and independently verifiable.
- Implementer cannot be the sole independent code reviewer.
- Operator cannot approve their own run or alter the approved scope.
- The accountable owner and DBA approver must be distinct natural persons for every production inspection. Separate accounts, signatures, role labels or approval records held by the same person do not satisfy this requirement.
- The operator and independent run reviewer must also be distinct natural persons. An implementer cannot independently approve their own implementation; a code reviewer must be independent of the author for the reviewed changes.
- No emergency or multi-role exception is implied. Any proposed governance exception requires a separate policy review and cannot silently waive distinct-person owner/DBA separation.
- A reviewer must disclose conflicts of interest and recuse where independence is impaired.
- Substitutions require documented authority delegation before approval, with identity, scope, expiry and audit trail.
- Missing or conflicting required role assignments block acceptance.
- The exact role matrix and applicable organizational policy must be approved before implementation; this contract does not invent real approvers or delegate the owner's authority.

## 10. F-08 — Reproducible dependency-isolation proof bundle

### 10.1 Required evidence

Before implementation acceptance, produce a reproducible, commit-pinned proof bundle containing:

1. **Static import graph:** direct and transitive module graph for the production inspector entry point, including package exports and conditional exports.
2. **Dynamic loading inventory:** all `import()`, `require()`, module resolution, reflection, plugin loading and runtime registry paths; unresolved or unbounded dynamic loading blocks acceptance.
3. **Process execution inventory:** all child-process, shell, spawn, worker and command-runner call sites, with proof that prohibited scripts cannot be reached. Prefer no process execution capability in the inspector.
4. **Package-script inventory:** exact package scripts and workspace/task-runner aliases reachable from the entry point; prove no route reaches migration, bootstrap, repair or schema-push commands.
5. **Dependency-injection graph:** registrations, factories, providers and lifecycle hooks, proving no application pool, startup service or mutating adapter is reachable.
6. **Build/bundle graph:** production build output module graph compared with source graph, including externalized modules and generated chunks.
7. **Prohibited-symbol and path checks:** machine-readable checks for forbidden imports, paths, APIs and command names; these supplement, but do not replace, graph review.
8. **Guard-preservation evidence:** source diff and tests proving the existing test-only inspector guard remains unchanged and its CLI cannot be used against production.
9. **Reviewer record:** independent code and security reviewer identity, reviewed commit, tool versions, command/output digests, unresolved limitations and disposition.

### 10.2 Reproducibility requirements

The proof bundle must record exact repository commit, lockfile digest, runtime/compiler/bundler versions, analysis-tool versions, commands, exit codes and output digests. It must be reproducible in a clean disposable environment. Tool output must be reviewed for false negatives caused by aliases, generated code, reflection, conditional exports or bundler configuration.

Text search alone is insufficient. Any unresolved dynamic loading, generic shell execution, application singleton reachability or ambiguous transitive dependency blocks acceptance. No production credentials or endpoints are used in this analysis.

### 10.3 Prohibited dependency assertions

The proof must demonstrate no direct or transitive route to:
- `scripts/apply-sql-migrations.ts`.
- `scripts/test-sql-migration-bootstrap.ts`.
- `src/db/index.ts`, server startup or application services.
- Migration execution, schema push, repair, grant/role mutation, backup, restore, PITR or failover utilities.
- Any generic command executor capable of reaching those paths.

The current test infrastructure remains test-only. No changes to its guard are implied.

## 11. F-09 — Five-state status and stop-reason precedence

### 11.1 Authority

The five-state definitions and safety precedence in `docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md`, section 8, are normative. This table is a controlled technical mapping subordinate to that section. If any conflict exists, section 8 governs and the implementation proposal must be corrected before coding.

Statuses are mutually exclusive final classifications. A status cannot authorize remediation or broaden the scope. A partial package is not a completed inspection.

### 11.2 Precedence and mapping

| Priority | Condition | Required classification | Completion permitted? |
|---:|---|---|---|
| 1 | Authorization absent, invalid, expired, revoked, replayed, ambiguous or out of scope | INDETERMINATE (pre-connection denial) | No |
| 2 | Target, TLS peer, database identity or source role cannot be proven or mismatches authorization | INDETERMINATE | No |
| 3 | Effective privileges, read-only enforcement, snapshot consistency or required concurrent-state checks cannot be proven | INDETERMINATE | No |
| 4 | Required evidence is missing, truncated, paginated incompletely, altered, detached from commit/target, or cannot be integrity-verified | INDETERMINATE | No |
| 5 | Required query/connection/cleanup operation fails safely and evidence validity cannot be established | ERROR or INDETERMINATE according to normative section 8; never PASS/WARN | No completed report; partial report only if policy allows |
| 6 | Evidence/audit store unavailable, incomplete or unable to provide durable verified receipt | ERROR or INDETERMINATE according to normative section 8 | No FINAL package |
| 7 | Collection controls and evidence are valid and complete, but a material supported reconciliation discrepancy exists | FAIL | Yes, as a complete findings report |
| 8 | Evidence is complete enough for the authorized comparison, with only a documented non-fatal ambiguity or legacy provenance limitation | WARN | Yes, with explicit limitations |
| 9 | Required evidence is complete, all controls pass and the authorized comparison has no unexplained discrepancy | PASS | Yes, narrowly scoped |

### 11.3 Multiple conditions and precedence

- Any authorization, target, TLS, privilege, read-only, snapshot, completeness or integrity uncertainty overrides a discrepancy result. Do not report FAIL as though the comparison were valid when its evidence validity is uncertain.
- ERROR or INDETERMINATE overrides WARN and PASS.
- INDETERMINATE is used when identity, authorization, privilege, read-only enforcement, snapshot, completeness or evidence integrity cannot be established.
- ERROR is used for a technical failure where the nature of the failure is known; if that failure also makes target/evidence validity uncertain, INDETERMINATE governs.
- FAIL is available only when the collection controls and evidence validity are otherwise established and a material discrepancy is supported.
- WARN is available only for complete-enough evidence and non-fatal ambiguity; it cannot mask a failed security control.
- PASS is available only for the exact authorized query set, target, repository commit, evidence scope and snapshot. It does not prove historical SQL execution, schema correctness, production readiness or release readiness.

### 11.4 Stop reason taxonomy

Every stop must carry a stable machine-readable reason code, human-readable sanitized explanation, gate/state, timestamp, last verified checkpoint, evidence completeness and cleanup status. At minimum define codes for:
- `AUTH_MISSING`, `AUTH_INVALID`, `AUTH_EXPIRED`, `AUTH_REVOKED`, `AUTH_REPLAY`, `AUTH_SCOPE_MISMATCH`, `AUTH_SERVICE_UNAVAILABLE`.
- `RECOVERY_PREFLIGHT_FAILED`, `TARGET_ATTESTATION_INVALID`, `TARGET_IDENTITY_MISMATCH`, `TLS_PEER_MISMATCH`, `UNAPPROVED_PROXY`, `SOURCE_ROLE_MISMATCH`.
- `CREDENTIAL_LEASE_INVALID`, `PRIVILEGE_MISMATCH`, `READ_ONLY_UNVERIFIED`, `QUERY_NOT_ALLOWLISTED`, `QUERY_DIGEST_MISMATCH`.
- `RESOURCE_BOUND_EXCEEDED`, `SNAPSHOT_INCONSISTENT`, `RESULT_INCOMPLETE`, `CONCURRENT_CHANGE`, `CONNECTION_INTERRUPTED`, `OPERATOR_CANCELLED`.
- `EVIDENCE_STORE_UNAVAILABLE`, `EVIDENCE_INTEGRITY_FAILED`, `AUDIT_RECEIPT_MISSING`, `CLEANUP_UNCONFIRMED`.

The exact enumeration and mappings must be versioned and tested against the normative section 8 before implementation acceptance. Stop codes are diagnostic only and must never trigger automatic repair, migration, retry against a new target or permission change.

## 12. Consolidated gate order

The future inspector must enforce this sequence; no step may be skipped or reordered:

1. Verify supported schema/policy versions and trusted time.
2. Verify owner and DBA signatures, authority, scope, expiry, revocation and nonce.
3. Verify recovery-readiness evidence or the explicitly approved owner/DBA exception.
4. Pin immutable repository commit and validate manifest/inventory evidence.
5. Verify target attestation signature, scope, validity and revocation.
6. Atomically claim the one-time execution nonce.
7. Obtain the execution-bound short-lived credential lease.
8. Establish one bounded TLS-verified connection to the exact attested target.
9. Verify server/database identity, authenticated role, source role and effective privileges.
10. Begin explicit read-only transaction and verify server-reported state.
11. Execute only the exact DBA-approved static query templates under the approved snapshot and resource bounds.
12. Monitor required operational/privilege/endpoint conditions during collection.
13. Perform canonical post-collection identity, privilege, read-only, source-role and completeness checks.
14. Finalize evidence only in the approved encrypted store and obtain independent audit durability receipt.
15. Close the connection deterministically and emit a narrowly scoped report.
16. Require independent review and owner decision; no automatic next action.

Any failed gate stops progression. A later gate cannot compensate for an earlier failure. No fallback or retry may change target, role, credential provider, query set or snapshot.

## 13. Required future implementation acceptance evidence

Before any implementation can be accepted for a future production proposal, require:
- Schema validation and signature/revocation/replay negative tests using synthetic identities and fixtures.
- Target/TLS mismatch and unapproved proxy negative tests.
- Credential audience, target, role, expiry and revocation tests without real production secrets.
- Abort-state tests for cancellation, disconnect, timeout, process crash simulation, cleanup uncertainty and partial evidence.
- Pre/post mismatch tests for grants, memberships, endpoint, source role, read-only state, snapshot and operational activity.
- Evidence-store and audit-store failure, tamper, truncation and missing-receipt tests.
- Separation-of-duties and self-approval rejection tests.
- Reproducible dependency-isolation proof bundle and independent review.
- Full five-state/stop-code truth-table tests proving safety precedence and no remediation side effects.
- Disposable PostgreSQL integration tests only; preserve the existing test-only CLI guard.
- Independent DBA, security, code, owner and operations reviews tied to exact commits and artifact digests.

All tests must use synthetic or disposable resources. CI success is supporting engineering evidence only. It does not prove production state, approve production credentials, or authorize a production connection.

## 14. Explicit non-authorizations and current disposition

This contract does not authorize:
- Any source-code or test changes.
- Production inspector implementation.
- Production credential or secret-manager provisioning.
- Production database connection, query or evidence collection.
- Database grants, role changes, DDL, DML, migration, repair, backup, restore, PITR or failover.
- Merge, release or deployment.
- Any modification to the existing disposable-test inspector guard.

**Disposition: F-01 through F-09 have been addressed at the documentation-contract level for owner review.** This is not independent acceptance that the requirements are sufficient, not implementation acceptance and not production authorization. A separate independent review must assess this technical contract before any implementation proposal is prepared.

No code was changed or executed. No tests or CI jobs were run. No credentials were requested, no database was contacted, and no production data was accessed.


## 15. Binding closure addendum — Stage 2AZ.3.29O

This addendum binds the following requirements to the technical contract and resolves review findings R-01 through R-09 at the documentation level. The normative design section 8 remains the sole status authority.

- **R-01 Authorization trust:** identify authoritative systems for human identity/role authority, approval/revocation and nonce consumption. Define trusted issuer/key registry, authority freshness, key rotation/compromise, maximum signed-feed age, cache policy, trusted UTC clock/skew, outage and emergency-stop propagation. Stale feeds, partitions, unavailable services or ambiguous responses deny progression. Atomic nonce claim must be durable and bound to authorization/execution IDs. A lost/ambiguous claim response consumes the nonce conservatively; it remains consumed after a crash even before connection. Retry requires new owner/DBA authorization and nonce.
- **R-02 TLS revocation:** certificate chain, exact hostname/SNI, approved trust root and current revocation status are mandatory. The selected client/PKI profile must provide a reviewed revocation mechanism and enforce a defined maximum status age; missing, stale, unavailable, revoked or unverifiable status is a hard abort, with no soft-fail. PostgreSQL libpq documents CRL configuration through `sslcrl` / `sslcrldir` or `PGSSLCRL` / `PGSSLCRLDIR`; the exact build's enforcement and freshness behavior must be validated. Do not assume libpq supports OCSP. OCSP may be selected only where the chosen stack explicitly supports and validates responder identity and freshness. Certificate/trust-root rotation requires new DBA target attestation and new owner/DBA authorization; no silent mid-run trust update.
- **R-03 Privilege binding:** authorization and credential lease bind exact target/database, server-side role identity, query-set digest and DBA-approved privilege-matrix digest. Session checks prove role attributes, inherited memberships, ownership and relevant object/routine privileges, with no write/ownership/administrative capability. No SET ROLE or client-only read-only flag substitutes. Credential revocation does not prove an established PostgreSQL session ended; cancellation/expiry requires independently controlled DBA/watchdog termination or verified natural closure. Inspector has no administrative termination privilege.
- **R-04 Orphan sessions:** a separately administered watchdog detects stale sessions using a non-secret execution correlation ID. DBA owns escalation and any termination through an independently authorized channel. Inspector never reconnects for cleanup, restarts or resumes. Crash/interruption permanently marks execution incomplete; evidence reconciliation is performed only by a separately authorized custodian. Unconfirmed cleanup is INDETERMINATE.
- **R-05 Snapshot/concurrency:** the initial supported consistency profile is primary-only and uses one bounded `SERIALIZABLE READ ONLY DEFERRABLE` transaction for the complete approved catalog/ledger collection. Hot standby is out of scope because PostgreSQL does not support SERIALIZABLE isolation in hot standby; no automatic fallback to REPEATABLE READ is permitted. A future standby profile requires a separate reviewed design and owner/DBA approval. Validate exact behavior for every supported PostgreSQL version and allowlisted query, including system-catalog visibility and pagination. Failure to obtain a safe snapshot aborts. MVCC does not prove absence of transient grants, role, DDL, deployment or failover events; DBA-approved external change-control/role-grant monitoring or enforceable freeze must cover the interval. Unobservable changes mean INDETERMINATE.
- **R-06 Evidence/audit:** use unique execution IDs and monotonic idempotent event IDs in an append-only independently administered audit service. FINAL requires all artifacts durably stored and hash-verified, a manifest binding authorization/target/query set/commit/snapshot, durable audit acknowledgement of the complete event sequence and manifest digest, and independent verification before report publication. Crash between writes leaves STAGING or FINAL_PENDING_AUDIT; no automatic promotion. Only separately authorized custodian may reconcile from immutable receipts. Uncertain state is INDETERMINATE. Partial retention/deletion follows pre-approved policy and deletion is audited. No local/GitHub/CI/chat fallback.
- **R-07 Separation:** owner and DBA approvers are distinct natural persons; distinct accounts or role records held by one person are insufficient. Operator and independent run reviewer are distinct. Implementer cannot independently accept own implementation. No multi-role exception is implied.
- **R-08 Dependency provenance:** proof binds exact source commit/tree, lockfile, build configuration, generated-code inputs, lifecycle scripts, native/optional dependencies, conditional exports, build plugins, runtime configuration, tool versions and clean-environment identity. Preserve machine-readable graph outputs and independent reviewer disposition in immutable/tamper-evident storage with digests. Unknown modules, unresolved dynamic loading, unbounded process execution or source/bundle mismatch block acceptance. Document exclusions/residual risks.
- **R-09 Status:** normative design section 8 supersedes prior conditional “ERROR or INDETERMINATE” language. Partial packages cannot be PASS/WARN or completed reconciliation. Cleanup, target, privilege, snapshot, completeness, evidence, audit or finalization uncertainty is INDETERMINATE. ERROR is reserved for known technical failure where identity, retained-evidence integrity and cleanup are confirmed. Only FINAL evidence with independently verified audit durability may support a completed report.

These are requirements, not proof that any selected identity provider, PKI, watchdog, evidence store, audit service or PostgreSQL configuration exists or is deployed. Selection and validation remain future implementation-design work.

