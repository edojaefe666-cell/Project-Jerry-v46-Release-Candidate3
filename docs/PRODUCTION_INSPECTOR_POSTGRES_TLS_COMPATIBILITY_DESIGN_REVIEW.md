# Production Read-Only Inspector — PostgreSQL and TLS Compatibility Design Review

Stage: 2AZ.3.29S  
Reviewed design: Stage 2AZ.3.29R  
Disposition: **CONDITIONAL ACCEPT — DESIGN QUALITY ONLY; PRE-IMPLEMENTATION GATES REMAIN OPEN**  
Repository: `edojaefe666-cell/Project-Jerry-v46-Release-Candidate3`  
Branch: `work/wp-01-owner-isolation-stage-2ae`

## 1. Review scope and method

This review evaluates the 29R PostgreSQL/TLS compatibility design against the current branch versions of:

- `docs/PRODUCTION_INSPECTOR_POSTGRES_TLS_COMPATIBILITY_DESIGN.md`
- `docs/PRODUCTION_INSPECTOR_DETAILED_TECHNICAL_SECURITY_CONTRACT.md`
- `docs/PRODUCTION_INSPECTOR_IMPLEMENTATION_TRACEABILITY.md`
- `docs/PRODUCTION_INSPECTOR_SECURITY_FINDINGS_CLOSURE.md`
- `docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md`
- `docs/PRODUCTION_INSPECTOR_ARCHITECTURE_ISOLATION_CONTRACT.md`
- `docs/PRODUCTION_MIGRATION_EVIDENCE_READINESS.md`

The review checks internal consistency, whether assumptions are labelled, whether documented PostgreSQL behavior is represented conservatively, and whether unresolved implementation choices remain gated.

This is a documentation-level, AI-assisted cross-document review. It is **not** an independent human security assessment, DBA approval, PKI certification, implementation test, or production-readiness attestation.

No source code, tests, CI, credentials, database, production endpoint, migration, merge or deployment was accessed or changed.

## 2. Executive assessment

The 29R design is directionally consistent with the established contract:

- PostgreSQL 16 and 17 are correctly labelled candidate baselines rather than proven production-inspector support.
- PostgreSQL 18 is not silently included.
- The initial source-role policy remains primary-only.
- The initial consistency profile remains one bounded `SERIALIZABLE READ ONLY DEFERRABLE` transaction, with no standby downgrade or target fallback.
- TLS identity requires verify-full-equivalent chain and hostname validation.
- CRL inputs, exact runtime behavior and freshness are not conflated with a complete PKI revocation service.
- The design does not assume libpq OCSP support.
- Candidate catalog query families are not misrepresented as an approved SQL allowlist.
- Privilege checks, query dependencies, catalog visibility and per-version validation remain explicit acceptance requirements.
- The test plan remains disposable-only and prohibits weakening the existing test-only inspector boundary.
- No production access or implementation authorization is implied.

No cross-document contradiction was identified that requires rejection of the 29R design as a planning artifact. The findings below are conditions that must be closed with concrete evidence before implementation acceptance.

## 3. Findings

### 29S-F01 — CRL presence and freshness require an independent pre-connection proof

**Severity:** High  
**Disposition:** OPEN — implementation acceptance gate

PostgreSQL libpq documentation describes `sslcrl` and `sslcrldir` as CRL inputs and explains that listed certificates are rejected. The documentation also describes default CRL locations and directory rehashing. These options alone do not define an application-level maximum CRL age, prove that the expected CRL file was present and loaded, or establish a complete CRL distribution/freshness policy.

The 29R design recognizes that a separate freshness and exact-build validation layer is required. Before implementation acceptance, make the sequencing proof explicit and executable:

1. Validate the configured CRL path, file/directory presence, permissions, content parse, issuer applicability, signature, `thisUpdate`/`nextUpdate`, approved maximum age and trusted-clock uncertainty **before opening the database connection or sending database credentials**.
2. Bind the validated CRL and trust-bundle digests/versions to the target attestation and execution evidence.
3. Prove through disposable negative tests that missing, unreadable, stale, expired, malformed, wrong-issuer and revoked-certificate cases all fail before database authentication.
4. Prove the exact client runtime actually enforces the supplied CRL; a successful TLS connection or an observed encrypted channel is not sufficient.
5. Define how a CRL update or emergency revocation invalidates an already established session and the current execution authorization.

A missing CRL must not be interpreted as “no revocation found.” No fallback to a default home-directory CRL, stale cached CRL or different path may occur unless that exact path is part of the approved immutable profile.

**Acceptance evidence:** exact runtime configuration, preflight validation record, trust/CRL digests, and negative-test logs from disposable TLS/PostgreSQL fixtures.

### 29S-F02 — Concrete Node driver and TLS implementation path remain unselected

**Severity:** High  
**Disposition:** OPEN — implementation acceptance gate

The 29R document correctly refuses to assume that Node `pg`, native libpq, bundled libpq and their TLS implementations share identical option semantics. However, a future implementation cannot claim libpq `sslcrl`/`sslcrldir` behavior unless the selected runtime actually uses that libpq path and the exact options are proven to reach it.

