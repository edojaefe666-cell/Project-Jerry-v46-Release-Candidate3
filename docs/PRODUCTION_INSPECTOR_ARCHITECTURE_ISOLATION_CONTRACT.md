# Production Read-Only Inspector — Architecture and Isolation Contract

Status: documentation-only architecture contract — not implementation approval and not production authorization.

Stage: 2AZ.3.29K  
Branch: `work/wp-01-owner-isolation-stage-2ae`  
Normative design: `docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md`  
Traceability baseline: `docs/PRODUCTION_INSPECTOR_IMPLEMENTATION_TRACEABILITY.md`  
Repository gap assessment: `docs/PRODUCTION_INSPECTOR_TRACEABILITY_GAP_ASSESSMENT.md`

## 1. Purpose

Define the future logical architecture, trust boundaries, dependency restrictions, control ownership and acceptance evidence for a separately approved production read-only migration inspector.

This contract is a planning artifact only. It does not create source files, select a production driver configuration, define executable SQL, provision credentials, authorize a connection, or authorize production inspection.

All future components named below are logical responsibilities, not existing modules or approved file paths. No component in this contract is represented as implemented.

## 2. Non-negotiable safety invariants

1. **Separate entry point:** production inspection must use a future production-specific entry point. Do not add a production flag, environment override or alternate mode to `scripts/inspect-sql-migration-ledger.ts`.
2. **Preserve the test-only boundary:** the existing inspector CLI must retain its `NODE_ENV=test` and disposable-database-name checks. No bypass, weakening or reinterpretation is allowed.
3. **No migration execution reachability:** the production inspector must not import, invoke, spawn, dynamically load or otherwise reach `scripts/apply-sql-migrations.ts`, migration runners, bootstrap scripts, schema push commands, repair tools or migration mutation utilities.
4. **No application startup reachability:** the production inspector must not import `src/db/index.ts`, server startup, application services, runtime dependency containers or modules that create application pools or perform startup side effects.
5. **No mutation capability:** the production inspector exposes no DDL, DML, CALL, DO, COPY, role switching, grant, repair, migration, backup, restore, PITR, failover, merge or deployment operation.
6. **No arbitrary SQL:** only separately reviewed, version-controlled, static SQL templates may be selected. No user-supplied SQL, dynamic fragments, arbitrary identifiers, unreviewed views, routines, extension functions or unsafe helpers.
7. **Fail closed:** missing, ambiguous, stale, mismatched or unverifiable authorization, target, TLS, privilege, read-only, completeness, concurrency or evidence-integrity conditions prevent a PASS and stop collection as specified by the normative design.
8. **No automatic fallback:** never switch to another endpoint, role, database, replica/primary, credential source, query set or inspector after a failure. A changed target or scope requires renewed review and authorization.
9. **Independent gates:** design acceptance, implementation acceptance, CI success and production inspection authorization are separate decisions. None implies another.
10. **Owner authority:** no production implementation or inspection proceeds without the owner's separate explicit approval of the exact next scope. A production run additionally requires the exact written authorization and DBA attestation defined in the normative design.

## 3. Existing repository components and explicit isolation rules

The following are existing repository components observed during the Stage 2AZ.3.29J assessment. Their current behavior is described to establish boundaries, not to authorize changes.

