# Production Read-Only Inspector — Independent Traceability Gap Assessment

Status: repository source/documentation assessment only — no implementation approval or production authorization.

Assessment stage: Stage 2AZ.3.29J  
Branch inspected: `work/wp-01-owner-isolation-stage-2ae`  
Traceability baseline: `docs/PRODUCTION_INSPECTOR_IMPLEMENTATION_TRACEABILITY.md`

## 1. Scope and method

This assessment compares the 21 planned controls in the traceability baseline with the repository files inspected on the branch. It is a source/documentation review only. No code was changed or executed; no tests or CI jobs were run; no credentials were requested; no database was contacted.

Files inspected:
- `scripts/inspect-sql-migration-ledger.ts`
- `scripts/inspect-sql-migration-ledger.test.ts`
- `scripts/test-sql-migration-bootstrap.ts`
- `scripts/verify-sql-migration-manifest.ts`
- `scripts/verify-sql-migration-manifest.test.ts`
- `src/db/index.ts`
- `drizzle/migration-manifest.json`
- `package.json`
- `.github/workflows/ci.yml`
- `.github/workflows/postgres-bootstrap-verification.yml`
- `docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md`
- `docs/PRODUCTION_MIGRATION_EVIDENCE_READINESS.md`
- `docs/PRODUCTION_INSPECTOR_IMPLEMENTATION_TRACEABILITY.md`

The repository file list did not contain the previously assumed `.github/workflows/postgres-bootstrap.yml`; the actual workflow is `.github/workflows/postgres-bootstrap-verification.yml`. This is a path correction, not a workflow change.

## 2. Executive disposition

**The repository contains a useful disposable-test migration-ledger inspector and migration-manifest validator, but it does not contain a production read-only inspector. The 21-control production design remains unimplemented.**

Reusable foundations are limited to:
- Repository-only migration manifest validation and SHA-256 inventory checking.
- A dependency-injected ledger reconciliation function.
- A fixed set of currently hard-coded ledger inspection SQL statements.
- A read-only transaction request and deterministic ledger ordering.
- Unit fixtures and disposable PostgreSQL bootstrap/integration coverage.
- CI workflows using disposable PostgreSQL 16 and 17 services.

These foundations do not establish production target identity, authorization, effective privileges, full TLS peer identity against an attested hostname, recovery-readiness approval, query-set approval/versioning, snapshot guarantees, concurrency protection, protected evidence storage, or the five-state production status contract.

No production inspector entry point, production authorization gate, production credential flow, production evidence store, production query package, or production report schema was identified in the inspected files.

## 3. Repository architecture and reusable foundations

### 3.1 Existing repository-only manifest validator

`scripts/verify-sql-migration-manifest.ts` exports `validateMigrationManifest` and `formatReport`. It validates manifest structure, migration filename inventory, regular-file status, SHA-256 checksums, duplicate-prefix allowlists and provenance labels. It is suitable as a repository-side validation foundation after exact commit pinning is supplied by a future orchestrator.

It does not connect to a database and does not prove that migration bytes were historically executed. The checked manifest currently marks entries `legacy_unverified`; this classification must not be upgraded by the inspector merely because current checksums match.

Its unit tests already cover valid inventories, legacy warnings, checksum mismatch, missing/unmanifested files, duplicate prefixes, path traversal, symlinks, malformed versions and non-mutation of fixture files.

### 3.2 Existing disposable-test ledger inspector

`scripts/inspect-sql-migration-ledger.ts` exports `inspectMigrationLedger`, which accepts an injected pool/client interface. It validates the repository manifest, starts `BEGIN READ ONLY`, checks for `public.app_sql_migrations`, selects `migration_name, applied_at` in deterministic name order, compares repository/manifest/ledger filenames, and commits or rolls back while releasing the client.

This function is a candidate source of narrowly scoped reconciliation logic and test patterns only. It is not a production-safe component as-is:
- It does not independently attest the target.
- It does not inspect authenticated role, inherited memberships, elevated attributes, object ownership or effective privileges.
- It does not query and verify transaction read-only state before, during and after collection; it sends `BEGIN READ ONLY` but assumes that request is sufficient.
- It does not apply explicit statement, lock, idle-transaction or transaction-local timeouts.
- It does not implement the required five-state model; its report type has only PASS/WARN/FAIL/ERROR and no INDETERMINATE.
- It does not collect or validate TLS peer identity, source role, replica freshness, snapshot metadata, concurrent-change evidence or evidence-store attestations.
- It does not package the raw ledger rows as protected evidence, nor bind a report to authorization, target attestation, query-set version and artifact hashes.
- Its SQL is static in this file, but there is no separately versioned and hashed query registry or documented dependency/privilege approval for each template.
- It does not perform schema-catalog reconciliation; it only reconciles migration filenames and counts.