Before implementation acceptance, record:

- Exact Node.js runtime version and build.
- Exact PostgreSQL driver/package version and lockfile integrity.
- Whether TLS is handled by Node's TLS stack, native libpq, or another identified component.
- Exact OpenSSL/TLS library version and build configuration.
- Exact certificate, CA, hostname-verification and CRL options supported by that path.
- Evidence that unknown or unsupported security options fail startup rather than being ignored.
- A controlled test proving that the actual runtime rejects wrong-host, untrusted and revoked-server certificates.

Do not describe a connection string as `verify-full` equivalent until hostname verification and chain validation have been demonstrated for the selected runtime.

**Acceptance evidence:** pinned dependency/build inventory, reviewed connection adapter configuration, and disposable positive/negative TLS tests using the exact production-candidate runtime build.

### 29S-F03 — Catalog visibility and privilege completeness must be demonstrated per query and role

**Severity:** Medium  
**Disposition:** OPEN — implementation acceptance gate

The 29R design correctly treats catalog sources and privilege functions as candidate families rather than an approved query set. The design also notes that catalog visibility can differ by role and PostgreSQL version.

Before implementation acceptance, require a query-by-query matrix that includes:

- Exact SQL text and immutable digest.
- Every relation, view, function and catalog dependency.
- PostgreSQL major/minor compatibility and expected result schema.
- Required direct and inherited privileges, PUBLIC grants, ownership assumptions and role-visibility constraints.
- Positive and negative behavior under the exact dedicated non-owner role.
- Completeness semantics when metadata is hidden or filtered by catalog visibility.
- Explicit handling of partitioning, inheritance, dropped columns, generated/identity columns, indexes, constraints, sequences and unrecognized object kinds.
- Proof that no query invokes user-defined/extension/SECURITY DEFINER routines, dynamic SQL, mutating sequence operations or unreviewed view dependencies.

A query returning no rows must not be treated as proof that an object or privilege does not exist unless the role's visibility is independently established. Any visibility limitation that affects the required comparison produces INDETERMINATE.

**Acceptance evidence:** DBA-signed per-query privilege matrix, versioned SQL registry, exact-role disposable test results and independent query-dependency review.

## 4. Cross-document consistency results

| Area | Review result | Notes |
|---|---|---|
| PostgreSQL version support | Aligned | PG16/17 candidate only; no production support claim |
| PostgreSQL 18 | Aligned | Explicitly out of initial scope pending matrix expansion and validation |
| Primary-only source role | Aligned | Standby rejected; no isolation downgrade |
| Transaction isolation | Aligned | One bounded SERIALIZABLE READ ONLY DEFERRABLE snapshot |
| TLS hostname and chain | Aligned | verify-full-equivalent behavior required |
| Revocation policy | Aligned with open proof gates | CRL lifecycle and exact runtime enforcement remain unproven |
| OCSP | Aligned | No unsupported libpq OCSP assumption |
| Static SQL | Aligned | Candidate families only; exact allowlist remains unapproved |
| Least privilege | Aligned with open proof gates | Exact query/role matrix and visibility evidence remain outstanding |
| Negative tests | Aligned | Disposable fixtures only; not executed in this stage |
| Existing test-only guard | Preserved | No weakening or repurposing authorized |
| Production authorization | Aligned | Separate owner/DBA approval required |

## 5. Required closure sequence

Before implementation is considered:

1. Owner/DBA select the exact PostgreSQL server major/minor support policy and approve any later version-matrix expansion.
2. Security/PKI and DBA select the actual client/runtime path and approve trust-root, CRL source, freshness threshold, trusted-time and rotation policy.
3. The implementation design specifies a pre-connection CRL preflight and exact runtime enforcement proof.
4. The exact static SQL query set and query-to-privilege matrix are prepared and reviewed.
5. Disposable PostgreSQL 16/17 compatibility tests run with the exact candidate runtime and dedicated least-privilege role.
6. Negative tests prove fail-closed behavior for TLS, revocation, role, snapshot, query, catalog visibility, pagination and evidence failures.
7. Independent human security review and DBA sign-off are recorded.
8. Owner separately decides whether to authorize an implementation proposal.

These steps are not authorized or completed by this review.

## 6. Explicit non-authorizations

This review does not authorize:

- Source-code or test changes.
- Package or workflow changes.
- Selection or provisioning of production credentials, CA, PKI or database endpoints.
- Any production database connection or query.
- Production role/grant changes.
- Migrations, repairs, backups, restores, PITR or failover.
- Merge, release or deployment.
- Removal or weakening of the test-only inspector guard.

## 7. Final disposition

**CONDITIONAL ACCEPT — DESIGN QUALITY ONLY.**

The 29R document is suitable as a planning-level compatibility design and is consistent with the existing technical security contract. Findings 29S-F01 through 29S-F03 remain open pre-implementation acceptance gates. They do not authorize implementation and do not imply that any production TLS, CRL, catalog or privilege behavior has been validated.

Review method limitation: AI-assisted documentation cross-check only; independent human security review remains required.

No implementation, tests, CI, production connection, credential handling, database query, migration, repair, merge or deployment was performed.