| Existing component | Current role | Contractual treatment |
|---|---|---|
| `scripts/inspect-sql-migration-ledger.ts` | Test-only CLI and injected ledger reconciliation function; CLI guard restricts use to test/disposable database configuration. | Preserve unchanged as the disposable-test inspector. Do not add production mode, production credentials, production target logic or bypass flags. Its pure comparison logic may be studied or selectively reused only after separate design review; do not make it a production entry point. |
| `scripts/inspect-sql-migration-ledger.test.ts` | Unit tests for the existing test inspector. | Reusable as regression tests for its current contract. Additions require a separate approved test scope; do not claim these tests prove production safety. |
| `scripts/test-sql-migration-bootstrap.ts` | Mutating disposable integration harness that creates databases/roles, applies migrations and cleans up test fixtures. | Strictly disposable-test-only. Never import, invoke, wrap or repurpose from a production inspector. Never provide it production credentials or endpoints. |
| `scripts/apply-sql-migrations.ts` | Migration runner that creates the ledger table and executes migration SQL. | Prohibited dependency and prohibited execution path. No import, spawn, dynamic load, callback or indirect invocation from the inspector. |
| `src/db/index.ts` | Application database module; creates a module-level pool and exports the application DB. | Prohibited dependency. Do not import it, directly or transitively, because import constructs application runtime database resources and can introduce unrelated side effects. |
| `scripts/verify-sql-migration-manifest.ts` | Repository-only manifest/file inventory and checksum validation. | Candidate repository-evidence adapter only. It must operate on an immutable repository snapshot and its limits must remain explicit; hashes do not prove historical execution. |
| `drizzle/migration-manifest.json` | Repository migration inventory and provenance metadata. | Read only as repository evidence pinned to an exact commit. Preserve `legacy_unverified` unless independent historical evidence supports a change through a separately approved process. |
| `package.json` scripts `db:migrate`, `db:test:migrations`, `verify:migration-ledger` | Migration execution, disposable bootstrap and test-only inspector commands. | Production inspector must not delegate to or call these scripts. Existing script behavior and test-only guard are not changed by this contract. |
| `.github/workflows/postgres-bootstrap-verification.yml` | Disposable PostgreSQL 16/17 bootstrap verification. | Reusable as evidence of disposable integration behavior only. It must not receive production secrets or target production. |
| `.github/workflows/ci.yml` | General repository CI, including disposable database-backed verification. | CI success is supporting test evidence only, not production authorization or proof of production state. |

## 4. Future logical architecture

The future production inspector, if separately authorized for implementation, must have the following logical boundaries. Boundaries may be combined into fewer source files only if a future design review demonstrates equivalent isolation and independently testable responsibilities. No boundary may be silently omitted.

### A. Authorization and policy gate

Responsibilities:
- Parse and validate a signed or otherwise independently verifiable written authorization record.
- Bind owner, DBA, operator, independent reviewer, exact target, schema scope, immutable repository SHA, evidence categories, approved window and retention policy.
- Validate recovery-readiness evidence: backup, PITR coverage/window, retention, restore owner and restore-test evidence.
- Enforce the dual owner/DBA written exception process where applicable.
- Return an explicit pre-connection allow/deny decision and a non-secret authorization reference.

Restrictions:
- No database connection or credential request before the gate passes.
- No authorization inferred from a chat approval for documentation work, CI status, merged code, a branch name or an operator assertion.
- The gate cannot create or modify the authorization record.

### B. Target attestation verifier

Responsibilities:
- Resolve the exact target from an owner/DBA-approved inventory record.
- Compare expected endpoint identity, database identity, schema scope and permitted source role with independently observed server identity.
- Bind target attestation to the approved window and authorization.
- Detect endpoint/failover mismatch and require pre/post checks.

Restrictions:
- A connection string, DNS result, environment variable, display name or database name alone is not target proof.
- No fallback endpoint or automatic failover to a different target.
- Any mismatch or unavailable required identity field aborts as INDETERMINATE.

### C. Credential broker boundary

Responsibilities:
- Obtain short-lived, audience-restricted credentials through an approved secret manager after authorization and preflight gates pass.
- Keep secret values in process memory only as required by the approved client integration.
- Expose no secret value to logs, reports, CLI arguments, source, environment dumps, chat or CI artifacts.

Restrictions:
- No pasted credentials, long-lived static secret, source-controlled secret, command-line password or report-embedded connection string.
- Credential provisioning is not permitted by this documentation stage.
- Credential broker cannot broaden target, role or query scope.

### D. Connection and TLS identity adapter

Responsibilities:
- Create a bounded, purpose-built connection with exact DBA-attested host identity.
- Enforce certificate-chain and hostname verification (verify-full equivalent), approved trust roots and explicit SNI where supported.
- Enforce approved connection, statement, lock, idle-transaction and transaction bounds.
- Record non-secret peer-identity and source-role verification results.

