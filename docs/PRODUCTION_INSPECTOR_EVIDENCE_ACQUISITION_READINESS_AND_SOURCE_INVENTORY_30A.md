# Production Read-Only Inspector — Evidence Acquisition Readiness and Source Inventory

Stage: **2AZ.3.30A — DOCUMENTATION-ONLY INVENTORY**
Disposition: **SOURCE INVENTORY RECORDED — NO TECHNICAL EVIDENCE ACCEPTED; F01/F02/F03 OPEN**

## 1. Purpose and boundary

This inventory maps each required evidence family to its expected source, accountable authority, safe preparation route and acceptance dependency. It distinguishes repository design documentation from executable proof and from deployment-specific evidence.

This stage is read-only with respect to application code and infrastructure. It does not select a provider, PKI, certificate source, runtime, PostgreSQL minor, SQL registry, role, endpoint, evidence store or production target. It does not request or use production credentials, connect to a database, execute tests, alter CI, change privileges, implement the inspector, merge or deploy.

A source listed here is a planned source, not proof that an artifact exists. No evidence is promoted to EVIDENCE SUBMITTED or ACCEPTED by this inventory.

## 2. Existing repository sources versus missing proof

The repository currently contains the normative closure register, compatibility design, design review, consolidated evidence dossier and traceability records. These are requirements and planning artifacts, not the underlying PKI/runtime/catalog execution evidence.

Previously recorded disposable CI and test-inspector work is limited to its documented test purpose. It must not be represented as proof of production TLS/CRL enforcement, production catalog visibility, or production least privilege. The existing test-only guard remains mandatory and unchanged.

## 3. Evidence source inventory

| Evidence family / dossier IDs | Expected source and producer | Required authority / reviewer | Safe preparation route | Readiness / dependency |
|---|---|---|---|---|
| F01 policy choice, U-F01-01 / A-U-02 | Versioned policy decision from the PKI/security authority; explicit CRL-only or named supported alternative | PKI/security authority, DBA and owner; distinct-person controls apply | Prepare a blank decision template and list decision fields only; do not select a mechanism | NOT SUBMITTED. Requires actual PKI/runtime candidate and approvals |
| F01 trust roots, issuer chain, CRL source and lifecycle, U-F01-02 | PKI/CA-controlled policy, trust bundle, CRL distribution/staging records, signed artifacts and digests | PKI/security authority + DBA; independent reviewer | Define protected evidence custody and metadata schema; no live retrieval or secret collection | NOT SUBMITTED. Provider, issuer, paths, freshness and trusted-time policy unselected |
| F01 pre-connection preflight, U-F01-03 | Future implementation specification and disposable fixture logs | Runtime/security reviewer + DBA | Draft test-case mapping from 29R §3.4; no executable preflight claim | BLOCKED on F02 runtime selection and separate implementation/test authorization |
| F01/F02 exact TLS/CRL enforcement, U-F01-04 / U-F02-03 | Exact candidate runtime configuration, build provenance, captured effective options and disposable TLS/PostgreSQL negative tests | Runtime owner, PKI/security reviewer, DBA, independent reviewer | Prepare a requirements-to-test traceability sheet; use only local disposable fixtures after separate approval | NOT SUBMITTED. Node driver, TLS path, libpq/OpenSSL build unselected |
| F01/F02 TLS fixture results, U-F01-05 / U-F02-04 | Locally generated disposable CA/certificates, TLS-enabled disposable PostgreSQL service, test harness output and immutable run metadata | Independent reviewer; runtime/security owner | Test plan only until implementation/test authorization; fixtures must never use production credentials/endpoints | NOT SUBMITTED. Complete 29R §3.4 matrix remains required |
| F01 rotation/emergency revocation, U-F01-06 | PKI operational procedure, controlled disposable rotation/revocation run and session/authorization invalidation evidence | PKI/security authority + DBA + independent reviewer | Specify expected observations and evidence fields | NOT SUBMITTED. Requires selected PKI/runtime design and authorized disposable tests |
| F02 runtime BOM/build provenance, U-F02-01 / U-F02-02 | Lockfile, build pipeline, immutable image/build metadata, Node/driver/TLS/libpq/OpenSSL/OS identities | Runtime owner + security reviewer + DBA | Repository dependency/build inspection may be proposed separately; no runtime is selected here | NOT SUBMITTED as candidate-runtime evidence. Exact stack unselected |
| F03 SQL registry/dependencies, U-F03-01 / U-F03-02 | Versioned static SQL artifact, source hashes, dependency inventory, output schema, bounds and side-effect review | DBA + schema owner + independent security reviewer | Prepare query inventory template only; do not author or run production queries | NOT SUBMITTED. Exact query set and supported server minors unapproved |
| F03 role/grant manifest, U-F03-03 | DBA-controlled role definition and grant/ownership snapshot for a dedicated non-owner role | DBA + security reviewer; owner accepts scope | Prepare privilege-dimension checklist; no role creation, grant change or live query | NOT SUBMITTED. Role and deployment target unselected |
| F03 query-to-privilege matrix, U-F03-04 | Exact SQL/dependency-to-role/version matrix and effective-privilege results from disposable instances | DBA + schema owner + independent security reviewer | Populate matrix structure from 29T §5.2; values require actual reviewed query and role | NOT SUBMITTED. Must include all nine privilege dimensions and explicit N/A rationale |
| F03 catalog visibility/completeness, U-F03-05 | Exact-role disposable test output across each supported PostgreSQL version, including object-shape and visibility fixtures | DBA + independent reviewer | Convert 29R catalog and negative-test requirements into test cases | NOT SUBMITTED. Unknown/hidden/incomplete visibility must remain INDETERMINATE |
| Cross-finding execution and evidence integrity | Protected owner/DBA/security-approved evidence repository, signed run manifests, hashes, timestamps and custody records | Evidence custodian + independent reviewer + required approvers | Define evidence metadata and custody workflow without uploading secrets or production data | NOT SUBMITTED. Evidence store and custodian not selected |
| Final finding closure and approvals | Complete accepted evidence packages and signed closure decisions bound to exact digests/scope | Independent human security reviewer, owner, DBA and relevant PKI/security authority | Preserve blank closure record and approval separation checks | BLOCKED until all applicable evidence and reviews exist |