The missing-ledger path currently returns FAIL after a read-only rollback. The future implementation must align any such classification with the authoritative design status precedence: a missing required evidence source may be a collection/indeterminacy condition rather than a supported migration discrepancy. Do not copy the current four-state logic into a production status evaluator without a separately reviewed mapping.

### 3.3 Existing tests and disposable PostgreSQL bootstrap

`scripts/inspect-sql-migration-ledger.test.ts` contains five focused fake-pool unit tests: matching rows, missing repository ledger rows, unknown ledger rows, missing ledger table, and invalid migration names. It checks that the function issues `BEGIN READ ONLY`, commits/rolls back and does not issue obvious mutation statements.

`scripts/test-sql-migration-bootstrap.ts` is a disposable integration/bootstrap harness, not a pure inspection test. It uses an administrative PostgreSQL pool and deliberately creates databases and roles, grants memberships, invokes the migration runner, seeds test records, injects and deletes a discrepancy fixture, and performs runtime privilege/write-denial checks. It must remain restricted to disposable CI infrastructure and must never be repurposed as a production inspector or run against a production endpoint.

The actual workflow is `.github/workflows/postgres-bootstrap-verification.yml`, with PostgreSQL 16 and 17 service containers and the `db:test:migrations` command. `.github/workflows/ci.yml` also provisions a disposable PostgreSQL service and runs release verification. These are useful test infrastructure, not production safety evidence.

### 3.4 Database module import boundary

`src/db/index.ts` creates a module-level pool and exports a Drizzle database instance. Importing it has connection-pool construction side effects and uses application runtime database configuration. A future production inspector must not import this module. The current test inspector's direct `pg.Pool` construction and injected pool interface are safer patterns to study, but are not sufficient production controls.

### 3.5 Package scripts and operational boundary

Relevant package scripts include:
- `test:migration-manifest` and `verify:migration-manifest`: repository-only manifest checks.
- `test:migration-ledger`: unit tests for the disposable inspector.
- `verify:migration-ledger`: invokes the inspector CLI, which is restricted to `NODE_ENV=test` and a database name matching the disposable-name pattern.
- `db:test:migrations`: invokes the mutating disposable bootstrap harness.
- `db:migrate`: invokes `scripts/apply-sql-migrations.ts`, a migration runner and never an inspection tool.

The CLI's environment and database-name checks are a necessary guard, but the name prefix alone does not attest that the endpoint is local or disposable. Preserve the existing guard; any hardening of the disposable CLI must be a separately scoped change. Do not use `verify:migration-ledger`, `db:test:migrations`, `db:migrate`, or `src/db/index.ts` as a production inspection route.

## 4. Control-by-control gap assessment

Disposition meanings:
- **Reusable foundation:** existing code/tests may be reused only within the stated limits.
- **Partial only:** a narrow element exists, but mandatory production controls are absent.
- **Missing:** no implementation was identified in the inspected repository files.
- **Separate review required:** human approval/evidence cannot be replaced by code or CI.