Restrictions:
- Must not use or import `src/db/index.ts`.
- Must not create the application's shared pool or use application runtime configuration.
- No insecure TLS fallback, disabled certificate checks, silent endpoint changes or unbounded retries.
- Prefer a single bounded connection for one inspection.

### E. Session identity and effective-privilege verifier

Responsibilities:
- Verify authenticated/current role, memberships and inherited capabilities.
- Check elevated role attributes, database/schema/object privileges, ownership and every privilege needed by the approved query set.
- Compare observed state to the DBA-approved query-to-privilege matrix.
- Repeat required checks after collection and detect changes.

Restrictions:
- No `SET ROLE`, session authorization switch or privilege change to make checks pass.
- Unknown or unverifiable effective privilege state aborts.
- Unexpected write, ownership, superuser or administrative capability aborts.

### F. Static query registry and query executor

Responsibilities:
- Load only version-controlled, statically defined query templates that have stable IDs, source hashes, purpose, object scope, parameters, expected output and DBA-approved privilege requirements.
- Review all functions, views, operators, extension dependencies, volatility and lock behavior before allowlisting.
- Execute only the exact approved templates with validated scalar parameters and deterministic ordering.
- Enforce query-specific result bounds and timeouts.

Restrictions:
- No arbitrary SQL API, dynamic SQL assembly, dynamic identifiers, caller expressions, unreviewed view/routine or extension helper.
- No DDL, DML, CALL, DO, COPY, role switching or application data query.
- A query not on the approved registry cannot execute.
- Any template/hash/version mismatch aborts and invalidates the evidence package.

### G. Read-only transaction and snapshot coordinator

Responsibilities:
- Start an explicit read-only transaction.
- Verify server-reported read-only state before queries and re-check at required checkpoints and completion.
- Apply bounded transaction-local settings.
- Define the approved snapshot/isolation model, deterministic pagination and completeness accounting.
- Coordinate source role/freshness and pre/post operational change checks.

Restrictions:
- `BEGIN READ ONLY` alone is not proof of the complete security boundary.
- No read/write transaction, unbounded scan, uncontrolled pagination, silent partial result or automatic retry.
- If consistency/completeness cannot be established, do not produce PASS.

### H. Repository evidence adapter

Responsibilities:
- Pin exact immutable commit SHA before database collection.
- Validate manifest structure, complete migration filename inventory, checksums and provenance labels.
- Record validator version and repository evidence digest.
- Preserve legacy provenance limitations.

Restrictions:
- No moving branch-only comparison.
- No claim that a matching current checksum proves historical execution or production schema equivalence.
- Do not alter migration files, manifest or ledger.

### I. Evidence integrity and protected storage adapter

Responsibilities:
- Separate restricted raw evidence from a sanitized human-readable summary.
- Hash each evidence artifact and top-level manifest.
- Bind authorization reference, target attestation, commit, query-set version, inspector version, timestamps, completeness counts and status.
- Store raw evidence only in owner-approved encrypted, access-controlled storage with audit, retention and deletion controls.

Restrictions:
- No raw production evidence in public repositories, ordinary CI artifacts, issues, chat, public logs or unapproved storage.
- No secrets, credentials, connection strings or application data in output.
- No PASS if artifact integrity or completeness cannot be verified.

### J. Reconciliation and five-state status evaluator

Responsibilities:
- Reconcile repository inventory, manifest, migration ledger and only the separately approved catalog evidence.
- Implement the authoritative five-state semantics from design section 8: PASS, WARN, FAIL, ERROR and INDETERMINATE.
- Enforce safety/completeness precedence and explicit non-claims.
- Ensure discrepancy results never trigger remediation.

Restrictions:
- Do not reuse the current four-state test inspector classification without a separately reviewed formal mapping.
- No inference of historical execution, schema correctness, production readiness or release readiness from a filename match, timestamp, hash or CI result.
- No automatic repair, migration, ledger insertion/deletion or grant change.

### K. Audit and report adapter

Responsibilities:
- Emit versioned machine-readable JSON and concise human summary.
- Record non-secret authorization reference, target ID, operator, start/end, inspector/query versions, status, evidence digests and reviewer sign-off fields.
- Record stop reason and omissions without exposing secrets or restricted raw evidence.

