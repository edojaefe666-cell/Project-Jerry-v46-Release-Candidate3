# Production Read-Only Inspector — PostgreSQL and TLS Compatibility Design

Stage: 2AZ.3.29R  
Status: **DESIGN PROPOSAL — NOT IMPLEMENTATION APPROVAL**  
Repository: `edojaefe666-cell/Project-Jerry-v46-Release-Candidate3`  
Branch: `work/wp-01-owner-isolation-stage-2ae`

## 1. Purpose and boundary

Define a concrete compatibility and validation profile for a future, separately authorized production read-only inspector. This document narrows the candidate PostgreSQL server-version matrix, TLS client requirements, CRL lifecycle controls, catalog-query review, privilege matrix, and disposable negative-test plan.

This document does not select a production database provider, PKI/CA, certificate issuer, secret broker, Node PostgreSQL driver version, OpenSSL build, production endpoint, DBA identity, or production target. Those are deployment-specific decisions requiring owner and DBA approval.

No production connection, credentials, query, source-code change, test execution, CI run, migration, repair, privilege change, merge or deployment is authorized.

The existing `scripts/inspect-sql-migration-ledger.ts` remains restricted to `NODE_ENV=test` and disposable database names. It is not to be repurposed or weakened.

## 2. PostgreSQL server compatibility matrix

### 2.1 Candidate server versions

| Server major | Existing repository disposable CI evidence | Design disposition |
|---|---|---|
| PostgreSQL 16 | Existing workflow matrix includes 16 | **Candidate baseline; compatibility must be revalidated against the future inspector query set** |
| PostgreSQL 17 | Existing workflow matrix includes 17 | **Candidate baseline; compatibility must be revalidated against the future inspector query set** |
| PostgreSQL 18 | Not in the inspected repository workflow matrix | **Not yet in scope; add only after explicit matrix expansion and complete validation** |
| PostgreSQL 15 and earlier | Not in the current 16/17 workflow matrix | **Out of initial scope** |

The current CI matrix is evidence only that the existing disposable migration/bootstrap scenario is exercised against PostgreSQL 16 and 17. It does not prove that a future production inspector, TLS client, catalog query set, privilege model or evidence collector is compatible with either major.

Before implementation acceptance, pin exact server minor versions or a documented supported minor-update policy, and run the complete inspector compatibility suite against every declared major/minor image. Record image digest, server `version()`, `server_version_num`, query-set digest, client driver/package lock, libpq/OpenSSL versions where applicable, and test-run identity.

### 2.2 Initial source-role and transaction profile

- Primary only; reject recovery/hot-standby state before credentials or evidence queries.
- One bounded `SERIALIZABLE READ ONLY DEFERRABLE` transaction for the complete approved ledger/catalog collection.
- No fallback to REPEATABLE READ, READ COMMITTED, multiple snapshots, a replica, a different endpoint or a different database.
- Verify isolation, read-only and deferrable transaction characteristics from the server before any evidence query.
- If the safe snapshot cannot be acquired within the approved time bound, stop without fallback.
- Recheck endpoint, database/cluster identity, source role and recovery state at required checkpoints. A role transition, failover, switchover or ambiguity invalidates the run.
- Validate each approved catalog query on every supported PostgreSQL major; a successful transaction start alone does not prove that every catalog query has identical semantics across versions.

PostgreSQL documents the semantics and possible initial wait of a SERIALIZABLE READ ONLY DEFERRABLE transaction. Hot standby does not support SERIALIZABLE; it remains excluded. References: PostgreSQL 16/17 transaction isolation and hot standby documentation (see §10).

## 3. TLS client profile

### 3.1 Mandatory connection identity

For TCP connections, the future adapter must require the semantic equivalent of:

- TLS encryption with no plaintext fallback.
- `sslmode=verify-full` semantics: trusted chain validation and hostname verification against the exact DBA-attested DNS name.
- Explicit, pinned trust-root bundle identifier and version.
- Expected hostname/SNI and certificate identity constraints bound to the target attestation.
- No use of `sslmode=prefer`, `allow`, `require` or `verify-ca` as a substitute for `verify-full`.
- No silent switch to another host, endpoint, proxy, IP or trust bundle.
- If GSS encryption could take precedence and policy requires TLS specifically, disable GSS encryption for that connection and verify the negotiated transport is TLS.
- Unix-domain socket connections are outside this remote TLS profile; do not treat `sslmode` as proof of TLS on a Unix socket.

