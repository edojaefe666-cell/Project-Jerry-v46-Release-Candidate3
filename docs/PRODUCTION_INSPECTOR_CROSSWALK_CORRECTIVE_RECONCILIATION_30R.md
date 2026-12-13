# Production Read-Only Inspector — Crosswalk Corrective Reconciliation

Stage: **2AZ.3.30R — DOCUMENTATION-ONLY CORRECTIVE RECONCILIATION**
Subject: Q-01, Q-02 and Q-03 identified by Stage 30Q.
Governing sources: 29T formal finding closure requirements; 29R PostgreSQL/TLS compatibility design; 29U consolidated evidence and approval dossier.
Related records: 30N exit-gate report; 30O completeness audit; 30P requirements crosswalk; 30Q independent documentation verification.
Disposition: **Q-01/Q-02/Q-03 ADDRESSED AT DOCUMENTATION-CROSSWALK LEVEL; SUBJECT TO FETCH-BACK VERIFICATION; 30N NO-GO PRESERVED; F01/F02/F03 OPEN.**

## 1. Purpose, source authority and preservation

This addendum responds only to the three documentation findings recorded in 30Q. It is to be read with 30P and does not replace or silently amend it. 29T remains the normative F01/F02/F03 closure-criteria register; 29R remains the compatibility and disposable-test design; 29U remains the canonical evidence index, test-matrix binding and approval register. 30P and 30Q remain historical records of the initial reconciliation and the independent review that identified these additional details.

The original 29T, 29R, 29U, 30N, 30O, 30P and 30Q files are preserved unchanged. This 30R addendum supplies the explicit detail required to make the crosswalk traceable to the more specific source requirements. It does not populate evidence rows, create test results, approve policy or runtime choices, appoint reviewers, or alter any technical or authorization decision.

This is documentation work only. No package lifecycle script is run; no database or TLS test is run; no production endpoint, credential, certificate or data is accessed.

## 2. Q-01 — Explicit package lifecycle and build provenance

### 2.1 Required immutable provenance record

For F02, the immutable runtime/build bill of materials and dependency provenance must record, as applicable:

- package manager name and exact version, lockfile path/version and cryptographic digest, lockfile integrity metadata and resolved dependency graph;
- all direct and transitive package identities, exact versions, integrity hashes, source/registry provenance and resolution metadata;
- the exact project and toolchain build inputs, including source commit, build scripts/configuration, compiler and native toolchain identities, environment/configuration inputs that affect output, and final artifact/image digests;
- every package-manager lifecycle hook/script that may execute during dependency installation or build, including applicable preinstall, install, postinstall, prepare, prepublish/prepublishOnly, prebuild/build/postbuild or equivalent hooks for the actual package manager and toolchain;
- each lifecycle script's owning package, exact package version, script name, exact script content or immutable source reference, content digest, dependency context, declared executable/tool dependencies and whether it is enabled, disabled, skipped or executed;
- lifecycle execution policy: permitted-script allowlist or equivalent explicit policy, denied/blocked scripts, approval authority, execution phase, network access policy, filesystem/write scope, environment-variable/secret exposure controls, and whether native compilation or downloaded binaries are permitted;
- build environment identity, container/base image digest, operating-system and architecture identity, Node.js version/build, PostgreSQL driver, native/bundled libpq identity where applicable, TLS/OpenSSL implementation and linkage, and relevant build/runtime flags;
- the relationship between source, dependency graph, lifecycle-script set, build invocation, output artifact and immutable image/build digest.

The evidence must make it possible to determine which lifecycle scripts were present, which were allowed or blocked, which actually ran, under what policy and environment, and which exact output artifact resulted. A statement that scripts were “reviewed” or that a lockfile exists is not sufficient.

### 2.2 Fail-closed provenance criteria

Unknown, unpinned, unrecorded or changed lifecycle scripts; mutable dependency resolution; missing integrity data; unexplained network downloads; unapproved native builds; untracked environment/build inputs; or a mismatch between reviewed and executed script sets must block F02 acceptance. Do not infer that lifecycle scripts are harmless because they are transitive, package-maintainer supplied, or part of a standard install.

Any change to lockfile, dependency graph, package manager, lifecycle script content, execution policy, build input, native toolchain, runtime, TLS library, build output or image digest invalidates the affected review and requires a new versioned provenance record and re-review.

### 2.3 Canonical evidence mapping

This requirement maps to **29U U-F02-02 — Dependency/build provenance**. The U-F02-02 artifact must bind lockfile, transitive graph, build inputs, lifecycle scripts, script execution policy/results and immutable build identity under one versioned manifest/digest. Related identity fields remain cross-bound to U-F02-01 (runtime BOM), U-F02-03 (connection-adapter security review) and U-F02-04 (TLS positive/negative test package).