Restrictions:
- Reviewer sign-offs remain unset until independently performed.
- Report generation cannot authorize a connection or trigger follow-on actions.
- Reports must state the narrow comparison and its limitations.

### L. Independent acceptance gate

Responsibilities:
- Collect traceability from every requirement to code, tests, query hashes, reviewer evidence and acceptance result.
- Require separate DBA, security, code, owner and operations review as applicable.
- Verify disposable-only test evidence and preserve the test-only CLI boundary.
- Present a production-inspection proposal for separate owner decision only after implementation acceptance.

Restrictions:
- No component may self-approve its own security or DBA review.
- CI success cannot automatically open a production connection.
- No deployment or production operation is triggered by acceptance.

## 5. Trust-boundary and data-flow contract

The intended future order is strictly gated:

1. Owner authorization record and DBA attestation are validated.
2. Recovery-readiness preflight is validated, including any properly approved exception.
3. Immutable repository evidence is pinned and validated.
4. Target identity and approved source role are resolved from attested inventory.
5. Short-lived credentials are requested from the approved secret manager.
6. A dedicated TLS-verified bounded connection is established to the exact attested endpoint.
7. Session identity and effective privileges are verified.
8. A read-only transaction is begun and server state verified.
9. Only allowlisted static queries are executed under the approved snapshot and resource bounds.
10. Read-only state, endpoint, source role, privileges and operational change state are re-checked.
11. Evidence is integrity-checked and written to the approved protected store; sanitized report is generated separately.
12. Connection is closed deterministically; independent review follows.

Any failed gate stops progression. No subsequent step is attempted by fallback or operator convenience. Partial evidence, if any, is preserved only under the approved evidence policy and clearly marked incomplete.

## 6. Dependency rules

### 6.1 Allowed dependency direction

Future production inspector boundaries may depend on:
- Small pure validation and serialization utilities with no database/application side effects.
- Explicit interfaces supplied by the authorization, attestation, secret, connection, query, evidence and audit adapters.
- The pinned repository snapshot and the approved static query registry.

Dependencies must be injected or explicitly constructed at the production entry boundary. No hidden global pool, implicit environment-based target selection or application-wide singleton is permitted.

### 6.2 Prohibited dependency edges

The future production inspector must have no direct or transitive dependency edge to:
- `scripts/apply-sql-migrations.ts` or any migration execution runner.
- `scripts/test-sql-migration-bootstrap.ts` or any database/role/bootstrap fixture creator.
- `src/db/index.ts` or application database singleton/pool initialization.
- Server entry points, application service containers, scheduled workers or runtime task execution.
- Schema push, DDL generation, repair, restore, backup, PITR or failover command modules.
- Arbitrary shell execution or a generic command runner capable of invoking those paths.
- Any code path that writes to the inspected database or changes grants/roles.

The future architecture review must inspect static imports, dynamic imports, package scripts, child-process calls, dependency injection registrations, transitive imports and build bundling. A textual grep alone is insufficient to prove absence of reachability.

### 6.3 Existing test infrastructure isolation

The existing disposable inspector, migration manifest tests, bootstrap harness and PostgreSQL 16/17 workflows remain separate test infrastructure. They may provide regression fixtures and test patterns. They must never be linked to production credentials or configured with production endpoints.

## 7. Control ownership map

The following assigns future logical ownership of the 21 traceability controls. It does not claim implementation.