The actual Node `pg` driver, native/bundled libpq usage, OpenSSL implementation and connection configuration must be identified before implementation. Do not assume that a connection-string option is honored identically across driver versions or native versus pure-JavaScript paths. Record and test the exact runtime stack.

### 3.2 PostgreSQL libpq capabilities and limitations

Official PostgreSQL 16 and 17 libpq documentation establishes:

- `sslmode=verify-full` validates the certificate chain and requested hostname.
- `sslrootcert` supplies trusted CA certificates.
- `sslcrl` and `sslcrldir` specify CRL file/directory inputs; `PGSSLCRL` and `PGSSLCRLDIR` are corresponding environment settings.
- A CRL directory must be prepared using OpenSSL `rehash` / `c_rehash`.
- The default `sslmode` is `prefer`, which is not acceptable for this inspector's security profile.

These documented inputs do **not** by themselves establish a complete CRL distribution, freshness-monitoring, revocation-responder availability or policy-enforcement system. The selected implementation must separately verify that the CRL is authentic, issuer/chain appropriate, current within the owner-approved maximum age, not expired, not missing required intermediate-CA revocation coverage, and successfully loaded by the exact client build. It must fail closed if any required check cannot be proven.

Do not assume libpq performs OCSP fetching or checking. An OCSP-based design may be proposed only if the chosen client stack explicitly supports it and its responder authentication, response signature, certificate/status binding, nonce/replay policy where applicable, and freshness are independently validated. No such support is selected here.

### 3.3 CRL lifecycle contract

Before any future implementation is accepted, the owner/PKI authority and DBA must approve:

1. Trust-root bundle provenance, version, validity and rotation procedure.
2. CRL issuer and distribution point(s), signature verification, chain applicability and required intermediate-CA coverage.
3. Maximum CRL age and permitted clock skew, expressed as explicit values in the deployment policy (not invented by this design).
4. How CRLs are obtained, staged, atomically replaced, permissions-protected and integrity-checked without network access or secret leakage from the connection process.
5. How the runtime proves the exact CRL file/directory was loaded and enforced by the actual libpq/OpenSSL/driver build.
6. How expired, stale, missing, malformed, wrong-issuer, unsigned, revoked and inaccessible CRLs are rejected.
7. How rotation and emergency revocation invalidate existing target attestations and require a fresh authorization/connection.
8. How time is obtained from the approved trusted-time source and how time uncertainty is treated.

**Fail-closed rule:** missing, stale, expired, malformed, unverifiable, wrong-issuer, unavailable or revoked certificate status aborts before credentials are sent or metadata is queried. No soft-fail, stale-cache continuation, insecure retry or alternate endpoint is permitted. If a required status property is uncertain, report INDETERMINATE.

### 3.4 TLS test fixtures

Use only locally generated, disposable test CA/server certificates and a local TLS-enabled PostgreSQL service. Test positive and negative cases for chain, hostname, SAN, validity interval, wrong trust root, revoked leaf, revoked intermediate where supported by the test chain, missing CRL, stale/expired CRL, malformed CRL, wrong CRL issuer, CRL directory indexing/rehash, unreadable CRL, trust-root rotation, server certificate rotation, DNS/endpoint mismatch, TLS disabled, GSS preference, and runtime build/config mismatch.

A test that simply observes an encrypted connection is insufficient. Tests must prove peer identity validation and CRL enforcement, and must capture the exact driver/libpq/OpenSSL runtime identity.

## 4. Query-set compatibility and review policy

### 4.1 No production query set is approved yet

The only inspected implementation is the existing test-only ledger inspector. It uses:
- `to_regclass('public.app_sql_migrations')` to check the ledger table.
- A bounded-scope design candidate `SELECT migration_name, applied_at FROM public.app_sql_migrations ORDER BY migration_name`.
- Repository-side manifest validation and filename reconciliation.

This source is not a production query set. It currently uses `BEGIN READ ONLY`, has a four-state report, and is guarded by test-only environment/database-name checks. Do not copy it into a production entry point or remove its guard.