| ID | Existing repository evidence | Disposition | Required gap before production implementation can be proposed |
|---|---|---|---|
| T-01 | Test-only CLI and separate injected inspection function exist; migration runner and application DB module are separate files. | Partial only | No production entry point or proven import-graph isolation. Preserve test guard; establish a new isolated architecture and prove no path to migration/bootstrap/runtime side effects. |
| T-02 | No authorization record parser, target allowlist or target attestation code found. | Missing | Define owner/DBA authorization schema, exact endpoint/database/schema/commit/window scope, independent target inventory and fail-closed validation. |
| T-03 | Design/checklist documents specify backup/PITR/restore-test gate; no executable preflight evaluator found. | Separate review required / missing implementation | Define evidence schema, freshness thresholds and dual owner/DBA exception validation; require gate before connection or credential provisioning. |
| T-04 | Bootstrap harness tests selected runtime-role table/function privileges, but does not verify the inspector session's full effective privileges. | Partial only | Build a DBA-approved query-to-privilege matrix and effective-role evaluator covering inherited memberships, role attributes, ownership and object privileges, with pre/post checks. |
| T-05 | Existing pools use `rejectUnauthorized: true` for TLS in selected paths; no attested expected hostname/SNI and peer-identity evidence flow found. | Partial only | Define explicit verify-full peer identity against DBA-attested hostname/trust roots and prove invalid-chain and wrong-hostname rejection in controlled tests. |
| T-06 | Inspector uses a few fixed SQL strings. No separate query registry, template hashes or dependency review records found. | Partial only | Create versioned allowlisted query templates; review functions, views, operators and dependencies; bind query hashes and privilege requirements into evidence. |
| T-07 | Inspector sends `BEGIN READ ONLY` and commits/rolls back; unit tests check the command string. | Partial only | Verify transaction read-only state before, during and after collection; apply local timeouts; test write attempts, state failures and cleanup. |
| T-08 | Existing pools have connection limits and connection timeout; bootstrap has bounded pools. | Partial only | Add inspector-specific single-connection policy and statement/lock/idle/transaction/result bounds, deterministic cleanup tests and no-retry behavior. |
| T-09 | No production source-role detector, replica freshness/lag policy or primary-specific authorization found. | Missing | Add DBA-attested primary/standby identity, freshness thresholds and separate primary approval; no automatic target switching. |
| T-10 | Manifest validator checks files/hashes and records a baseline commit; CLI does not create a complete immutable repository evidence package. | Partial only | Pin exact inspected commit and bind complete manifest/inventory output, validator version and hashes to authorization/report. |
| T-11 | Ledger query is ordered; bootstrap checks exact row inventories and selected schema properties. | Partial only | Define snapshot/isolation model, stable pagination, expected/actual counts, page completeness, timestamps/timezone and consistency tests. |
| T-12 | No end-to-end pre/post target, grant, role, endpoint, failover, migration or deployment change detector found. | Missing | Define DBA operational lock/window and implement pre/post attestation checks; abort and preserve partial evidence on any change. |
| T-13 | Current inspector selects only migration names and timestamps; it does not collect application rows. | Reusable narrow-scope pattern | Define a reviewed schema-catalog allowlist and explicit object scope for any future schema evidence; prevent expansion to application data or unrelated schemas. |
| T-14 | No approved encrypted raw-evidence store, sanitized-summary pipeline, retention or deletion integration found. | Missing | Owner-approved storage, encryption/key management, least-privilege access, audit, retention/deletion and separation of raw versus summary artifacts. |
| T-15 | Manifest validation computes file hashes; no end-to-end evidence manifest/audit chain exists. | Partial only | Hash every artifact and top-level manifest; bind target, authorization, commit, query/tool versions and timestamps; independently verify audit integrity and secret exclusion. |
| T-16 | Current ledger and manifest reports implement four states, not the design's five-state production contract. | Partial only / incompatible as-is | Implement a separately reviewed five-state evaluator with safety/completeness precedence; do not reuse current status mapping unchanged. |
| T-17 | Current reports explicitly disclaim historical SQL bytes, schema equivalence and production readiness; manifest warns on legacy provenance. | Reusable foundation | Preserve limitations in every future report and prevent PASS from being interpreted as historical execution, schema correctness or release readiness. |
| T-18 | Existing inspector rolls back on missing ledger and errors and releases client; test harness includes some negative cases. | Partial only | Centralize all design stop conditions, fail closed for identity/privilege/TLS/snapshot/concurrency/evidence failures, and prohibit retry/fallback/repair. |
| T-19 | Current inspector has JSON and Markdown output, but no versioned production evidence schema or sign-off structure. | Partial only | Define versioned report schema with target/authorization/query/evidence references, counts, omissions, limitations and unset reviewer sign-offs. |
| T-20 | Existing unit/integration tests and CI on disposable PostgreSQL 16/17 provide a reusable test foundation. | Reusable foundation, limited | Add all missing negative tests and independently review exact code/query/privilege matrix. CI success alone is not production acceptance. |
| T-21 | Design and documentation clearly separate acceptance from production authorization; no production authorization gate implementation found. | Documentation only | Preserve separate owner authorization for every exact production target/window and explicit prohibition on mutation, migration, repair, merge and deployment. |

## 5. Critical architectural conflicts and safeguards