No such evidence is created or submitted by this documentation addendum. U-F02-02 remains OPEN.

## 3. Q-02 — Exact-role, per-query, per-version F03 test obligation

### 3.1 Mandatory test-matrix unit

Before F03 can be accepted, the approved disposable test plan must cover the complete Cartesian product:

**each registered stable query ID and exact SQL hash × each supported PostgreSQL major/minor version (or explicitly approved minor-update policy instance) × the exact dedicated non-owner inspector role identity.**

No query may be treated as covered because a different query passed, because a different PostgreSQL version passed, because a superuser or owner executed it, or because a generic catalog smoke test succeeded.

The currently discussed PostgreSQL 16 and 17 versions remain candidate baselines only. Exact minor versions or an approved update policy remain to be selected. PostgreSQL 18 is not in the current scope; PostgreSQL 15 and earlier remain out of the initial scope. This document does not approve any version or role.

### 3.2 Required per-cell record

Every query/version/role test cell must have a stable, unique test ID and record at minimum:

1. stable query ID, exact SQL text digest, registry version and dependency-manifest digest;
2. exact PostgreSQL major, minor, `server_version_num`, server version string, disposable image/fixture digest and catalog fixture identity;
3. exact inspector role identity and role-manifest digest, including `current_user`, `session_user`, direct and inherited memberships, membership admin options, PUBLIC contribution, role attributes, ownership and effective privileges;
4. expected result schema, deterministic ordering, dependency/object coverage, row/page/byte/time bounds and explicit completeness expectation;
5. test setup/fixture ID, preconditions, exact action, expected positive or negative result, actual result, trusted-time basis, logs/artifact digests, reviewer and disposition;
6. explicit mapping to U-F03-01 through U-F03-06, including the query registry, dependency/side-effect review, DBA role/grant manifest, query-to-privilege matrix, catalog completeness and visibility/completeness negative tests.

The test matrix must be mechanically reconcilable: every registered query has a record for every supported server version and exact role; no missing cell, duplicate test ID or ambiguous version alias is accepted as complete.

### 3.3 Mandatory positive and negative privilege/visibility cases

For every applicable query and every supported version under the exact role, the matrix must include positive and negative coverage of:

- direct grants and inherited grants, including effective privilege calculation;
- PUBLIC privileges and their effect on effective access;
- direct/inherited role membership and admin options;
- superuser and every prohibited/elevated role attribute, including REPLICATION, BYPASSRLS, CREATEDB and CREATEROLE;
- relation/schema ownership and ownership-derived capabilities;
- CONNECT, TEMPORARY, schema USAGE/CREATE, table SELECT and all write privileges, sequence privileges, routine EXECUTE and other relevant database/object privileges;
- catalog visibility restrictions, denied metadata access, hidden dependencies, unrecognized object/catalog shapes and incomplete visibility;
- partitioning, inheritance, generated/dropped/identity columns, indexes, constraints, sequences and sequence ownership/dependencies, as applicable to each query's declared dependency set;
- deterministic result schema, output bounds, row/page counts, truncation, missing/duplicate pages, query hash drift and completeness markers.

Tests must establish that the exact role has only the approved effective privileges and that the approved query can see the complete required metadata without granting broad privileges to force visibility. The inspector must not change roles, grants, ownership or session authorization. No SET ROLE, SET SESSION AUTHORIZATION, grant repair or privilege mutation may be used to make a test pass.

### 3.4 Failure and disposition rules

An unexpected direct/inherited/PUBLIC grant, elevated membership/attribute, ownership path, missing privilege, denied or hidden metadata, unknown object/dependency, unsupported catalog shape, wrong server version, role identity mismatch, query-hash mismatch, result-schema mismatch, truncation, row-count mismatch or missing/duplicate pagination page must fail or produce **INDETERMINATE**, as appropriate. No partial, incomplete or ambiguous cell may be counted as PASS. Missing any required query × version × role cell means the matrix is incomplete and F03 remains OPEN.

The exact-role tests are future disposable-only tests under separately approved test authority. This addendum does not authorize or execute them.

### 3.5 Canonical evidence mapping

- **U-F03-01:** exact SQL registry, stable query IDs/hashes, dependencies, output schema and per-version support.
- **U-F03-02:** per-query dependency and side-effect review.
- **U-F03-03:** exact dedicated non-owner role/grant manifest, role attributes, memberships and effective privilege evidence.
- **U-F03-04:** per-query/dependency privilege matrix bound to exact role and PostgreSQL version.
- **U-F03-05:** per-version catalog completeness fixtures and stable test IDs.
- **U-F03-06:** visibility, privilege and completeness negative tests, including INDETERMINATE/reject behavior.