The future query set must be a separate, versioned artifact. Each query must have a stable identifier, SQL source hash, exact PostgreSQL major compatibility, output schema, result bound, timeout, object scope, expected row-count/completeness rule, and DBA-approved privilege requirements.

### 4.2 Candidate query families for review

| Query family | Candidate sources | Required review |
|---|---|---|
| Server identity/source role | `version()`, `current_database()`, `current_user`, `session_user`, `pg_is_in_recovery()`, supported transaction/session settings | Function volatility/side effects, role-state transition, exact supported-version behavior |
| Migration ledger | Exact attested ledger relation and required columns only | Existence, schema qualification, relation identity, row-count bound, deterministic keyset ordering, duplicate/invalid row handling |
| Relations and ownership | `pg_catalog.pg_class`, `pg_namespace`, documented information-schema views where adequate | Include/exclude rules, partitioning, temporary/system schemas, ownership and object identity |
| Columns and types | `pg_catalog.pg_attribute`, `pg_type`, `pg_namespace`, information-schema columns | Dropped/system columns, generated/identity columns, collation/type compatibility |
| Constraints and indexes | `pg_constraint`, `pg_index`, `pg_class`, `pg_namespace` | Valid/ready/unique/primary/foreign-key semantics and partition relationships |
| Sequences | `pg_class` relation kind, `pg_sequence`, ownership dependencies | Never call `nextval`, `setval` or read mutable sequence state as a side effect |
| Role attributes and membership | `pg_roles`, approved `pg_catalog` role/privilege functions | Visibility restrictions, inherited memberships, superuser and bypass flags, version-specific columns |
| Effective object privileges | `has_database_privilege`, `has_schema_privilege`, `has_table_privilege`, `has_sequence_privilege`, `has_function_privilege`, `pg_has_role` where applicable | Exact signatures, object scope, inherited/effective semantics, PUBLIC grants, function EXECUTE exposure |

These are candidate source families, not an approved SQL allowlist. The exact SQL, joins, predicates, functions and privilege checks must be reviewed line-by-line. Do not use arbitrary views, extension functions, SECURITY DEFINER routines, dynamic SQL, user-defined functions, caller-provided identifiers or query fragments. Avoid catalog functions whose volatility/side effects have not been reviewed.

### 4.3 Catalog completeness and version drift

- Pin each query-set version to exact PostgreSQL major(s).
- Compare catalog columns/types and view definitions against official documentation for each major.
- Explicitly account for partitioned tables/indexes, inheritance, generated/dropped columns, constraints, sequences, schemas and ownership dependencies.
- Treat unknown object kinds or unrecognized catalog shape as an evidence gap, not as absent objects.
- Use deterministic ordering and keyset pagination only within the single approved transaction.
- Enforce row/page/time/byte limits. A limit reached before completeness is proven yields INDETERMINATE, not a partial PASS.
- Store query result counts and completion markers; do not infer completeness from a successful SQL response alone.
- Do not collect application row data, secrets, personal data or unrelated schema contents.

## 5. Least-privilege query-to-role matrix

The future dedicated inspector role must be DBA-provisioned and non-owner. The role must not be superuser, replication, BYPASSRLS, CREATEDB, CREATEROLE, or possess schema CREATE, object ownership, write, TRUNCATE, role-management or other unrelated elevated privileges.

| Capability | Initial policy | Verification evidence |
|---|---|---|
| Connect to exact database | Allow only as approved | Database CONNECT check and authenticated session identity |
| Read exact migration ledger | SELECT only on the exact attested relation | `has_table_privilege` plus relation identity and DBA grant manifest |
| Read approved catalog metadata | Only privileges inherently available to the dedicated role and explicitly reviewed query set | Per-query execution under the actual role on disposable versions; documented catalog visibility |
| Schema USAGE | Only required schema(s) | `has_schema_privilege` |
| Schema CREATE | Deny | Effective privilege check |
| Table INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER | Deny unless a documented catalog-specific necessity is separately reviewed; default deny | Per-object `has_table_privilege` checks |
| Sequence USAGE/UPDATE | Deny unless explicitly required and separately reviewed; default deny | `has_sequence_privilege` |
| Routine EXECUTE | Deny user-defined/extension routines; only individually reviewed built-ins may be used | `has_function_privilege` and dependency inventory |
| Role membership / SET ROLE / ADMIN OPTION | No membership or ability to assume a more privileged role | `pg_has_role` and role attributes; independent DBA grant review |
| Ownership / superuser / CREATEROLE / CREATEDB / REPLICATION / BYPASSRLS | Deny | `pg_roles` attributes and ownership inventory |
| TEMPORARY | Deny unless the exact reviewed query profile proves it necessary; expected initial setting is denied | Database privilege check |
| Other database privileges | Deny unless enumerated and justified | Complete privilege-matrix comparison |

