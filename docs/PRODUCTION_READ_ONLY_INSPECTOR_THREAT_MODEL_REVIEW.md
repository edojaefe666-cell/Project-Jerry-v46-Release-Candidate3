# Production Read-Only Migration Inspector — Threat Model Review

Status: independent design review record — documentation only; no implementation or production authorization.

## 1. Review scope

Reviewed:
- docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md
- docs/PRODUCTION_MIGRATION_EVIDENCE_READINESS.md
- scripts/inspect-sql-migration-ledger.ts (source-level boundary reference only)

Review objective: identify threats to confidentiality, integrity, availability, target identity, evidence integrity, and the claimed read-only boundary before any implementation is proposed.

This review did not connect to any database, request credentials, execute repository tests, alter source code, or inspect production data. It is not a penetration test, DBA approval, implementation review, or authorization to access production.

## 2. Overall assessment

**Disposition: ACCEPT WITH REQUIRED DESIGN CLARIFICATIONS BEFORE IMPLEMENTATION.**

The design has strong baseline controls: separation from the disposable-test CLI, explicit owner authorization, target attestation, least privilege, verified TLS, read-only transactions, static query allowlisting, stop conditions, evidence hashing, and independent review.

The principal residual risk is that a PostgreSQL read-only transaction is not, by itself, proof that every SELECT is harmless. PostgreSQL permits some operations in read-only transactions that can still have external or operational effects, and user-defined functions may have behavior beyond ordinary table writes. A future implementation must therefore constrain query construction and dependencies, not merely reject DML/DDL.

No production inspection should be proposed until the required clarifications in section 8 are incorporated into the design and implementation plan.

## 3. Assets and security objectives

| Asset | Security objective |
|---|---|
| Production database and schema | No writes, DDL, locks, load spikes, or operational disruption caused by inspection |
| Credentials and connection metadata | Confidentiality; no leakage into logs, reports, source, or chat |
| Target identity and authorization | Connect only to the exact approved target and scope |
| Migration ledger and catalog evidence | Complete, accurate, minimally collected, and access-controlled |
| Repository commit and manifest | Reproducible provenance and integrity |
| Reconciliation report | No overstated claims; findings traceable to source evidence |
| Audit trail | Tamper-evident record of who authorized and performed the inspection |

## 4. Trust boundaries and attack surfaces

1. **Authorization boundary:** owner approval, DBA target attestation, reviewer identity, scope and inspection window.
2. **Credential boundary:** secret manager, short-lived credential delivery, database authentication.
3. **Network/TLS boundary:** DNS, endpoint, proxy/pooler, TLS certificate chain, hostname identity, failover routing.
4. **Database privilege boundary:** authenticated role, inherited roles, object grants, ownership, superuser and elevated attributes.
5. **Query boundary:** inspector code, fixed SQL templates, catalog functions, database extensions and user-defined functions.
6. **Evidence boundary:** raw outputs, report generation, hashing, storage, logs, reviewer access and retention.
7. **Repository boundary:** pinned commit, manifest validator, migration file inventory and possible concurrent branch movement.

A failure at any trust boundary must fail closed. A later implementation must bind each evidence record to the exact authorization, target attestation, repository commit, query-set version, and collection session.

## 5. Threat register

### T1 — Wrong database or environment selected
- **Risk:** Critical
- **Threat:** A stale URL, typo, environment-variable override, DNS change, proxy route, or failover sends the inspector to an unintended database.
- **Required mitigation:** Independently attested target identity; compare server-reported database and role with approved values; validate TLS hostname; pin the expected endpoint identity; abort on mismatch or ambiguity. Never infer production identity from a database-name prefix alone.
- **Residual risk:** A trusted proxy or infrastructure control plane could route traffic in a way not fully represented by server metadata. DBA attestation and infrastructure-level endpoint controls remain necessary.

### T2 — Credentials or connection details leak
- **Risk:** High
- **Threat:** Secrets appear in command-line arguments, process listings, debug logs, exception messages, reports, telemetry, or evidence archives.
- **Required mitigation:** Secret-manager-only delivery, short-lived credentials, redaction at logging boundaries, no connection URL logging, no secret-bearing command arguments, and automated secret-leak tests.
- **Residual risk:** Host-level compromise or secret-manager compromise is outside the inspector's control.