### C-01 — Do not extend the current inspector CLI into production mode

The current CLI is deliberately guarded by `NODE_ENV=test` and a disposable database-name pattern. A production mode flag, environment override or weakened database-name check would collapse the safety boundary. The future production inspector must be a separate entry point and must not change the current test-only contract.

### C-02 — Do not import the application database module

`src/db/index.ts` creates a module-level pool on import. A future inspector should use a purpose-built connection adapter with explicit, reviewed options and no application startup side effects. This is an architectural constraint, not permission to create that adapter in this stage.

### C-03 — The bootstrap integration harness is intentionally mutating

The bootstrap harness creates and drops disposable databases/roles and executes migrations. It can support isolated integration-test infrastructure only. It must not be imported, wrapped or repurposed as an inspection runner, and it must never receive production credentials.

### C-04 — Existing PASS/WARN/FAIL/ERROR logic is not the production status contract

The production design requires PASS/WARN/FAIL/ERROR/INDETERMINATE and explicit precedence for incomplete or unverifiable evidence. The current test inspector's status union and classification are narrower. A production implementation must have a separately tested evaluator rather than extending the current logic without a formal mapping review.

### C-05 — Current transaction command is not complete read-only proof

Issuing `BEGIN READ ONLY` is a useful control, but the design additionally requires independent verification of transaction mode, least-privilege role state and query safety. The current unit tests verify the SQL command was sent; they do not prove the server reported read-only state or that the connection role lacks dangerous privileges.

### C-06 — CI and manifest hashes do not prove production history

PostgreSQL 16/17 CI validates disposable bootstrap behavior. Manifest checksums validate the current repository snapshot. Neither proves which SQL bytes were historically executed in production, the live migration ledger, or live schema equivalence.

## 6. Recommended future implementation sequence

This sequence is a planning recommendation only. Each stage requires separate explicit owner approval.

1. **Architecture contract and isolation review:** settle a production-only entry-point boundary, dependency graph, configuration schema, and no-import/no-call rules for migration, bootstrap and application startup paths.
2. **Authorization and preflight contract:** define exact target attestation, owner/DBA authorization, recovery-readiness evidence, exception record, window and operator roles before any connection code.
3. **Connection identity and privilege design:** define TLS verify-full peer identity, source-role detection, effective privilege matrix and pre/post checks with DBA review.
4. **Static query-set design:** specify exact ledger/catalog queries, dependency review, query IDs/hashes, privileges, ordering, bounds and completeness model.
5. **Evidence and status contract:** define protected raw evidence, sanitized summary, integrity manifest, audit/retention and five-state status evaluator.
6. **Implementation proposal:** only after the above design decisions are accepted, submit a separately authorized implementation stage with control-to-code ownership and test cases.
7. **Disposable-only verification:** implement all positive/negative tests against controlled PostgreSQL 16/17 containers, never production; obtain independent security, code and DBA review.
8. **Separate production inspection proposal:** only after implementation acceptance, seek new written owner authorization and DBA attestation for one exact target/window. No automatic progression.

## 7. Unresolved decisions requiring owner/DBA/security review

- Exact immutable format and issuer for target attestations and owner authorization.
- How the approved secret manager delivers short-lived credentials without passing secrets through CLI arguments, chat or logs.
- PostgreSQL-version-specific queries for effective inherited privileges and role attributes.
- Exact trust-root distribution, expected hostname/SNI handling and certificate revocation policy.
- Which replica freshness indicators and thresholds are authoritative; primary inspection exception procedure.
- Required transaction isolation/snapshot semantics and catalog-query completeness strategy.
- Approved evidence store, encryption/key custody, reviewer access, retention and deletion.
- Exact status precedence where a required catalog/ledger object is absent or unavailable.
- How active migrations/deployments, endpoint failover and grant changes are detected or operationally excluded during the window.

No values are inferred or filled in by this assessment.

## 8. Current disposition and authorization boundary

**Assessment complete as repository planning evidence only.** The reusable foundations and missing controls are identified; no production implementation is ready to begin solely on the strength of this assessment. The recommended first next step is a documentation-only architecture/isolation contract that names future logical boundaries and explicitly prohibits importing or invoking the test migration runner, bootstrap harness and application database module.

No code changes, test execution, CI execution, production connection, credential provisioning, database query, migration, repair, merge or deployment occurred.