| Control | Primary logical owner | Required independent counterpart |
|---|---|---|
| T-01 Entry-point isolation | Production entry boundary / dependency policy | Independent code reviewer |
| T-02 Authorization and target attestation | Authorization gate + target verifier | Owner and DBA |
| T-03 Recovery-readiness preflight | Authorization/preflight gate | Owner and DBA |
| T-04 Effective privileges | Session privilege verifier | DBA + security reviewer |
| T-05 TLS peer identity | Connection/TLS adapter | Security reviewer + DBA |
| T-06 Static SQL allowlist | Query registry/executor | DBA + security reviewer |
| T-07 Read-only transaction | Transaction coordinator | Independent code reviewer + DBA |
| T-08 Resource bounds and cleanup | Connection adapter + query executor | DBA + code reviewer |
| T-09 Primary-only source-role policy; standby excluded pending separate profile | Target verifier + source-role evaluator | Owner and DBA |
| T-10 Immutable repository evidence | Repository evidence adapter | Independent code reviewer |
| T-11 Snapshot consistency/completeness | Snapshot coordinator | DBA + code reviewer |
| T-12 Concurrent-change detection | Target/session pre-post verifier | DBA + operations |
| T-13 Evidence minimization | Query registry + evidence adapter | Security/privacy reviewer |
| T-14 Raw evidence confidentiality | Protected storage adapter | Owner + security reviewer |
| T-15 Evidence integrity/audit | Evidence integrity + audit adapters | Independent reviewer |
| T-16 Five-state status semantics | Reconciliation/status evaluator | Independent code reviewer + security reviewer |
| T-17 Historical/schema non-claims | Status evaluator + report adapter | Independent acceptance reviewer |
| T-18 Stop conditions/fail-closed | Shared safety gate / orchestration boundary | Security reviewer + DBA |
| T-19 Report schema/sign-off | Audit/report adapter | Independent acceptance reviewer |
| T-20 Disposable verification | Test/CI architecture | Independent code/security reviewer + DBA |
| T-21 Separate production authorization | Authorization gate + independent acceptance gate | Owner and DBA |

## 8. Required architecture acceptance evidence

Before any implementation stage is proposed, its design package must include:

1. Component diagram showing all logical boundaries and trust boundaries.
2. Static and transitive dependency graph proving prohibited dependency edges are absent.
3. Entry-point and package-script inventory proving the existing test CLI guard remains intact.
4. Explicit data-flow diagram showing authorization and recovery preflight before credentials and connection.
5. Interface contracts for authorization, target attestation, secret retrieval, TLS connection, privilege verification, query registry, snapshot, evidence storage, status and audit.
6. Threat model updated against the actual proposed dependency graph and data flow.
7. DBA-reviewed privilege matrix and query-template review process; actual query SQL is a later separately approved artifact.
8. Failure/abort matrix for every required fail-closed condition.
9. Test plan covering positive and negative cases on disposable infrastructure only.
10. Independent security, DBA and code-review acceptance records, with owner decision still separate.

A diagram, interface sketch or architecture review is not evidence that a component exists or has passed tests.

## 9. Stage boundaries and approval sequence

The following approvals are separate and sequential:

- **A. Architecture contract review:** owner reviews this logical boundary contract. No code is changed.
- **B. Detailed technical design:** after separate authorization, define concrete source paths, interface schemas, trust policies, query-set design and test cases. Still no production access.
- **C. Implementation authorization:** a separate explicit approval names exact files, scope, tests and commit boundaries.
- **D. Disposable verification:** tests run only against disposable local/CI databases and controlled certificate fixtures.
- **E. Independent acceptance:** DBA, security, code and operations evidence is reviewed; no production access is implied.
- **F. Production inspection authorization:** separate written authorization for one exact target, role, scope and window, with current recovery-readiness evidence and DBA attestation.

No stage is automatically approved by completion of the previous stage.

## 10. Explicit non-authorizations

This contract does not authorize:
- Creation or modification of production inspector source code.
- Addition of package scripts, dependencies, workflows, secrets or environment variables.
- Production credential or secret-manager provisioning.
- Production connection, metadata query or evidence collection.
- Database grants, role changes, schema changes, DDL, DML, migration, repair, backup, restore, PITR or failover.
- Running the bootstrap harness or migration runner against anything other than disposable test infrastructure.
- Merge, release, deployment or alteration of the existing disposable-test inspector guard.

Each item requires a separate, explicit approval and scope.

## 11. Current disposition

**Architecture and isolation contract prepared for owner review only.** This document defines logical boundaries and dependency prohibitions. It does not establish that a production inspector exists, that any control is implemented, or that production inspection is safe or authorized.

No source code was changed, no tests or CI jobs were run, no credentials were requested, no database was contacted, and no migration, repair, merge or deployment occurred under Stage 2AZ.3.29K.