### T3 — Effective role has hidden write or administrative capability
- **Risk:** Critical
- **Threat:** Inherited role membership, ownership, superuser, security-definer behavior, or unexpected grants provide capabilities beyond the intended read scope.
- **Required mitigation:** DBA-reviewed privilege matrix; check current role, role memberships, superuser/createdb/createrole/replication/bypass-RLS attributes where applicable, ownership, and effective privileges for every queried object. Do not rely on a single read-only flag or one table-level grant check. Require independent DBA attestation.
- **Residual risk:** Privilege changes made concurrently after preflight. The DBA must freeze the inspection identity's grants for the approved window or attest that concurrent privilege changes are monitored; the inspector must re-check the relevant state before and after collection.

### T4 — SELECT invokes a side-effecting function or extension
- **Risk:** Critical
- **Threat:** A SELECT expression invokes a volatile, SECURITY DEFINER, extension-provided, external-I/O, or otherwise side-effecting function; a read-only transaction does not necessarily neutralize external effects.
- **Required mitigation:** Fixed, reviewed SQL templates only; no dynamic SQL or caller-supplied expressions; avoid user-defined functions and extension functions entirely unless separately reviewed and proven safe. Restrict queries to simple catalog/table reads and built-in expressions whose behavior is understood. No arbitrary views or helper functions unless their definitions and dependencies are reviewed.
- **Residual risk:** Database-side hooks, extensions, compromised database software, or privileged malicious actors remain outside application-level guarantees.

### T5 — Read-only transaction is not enforced or is misreported
- **Risk:** High
- **Threat:** A connection is not actually in a read-only transaction, transaction state is changed, or an error path reconnects without reapplying controls.
- **Required mitigation:** Start each connection in an explicit read-only transaction; verify transaction state before and during queries; use a dedicated read-only database role; set bounded transaction-local timeouts; no session role changes; close and discard the connection on any control failure. Reapply all controls on any separately authorized new connection.
- **Residual risk:** A compromised database server can lie about transaction state. Database-level least privilege and infrastructure trust are still required.

### T6 — TLS identity is not actually verified
- **Risk:** High
- **Threat:** Encryption is enabled but hostname verification or certificate-chain validation is absent; a proxy or attacker impersonates the target.
- **Required mitigation:** Require certificate-chain and hostname verification (equivalent to PostgreSQL verify-full semantics), explicit expected hostname/SNI, approved trust roots, and negative tests for hostname and certificate mismatch. Do not treat encryption-only mode as authenticated TLS.
- **Residual risk:** Compromise of trusted CA material, DNS, or approved proxy infrastructure.

### T7 — Inspection overloads production or interferes with operations
- **Risk:** High
- **Threat:** Broad catalog scans, large ledger output, long transactions, lock waits, excessive connections, or repeated retries create load or interfere with migrations/failover.
- **Required mitigation:** Prefer a DBA-approved read replica/standby when available and suitable; otherwise require explicit approval for the primary. Use narrow indexed reads, bounded result sizes, one connection, statement/lock/idle/connection timeouts, no unbounded retry, and an agreed maintenance window. Record replica replay position/lag or freshness metadata when using a standby. Abort if an active migration/deployment or operational alert is present.
- **Residual risk:** Even catalog reads consume resources; standby data may lag. Report source freshness and do not equate replica evidence with instantaneous primary state.

### T8 — Evidence is incomplete, altered, or detached from its context
- **Risk:** High
- **Threat:** Truncation, partial pagination, encoding/timezone errors, altered files, or missing query metadata produce a misleading reconciliation.
- **Required mitigation:** Define deterministic query ordering and completeness checks; record row counts, pagination completion, server/transaction snapshot metadata where appropriate, timestamps and timezone; hash each artifact and a top-level evidence manifest; bind hashes to commit, target attestation, query-set version, and authorization reference. Incomplete collection must be ERROR or INDETERMINATE, never PASS.
- **Residual risk:** A malicious or compromised database can return false but internally consistent results.