The matrix must be generated from the exact query set and reviewed by the DBA and security reviewer. Do not assume catalog visibility is identical across server versions or role configurations. If the dedicated role cannot inspect a required fact without elevated privilege, the query scope must be reduced or the design reconsidered; do not grant broad access to make a report complete.

## 6. Privilege verification details

- Capture current authenticated role and session user; never use `SET ROLE`, `SET SESSION AUTHORIZATION` or a privilege switch to make checks pass.
- Inspect role attributes using documented, non-secret role metadata and verify visibility limitations.
- Use PostgreSQL privilege inquiry functions for effective privileges where their documented semantics match the required question; test direct and inherited membership cases.
- Check database CONNECT/TEMPORARY, schema USAGE/CREATE, table SELECT and all write-related privileges, sequence privileges, routine EXECUTE, ownership, role membership and admin options.
- Verify privileges for every queried relation/function and every dependency reachable from the approved SQL.
- Check PUBLIC grants and inherited memberships.
- Re-run relevant checks after collection and compare against the initial privilege snapshot.
- A change, unexpected grant, unknown membership, incomplete catalog visibility or inability to establish effective privileges produces INDETERMINATE.
- The inspector must not change grants, revoke privileges, create roles, alter ownership or attempt cleanup requiring elevated privileges.

## 7. Disposable compatibility and negative-test matrix

All tests must use isolated local/CI PostgreSQL services and generated test certificates. No production credentials or endpoints may enter test environments.

| Area | Positive tests | Negative/adversarial tests | Required outcome |
|---|---|---|---|
| PostgreSQL versions | Full suite on each declared PG16/17 major and pinned minor | Unsupported PG18/other major, version mismatch | Reject unsupported version before evidence collection |
| Source role | Verified primary, stable recovery state | Hot standby, recovery transition, failover, ambiguous role | Reject/INDETERMINATE; no retry to another endpoint |
| Transaction | SERIALIZABLE READ ONLY DEFERRABLE established; bounded safe snapshot acquired | Deferrable wait timeout, attempt to change to weaker level, read-only setting mismatch | Abort; no query before controls pass; no fallback |
| TLS identity | Trusted chain, exact hostname, current valid CRL | Wrong hostname, wrong CA, expired/not-yet-valid cert, revoked leaf/intermediate | TLS abort before credentials/query |
| CRL | Valid issuer-signed current CRL loaded and enforced | Missing/stale/expired/malformed/wrong-issuer/unreadable CRL; revoked cert | Fail closed; no soft-fail/cache bypass |
| Runtime stack | Exact driver/libpq/OpenSSL build pinned and recorded | Build mismatch, option ignored, CRL not loaded, TLS not negotiated | Reject; configuration proof required |
| Catalog compatibility | Every query returns expected shape on all supported versions | Missing/renamed column, unexpected object kind, changed view semantics | INDETERMINATE; query-set version review required |
| Ledger | Existing, missing, empty and bounded ledger cases | Wrong relation identity, invalid names, duplicates, unbounded result, permission denied | Correct bounded status; no schema creation or mutation |
| Privileges | Exact least-privilege role passes all approved checks | Superuser, inherited elevated role, CREATE, write, TRUNCATE, ownership, PUBLIC grant, SET ROLE ability | Reject before metadata collection |
| Query safety | Fixed query registry and verified hashes | Caller SQL, dynamic identifier, unsafe function/view, hash mismatch | Reject before execution |
| Pagination/evidence | Complete deterministic pages and counts | Truncation, duplicate/missing page, interruption, hash mismatch | INDETERMINATE; no completed report |
| Concurrency | Stable endpoint/privileges/change window | Grant, role, DDL, deployment, failover during collection | Stop; INDETERMINATE; preserve partial evidence safely |
| Audit/finalization | Durable evidence and independent audit receipt | Crash before artifact commit, missing receipt, duplicate execution/replay | No FINAL/PASS promotion |