The canonical evidence rows remain the 29U source of record. This addendum defines required content and crosswalk detail only; it does not create evidence IDs or change any row state. U-F03-01 through U-F03-06 remain OPEN.

## 4. Q-03 — Exact 29U evidence and approval state distinctions

The 29U dossier's current state must be represented without collapsing the evidence register and approval register into one combined state:

| 29U register class | IDs | Current state |
|---|---|---|
| F01 evidence artifacts | U-F01-01 through U-F01-06 | OPEN |
| F02 evidence artifacts | U-F02-01 through U-F02-04 | OPEN |
| F03 evidence artifacts | U-F03-01 through U-F03-06 | OPEN |
| Consolidated review and formal closure artifacts | U-ALL-01 and U-ALL-02 | OPEN |
| Approval decisions | A-U-01 through A-U-07 | OPEN |
| Future implementation proposal | A-U-08 | NOT AUTHORIZED |
| Production inspection | A-U-09 | NOT AUTHORIZED |

These are the source-dossier states verified for this reconciliation; they are not altered by this document. Evidence-row OPEN means no evidence artifact has been submitted/accepted in that register. Approval-row OPEN means the decision is unresolved and unrecorded. NOT AUTHORIZED means the relevant activity/decision is not authorized; it is not an alternative evidence state.

Do not describe the entire dossier as merely “OPEN / NOT AUTHORIZED”. Do not imply A-U-08 or A-U-09 is OPEN, or that any evidence row is NOT AUTHORIZED. Preserve the distinction between evidence state, approval decision state, finding state and execution authorization.

F01, F02 and F03 remain OPEN. A-U-01 through A-U-07 remain OPEN. A-U-08 and A-U-09 remain NOT AUTHORIZED. No approver is appointed or presumed; no approval is implied by this reconciliation.

## 5. Q-01–Q-03 resolution crosswalk

| 30Q item | Source requirement | 30R correction | Canonical mapping | Documentation disposition |
|---|---|---|---|---|
| Q-01 | 29U U-F02-02: lockfile, transitive graph, build inputs, lifecycle scripts and immutable identity; 29T F02 exact build/dependency provenance | §§2.1–2.2 specify lifecycle script identity, content digests, policy, execution state, environment, output binding and fail-closed drift rules | U-F02-01 through U-F02-04 | Explicit requirement now recorded |
| Q-02 | 29T §5.2 exact-role disposable tests for every query on every supported PG major/minor; positive/negative privilege and visibility tests; 29R per-version compatibility; 29U U-F03-03–06 | §§3.1–3.4 define query × version × exact-role coverage, per-cell identity, privilege cases and INDETERMINATE/reject conditions | U-F03-01 through U-F03-06 | Explicit test-matrix obligation now recorded |
| Q-03 | 29U evidence index and approval register | §4 separates evidence rows, OPEN approvals and NOT AUTHORIZED approvals | U-F01/U-F02/U-F03/U-ALL; A-U-01–A-U-09 | Exact state distinction now recorded |

## 6. Reconciliation status and non-authorization boundary

This addendum resolves the *documentation wording and crosswalk omissions* Q-01, Q-02 and Q-03. It does not claim that the runtime BOM, lifecycle policy, query registry, role, test matrix, catalog visibility, evidence package or approvals exist or have been validated. It does not close F01, F02 or F03.

- 30N remains **NO-GO FOR EVIDENCE ACQUISITION**.
- F01, F02 and F03 remain **OPEN**.
- All 29U evidence rows remain **OPEN**.
- A-U-01 through A-U-07 remain **OPEN**.
- A-U-08 and A-U-09 remain **NOT AUTHORIZED**.
- No lifecycle script was run; no disposable or production test was executed.
- No runtime, package manager, script policy, query, server minor, role, endpoint, source, operator, reviewer, custodian or execution window is selected or appointed.
- No evidence acquisition, credential provisioning, production connection/query, implementation, test execution, CI change, database change, migration, repair, role/grant change, merge or deployment is authorized.
- The existing disposable-test inspector guard remains unchanged and must not be bypassed, weakened or repurposed.

**Final disposition: STAGE 30R DOCUMENTATION-ONLY CORRECTIVE RECONCILIATION RECORDED; Q-01/Q-02/Q-03 EXPLICITLY ADDRESSED; 30N NO-GO PRESERVED; F01/F02/F03 OPEN; NO TECHNICAL EVIDENCE, APPROVAL OR EXECUTION AUTHORITY IMPLIED.**