## 4. Required F03 privilege dimensions

The source inventory must preserve all dimensions from the formal closure register:

1. Database CONNECT.
2. Schema USAGE and CREATE.
3. Table SELECT and write privileges: INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES and TRIGGER where applicable.
4. Sequence USAGE, SELECT and UPDATE.
5. Routine EXECUTE.
6. Role membership, inherited membership and admin options.
7. Object ownership and ownership-derived capabilities.
8. PUBLIC grants.
9. Superuser and all other elevated role attributes/capabilities.

Every dimension must map to stable query ID, dependency/object, exact PostgreSQL version, dedicated role, direct/inherited/PUBLIC contribution, effective privilege result, required privilege, visibility assumption and evidence reference. Unsupported or not-applicable cases require explicit technical rationale and reviewer disposition. No broad grant may be added to force visibility.

## 5. Acquisition order and gates

1. **Policy and scope decisions:** owner, DBA and PKI/security authority identify the candidate scope and make the required policy decisions. No candidate is presumed by this inventory.
2. **Runtime identification:** runtime owner records the exact candidate driver/TLS/libpq/OpenSSL/OS/build identity. F01 runtime-enforcement claims depend on F02.
3. **Design artifacts:** DBA/schema owner/security reviewer prepare the fixed SQL registry, dependencies, query bounds and query-to-privilege matrix.
4. **Disposable evidence plan:** map every positive/negative test to the exact requirement, fixture, expected result, artifact ID and reviewer.
5. **Separate test authorization:** obtain explicit authorization before executing any implementation or disposable test work. Use isolated local/CI services only; never production credentials or endpoints.
6. **Evidence custody and review:** submit artifacts to a separately approved protected evidence store; verify provenance, digest, completeness, scope and trusted time before any state change.
7. **Finding closure:** independent human review and required owner/DBA/PKI approvals must bind to the exact evidence digest and scope. Each finding remains OPEN until all its criteria are met.
8. **Separate implementation and production decisions:** neither follows automatically from evidence-intake readiness or finding closure.

## 6. Stop conditions

Do not collect or accept evidence if its source, scope, provenance, runtime identity, integrity, timestamp basis or reviewer authority cannot be established. Do not use production credentials/endpoints, query production catalogs, retrieve private keys/secrets, change grants/roles, mutate databases, or treat a narrative, screenshot, repository document or disposable CI pass as production proof.

Any unsupported runtime option, untrusted/stale/missing revocation status, hidden catalog metadata, incomplete result, privilege ambiguity, hash mismatch or unapproved scope must not produce PASS. Preserve the normative REJECTED/INDETERMINATE semantics as applicable.

## 7. Readiness summary

- Repository requirements and source categories: **INVENTORIED**.
- Actual PKI/trust/CRL artifacts: **NOT SUBMITTED**.
- Exact runtime/build evidence: **NOT SUBMITTED**.
- Exact SQL registry and dependency review: **NOT SUBMITTED**.
- Dedicated role/grant manifest and query-to-privilege results: **NOT SUBMITTED**.
- Disposable TLS/catalog/privilege execution evidence: **NOT SUBMITTED by this stage**.
- Protected evidence store/custodian: **NOT SELECTED**.
- Independent human review and approvals: **NOT OBTAINED**.
- F01/F02/F03: **OPEN**.
- Implementation authorization: **NOT AUTHORIZED**.
- Production inspection authorization: **NOT AUTHORIZED**.

## 8. Final disposition

**Stage 2AZ.3.30A complete — evidence sources, producers, authorities, safe preparation routes and dependencies inventoried at documentation level. No actual evidence submitted or accepted; F01/F02/F03 remain OPEN; no implementation, test execution, production access, merge or deployment authorized.**