### T9 — Evidence package leaks sensitive schema or operational information
- **Risk:** High
- **Threat:** Migration names, object definitions, ownership, grants, host metadata, or timestamps are exposed through broadly accessible logs, CI artifacts, tickets, or chat.
- **Required mitigation:** Data minimization; no application row data; access-controlled encrypted evidence storage; retention limits; no public CI artifacts; redact host details and identities from summaries; separate raw evidence from sanitized report.
- **Residual risk:** Authorized reviewers can still disclose information. Access must be individually attributable and audited.

### T10 — Repository branch or manifest changes during review
- **Risk:** Medium
- **Threat:** A moving branch ref causes the repository evidence to differ from the source reviewed or from the report.
- **Required mitigation:** Pin immutable commit SHA before validation; fetch and verify files at that SHA; record branch only as descriptive metadata; never use branch HEAD as the evidence identity. Hash the manifest and each migration file.
- **Residual risk:** The pinned repository history itself may not prove historical deployment execution; legacy provenance remains unverified without independent artifacts.

### T11 — Automated remediation is triggered by a discrepancy
- **Risk:** Critical
- **Threat:** An operator or future implementation interprets missing/unexpected ledger entries as permission to apply, delete, rename, or repair.
- **Required mitigation:** Strictly report-only behavior; no migration-runner dependency; no remediation buttons or code paths; discrepancy output must explicitly state that no repair is authorized. Separate owner approval is required for every remediation proposal.
- **Residual risk:** Human operators may act outside the tool. Reports must avoid prescriptive repair instructions.

### T12 — Audit trail is incomplete or mutable
- **Risk:** Medium
- **Threat:** Authorization, operator, target, query version, stop events, or evidence hashes cannot be reconstructed.
- **Required mitigation:** Append-only or tamper-evident audit storage controlled outside the inspector host; record start/end and all aborts; include authorization ID, target attestation ID, commit SHA, tool/query versions, outcome, and evidence digest. Never place secrets or raw application data in logs.
- **Residual risk:** Compromise of the external audit platform or privileged administrators.

## 6. Design strengths retained

The following controls are appropriate and should remain mandatory:
- Separate production-specific entry point; preserve the existing disposable-test CLI guard.
- Explicit owner authorization and independent DBA target attestation.
- Dedicated least-privilege identity and verified TLS.
- Read-only transactions as defense in depth.
- Reviewed fixed query set and restricted evidence scope.
- Stop-on-uncertainty behavior.
- No automatic migration, repair, privilege change, merge, or deployment.
- Independent review and disposable-database verification before any production proposal.
- Explicit distinction between repository inventory, ledger evidence, historical execution, and schema equivalence.

## 7. Residual risks and limitations

Even a correctly implemented inspector cannot prove:
- That the database has not been compromised or is returning truthful results.
- That current ledger rows prove the exact SQL bytes historically executed.
- That current schema objects are semantically equivalent to intended application behavior.
- That a replica is fully current with the primary unless freshness is independently established.
- That external infrastructure, secret management, DNS, TLS trust roots, or audit storage are uncompromised.
- That human operators will not perform unauthorized remediation after reading the report.

All such limitations must appear in any future report. A clean inventory comparison must not be described as production readiness.

## 8. Required design clarifications before implementation

Update the design specification before proposing implementation to address:

1. **SELECT side effects:** explicitly prohibit arbitrary/user-defined/extension function invocation, unsafe views, dynamic expressions, and unreviewed catalog helpers; require static query templates with dependency review.
2. **Role verification:** define a complete DBA-reviewed privilege checklist, including inherited memberships, ownership, superuser and elevated role attributes, and effective privileges on all queried objects.
3. **TLS identity:** specify full certificate-chain plus hostname verification and expected hostname/SNI; encryption alone is insufficient.
4. **Replica/primary policy:** prefer an approved read replica where suitable; if primary inspection is required, require explicit DBA/owner approval, a maintenance window, and tighter resource bounds. Record replica freshness/lag.
5. **Completeness and snapshot:** define deterministic ordering, pagination/row-count checks, snapshot consistency expectations, timestamps/timezone, and fail-closed handling for partial results.
6. **Evidence protection:** separate raw restricted evidence from sanitized summaries; define encryption, access control, retention, audit, and no-public-artifact rules.
7. **Concurrent changes:** define how role grants, endpoint/failover changes, and migration activity are checked across the inspection window.
8. **PASS semantics:** keep PASS narrowly scoped to the exact evidence comparison and never let it imply historical execution proof, schema correctness, or release readiness.