Test assertions must prove no writes to the target ledger/catalog, no schema/role creation, no mutation of grants, no automatic retries, no endpoint switch, and no production-like secret leakage. Use disposable test fixtures to demonstrate read-only enforcement; do not reuse the mutating bootstrap harness against any non-disposable target.

## 8. Required evidence before implementation acceptance

1. Approved version matrix and exact PostgreSQL images/minor update policy.
2. Exact Node driver/package lock, native/bundled libpq details and OpenSSL build identity.
3. TLS/CRL architecture, issuer and distribution policy, freshness threshold, trusted-time policy, rotation and emergency revocation procedures.
4. Executable proof that the selected runtime enforces `verify-full` semantics and rejects revoked certificates with fail-closed CRL handling.
5. Exact static SQL query set with source hashes, per-version result schemas, side-effect/dependency review and completeness bounds.
6. DBA-approved query-to-privilege matrix and test evidence using the actual dedicated role.
7. Per-version disposable negative-test results, including source-role transition, transaction timeout, CRL failure, catalog drift and privilege escalation cases.
8. Independent security review and DBA approval of the exact query set, privilege matrix, runtime stack and operational limits.
9. Evidence storage, audit, recovery, watchdog and cleanup controls separately validated.
10. Owner acceptance of the design and a separate implementation proposal.

No item above is asserted as complete by this document.

## 9. Known limitations and open decisions

- Exact PostgreSQL minor versions and upgrade policy are not selected.
- PostgreSQL 18 is not covered by the current repository CI matrix and remains out of scope until tested.
- Exact Node `pg` version, native versus bundled libpq behavior and OpenSSL build are not selected.
- No CRL distribution provider, CA, trust-root bundle, maximum CRL age, clock-skew allowance or rotation service is selected.
- No production database provider/endpoint, proxy topology, DNS policy or target attestation exists in this design.
- No final production query set or privilege matrix has been approved.
- System-catalog visibility and all candidate query families require version-by-version validation.
- No production credentials, database connection, live catalog query, or production evidence collection has occurred.

## 10. Official references

- PostgreSQL 16 libpq SSL support: https://www.postgresql.org/docs/16/libpq-ssl.html
- PostgreSQL 16 connection parameters (including `sslmode`, `sslrootcert`, `sslcrl`, `sslcrldir`): https://www.postgresql.org/docs/16/libpq-connect.html
- PostgreSQL 17 libpq SSL support: https://www.postgresql.org/docs/17/libpq-ssl.html
- PostgreSQL 17 connection parameters: https://www.postgresql.org/docs/17/libpq-connect.html
- PostgreSQL 16 transaction isolation: https://www.postgresql.org/docs/16/transaction-iso.html
- PostgreSQL 17 transaction isolation: https://www.postgresql.org/docs/17/transaction-iso.html
- PostgreSQL 16 hot standby: https://www.postgresql.org/docs/16/hot-standby.html
- PostgreSQL 17 hot standby: https://www.postgresql.org/docs/17/hot-standby.html
- PostgreSQL 16 system information and privilege inquiry functions: https://www.postgresql.org/docs/16/functions-info.html
- PostgreSQL 17 system information and privilege inquiry functions: https://www.postgresql.org/docs/17/functions-info.html
- PostgreSQL 16 transaction command semantics: https://www.postgresql.org/docs/16/sql-set-transaction.html

## 11. Final boundary

This is a compatibility design proposal, not a validated implementation. The existing disposable CI evidence is not production evidence. No source code, tests or CI were changed or run. No credentials were requested, no database was contacted, no production data was accessed, and no migration, repair, backup, restore, PITR, merge or deployment occurred.

**Disposition: DESIGN DRAFT READY FOR OWNER/DBA REVIEW. Implementation remains unapproved and all production access remains prohibited absent separate explicit authorization.**