These are design changes only. They do not authorize implementation or production access.

## 9. Review conclusion

**ACCEPT WITH REQUIRED DESIGN CLARIFICATIONS BEFORE IMPLEMENTATION.**

The current design is a sound starting point but is not implementation-ready until section 8 is addressed. The highest-priority concern is that read-only transaction mode alone cannot guarantee that all SELECT operations are side-effect-free. Static query allowlisting, function/dependency restrictions, least privilege, target identity verification, and evidence completeness must work together.

No production inspector was implemented or run during this review. No production connection, query, credential, migration, repair, merge, or deployment occurred. Production migration history, live ledger consistency, and live schema equivalence remain unverified.


## 10. Follow-up addendum — Stage 2AZ.3.29F

Status: documentation cross-check only; not a new independent security review or implementation approval.

The original review conclusion in sections 2 and 9 is preserved as the historical disposition at the time of that review: **ACCEPT WITH REQUIRED DESIGN CLARIFICATIONS BEFORE IMPLEMENTATION.** It is not retroactively rewritten.

A subsequent source-level documentation cross-check confirmed that the eight clarification topics requested in section 8 are now represented in `docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md`, section 14:

1. Static query allowlist and side-effect exclusion.
2. Complete role and effective-privilege verification.
3. Full TLS peer identity verification.
4. Primary-versus-replica policy and operational bounds.
5. Snapshot consistency and completeness.
6. Evidence confidentiality, integrity, and retention.
7. Concurrent endpoint, privilege, and migration changes.
8. Narrow PASS semantics.

This addendum confirms presence of those design topics only. It does not independently validate their implementation, prove that future code will enforce them, or close the original security review as an implementation-ready approval.

The cross-document consistency review recorded in `docs/PRODUCTION_INSPECTOR_DESIGN_CONSISTENCY_REVIEW.md` identified readiness-checklist alignment work and a stale review disposition. Stage 2AZ.3.29F synchronizes the readiness checklist with the design's controls and authoritative status contract. The checklist retains backup/PITR and restore-test evidence as mandatory by conservative default until an explicit owner/DBA decision is recorded in any future inspection authorization.

The original threat model and residual risks remain applicable. A future implementation still requires a separate implementation proposal, code/security review, DBA review of the exact query set and privilege matrix, disposable-environment tests, and separate explicit owner authorization before any production connection. No such authorization is granted by this addendum.

No production connection, query, credential request, production data access, implementation, migration, repair, merge, or deployment occurred during this documentation update.


## Stage 2AZ.3.29Q superseding source-role and TLS policy addendum

This addendum supersedes the earlier preference for a read replica/standby in §§5 and 8 and the replica/primary recommendation in the residual-risk summary, for the initial inspector profile only.

- Initial profile is primary-only and uses the bounded `SERIALIZABLE READ ONLY DEFERRABLE` transaction defined in the normative design.
- Hot standby/read-replica targets are out of scope and must be rejected before credential retrieval or evidence collection. PostgreSQL documentation states SERIALIZABLE is unavailable in hot standby; no automatic downgrade to REPEATABLE READ is permitted.
- A future standby profile requires a separate reviewed technical design, explicit limitations and acceptance semantics, exact PostgreSQL-version/query validation, and owner/DBA approval.
- TLS revocation checking is mandatory and fail-closed. Missing, stale, unavailable, revoked or unverifiable status aborts; soft-fail is prohibited. PostgreSQL libpq's documented CRL inputs are `sslcrl` / `sslcrldir` and `PGSSLCRL` / `PGSSLCRLDIR`; do not assume libpq supports OCSP.
- These are design constraints only. No actual target, PKI provider, client build, DBA attestation or production run is approved.

References:
- https://www.postgresql.org/docs/16/hot-standby.html
- https://www.postgresql.org/docs/16/libpq-ssl.html
