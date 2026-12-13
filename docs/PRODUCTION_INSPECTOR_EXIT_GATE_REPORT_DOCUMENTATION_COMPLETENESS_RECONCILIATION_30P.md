# Production Read-Only Inspector — Exit-Gate Report Documentation Completeness Reconciliation

Stage: **2AZ.3.30P — DOCUMENTATION-ONLY CORRECTIVE RECONCILIATION**
Subject: `PRODUCTION_INSPECTOR_CONSOLIDATED_EVIDENCE_ACQUISITION_READINESS_EXIT_GATE_REPORT_30N.md`
Audit basis: Stage 30O findings C-01–C-20; governing 29T closure requirements, 29R PostgreSQL/TLS compatibility design and 29U consolidated evidence/approval dossier.
Disposition: **DOCUMENTATION CROSSWALK SUPPLEMENTED; 30N NO-GO PRESERVED; F01/F02/F03 REMAIN OPEN.**

## 1. Purpose, authority and preservation

This addendum supplies the detailed requirements crosswalk omitted from the concise 30N exit-gate report. It is to be read together with 30N, not as a replacement for it. The original 30N report, 29T requirements, 29R design, 29U dossier, 30O audit and historical stage records are preserved unchanged.

The 29T register remains normative for finding closure criteria; 29R remains the compatibility/test-design source; 29U remains the canonical evidence index, review-order and approval dossier. This addendum maps those requirements into the 30N exit-gate context. It does not duplicate, populate or override the 29U artifact/approval registers.

This is a repository-document reconciliation only. It is not a technical validation, independent human security review, PKI certification, DBA approval, implementation approval, evidence acquisition, test authorization or production-readiness determination. No candidate, provider, policy value, runtime, server minor, endpoint, SQL query, role, operator, reviewer, custodian, source, target, method or window is selected or appointed here.

## 2. Controlled states and closure semantics (C-01)

Use the exact evidence/artifact states defined by 29T and 29U:

- **OPEN** — evidence not supplied or not reviewed.
- **EVIDENCE SUBMITTED** — an artifact has been submitted into the controlled process; submission is not acceptance.
- **ACCEPTED** — the required independent/domain review has accepted the exact artifact for its stated scope.
- **REJECTED** — the artifact fails a criterion; remediation and resubmission are required.
- **NOT APPLICABLE — APPROVED** — only a documented, control-specific rationale accepted by the responsible authority and independent reviewer. Difficulty or absence of evidence is not a basis for N/A.

Finding status is separate from artifact status. A finding can be CLOSED only when every mandatory requirement is ACCEPTED or has a specifically approved N/A disposition, no blocker remains, and the formal closure record is completed and signed by all required distinct approvers. EVIDENCE SUBMITTED is not ACCEPTED; artifact ACCEPTED is not finding CLOSED. Blank fields, silence, a successful disposable CI run or an AI-generated document imply no approval.

## 3. F01 — CRL policy, preflight and lifecycle crosswalk (C-02–C-05)

### 3.1 Policy decisions and applicability (C-02)

Before any future implementation or evidence activity, the responsible PKI/security authority and DBA must explicitly decide and document:
- CA/issuer hierarchy, trust roots and versioned/digested trust bundle source;
- CRL distribution source(s), issuer and intermediate coverage;
- whether indirect and/or partitioned CRLs apply and, if so, exact supported handling;
- maximum CRL age, thisUpdate/nextUpdate interpretation, clock-skew/uncertainty threshold and trusted-time source;
- behavior when trusted time, issuer applicability or CRL freshness cannot be established;
- whether the approved design is CRL-only or includes a specifically named additional/alternative revocation mechanism, supported by the exact candidate stack (no OCSP capability is assumed);
- retrieval, staging, protected local paths, access permissions, rotation, rollback prevention and emergency revocation policy.

All numeric thresholds and applicability decisions remain **NOT SELECTED / NOT APPROVED** until recorded by the proper authority. Do not infer values from defaults.

### 3.2 Mandatory pre-connection order (C-03)

The exact runtime must complete and record the following sequence before creating a database connection or transmitting credentials:
1. Resolve only the approved revocation-material source and protected staging path; reject implicit defaults or alternate sources.
2. Verify file/directory existence, readability, ownership/permissions and integrity; reject unsigned or unexpected material.
3. Parse the CRL successfully and validate its signature against the approved issuer chain.
4. Verify issuer identity/applicability and required intermediate, indirect or partitioned coverage.
5. Validate thisUpdate/nextUpdate, approved maximum age, trusted-time confidence and clock-skew bounds.
6. Bind the exact validated CRL/trust material version and digest to the execution record.
7. Prove that the exact TLS implementation will load and enforce that material.
8. Only after every check passes may a separately authorized connection attempt proceed.

Any failure, ambiguity or unavailable check stops before authentication and before any evidence query. A check performed after connection or credential transmission does not satisfy preflight.

### 3.3 Staging, loading, rotation and emergency invalidation (C-04)

A future design/evidence package must prove protected retrieval and staging, integrity validation before use, safe atomic replacement (no partially written active CRL), restrictive permissions, and the exact file/directory or indexed CRL actually consumed by the runtime. It must prove no stale cache, implicit default, alternate path or silent source substitution can satisfy the check.

Rotation and emergency-revocation procedures must define and test invalidation of affected existing database sessions, execution authorizations, attestations and pending run state. Merely updating a file or starting a later run is not proof that existing sessions/authorizations are invalidated. Rollback to older revocation material must be prevented or detected and fail closed.

### 3.4 F01 negative/stop cases (C-05)

The future disposable-only test matrix must include, as applicable:
- missing, unavailable, unreadable, malformed, unsigned or integrity-mismatched CRL material;
- invalid CRL signature, wrong issuer, missing intermediate coverage and unsupported indirect/partitioned CRL form;
- stale, expired, not-yet-valid or uncertain-time material;
- stale cache, wrong/default/alternate CRL source, incorrect directory indexing/rehash and a CRL that is not actually loaded;
- revoked leaf and applicable revoked intermediate;
- trust-root and server-certificate rotation, emergency revocation and rollback attempt;
- insecure retry or any successful authentication/query after a failed preflight.

Every required negative case must fail before database authentication and before metadata query. No soft-fail, alternate-source retry or credential transmission is acceptable.

## 4. F02 — Exact runtime, transport and compatibility crosswalk (C-06–C-10)

### 4.1 Complete immutable runtime bill of materials (C-06)

The exact runtime identity record must include, where applicable:
- Node.js version, build and runtime configuration;
- PostgreSQL driver/package version and package-lock integrity;
- complete transitive dependency graph and relevant install/build lifecycle inputs;
- native or bundled libpq identity/version/build options and linkage;
- exact TLS implementation and OpenSSL/TLS library version/build/linkage;
- OS/container base image and immutable image digest;
- application source commit, build artifact digest and configuration digest.

The runtime identity must be captured in each test/evidence package, not merely described in a planning document. Any unknown component, unpinned dependency or mismatch is a blocker.

### 4.2 Mandatory transport profile (C-07)

The candidate transport profile must require encrypted TLS only, full chain validation and exact hostname/SAN verification equivalent to verify-full, correct SNI, and an explicitly approved pinned trust root/bundle. It must reject:
- plaintext or TLS-disabled connections and all TLS-to-plaintext fallback;
- permissive or weaker mode substitution, including prefer/allow/require/verify-ca in place of the approved full identity-verification profile;
- host, proxy, IP, DNS, endpoint, database or trust-bundle switching to bypass a failed identity check;
- GSS encryption preference or negotiation that bypasses the required TLS identity/revocation path;
- Unix-domain socket use in this TCP/TLS profile;
- ignored, unsupported or silently downgraded security options.

The exact driver/TLS implementation semantics must be demonstrated, not inferred from option names or requested configuration.

### 4.3 F02 negative tests and exact identity (C-08)

The disposable fixture matrix must explicitly cover valid chain/hostname/SAN; wrong hostname/SAN; wrong trust root; expired and not-yet-valid peer certificates; revoked leaf and applicable intermediate; TLS disabled; required option ignored/unsupported; CRL not loaded; runtime, driver, libpq, OpenSSL, OS/image or configuration mismatch; GSS preference; endpoint/DNS/SNI mismatch; and attempted insecure retry/fallback. Capture negotiated transport, peer identity, exact build/runtime identity, fixture identity, configuration and artifact digests in every result. All invalid peer/transport cases must be rejected before metadata queries.

### 4.4 PostgreSQL version boundaries (C-09)

The only current candidate baselines are PostgreSQL 16 and 17, and they remain candidates requiring revalidation against the future exact inspector query set. PostgreSQL 18 is not yet in scope. PostgreSQL 15 and earlier are out of initial scope. Existing PG16/17 disposable CI does not prove inspector/TLS/catalog compatibility.

Before any future compatibility acceptance, the approved matrix must state exact minor versions or an approved minor-update policy, immutable image digests, server `version()`, `server_version_num`, and exact query/runtime identities. No version is selected or approved by this addendum.

### 4.5 Primary-only source and transaction gates (C-10)

The initial profile is primary-only. Reject recovery/hot-standby state. Use one bounded `SERIALIZABLE READ ONLY DEFERRABLE` transaction for the complete approved collection. Verify primary/source identity, database/cluster identity, transaction isolation, read-only and deferrable characteristics before the first evidence query. Do not use weaker isolation, multiple snapshots, a replica, another endpoint/database or an alternate target as fallback.

Recheck source role, endpoint/database/cluster identity and required transaction properties at defined checkpoints. Failover, switchover, role transition, identity ambiguity or transaction timeout aborts the run; do not resume against a different source or weaken isolation.

## 5. F03 — Exact SQL, catalog completeness and least privilege (C-11–C-16)

### 5.1 Per-query contract (C-11)

The approved registry must define each query with a stable ID, exact SQL text and digest, exact supported PostgreSQL major/minor scope, complete dependency list, expected output schema, object scope, deterministic ordering, per-query timeout, row/page/byte/time bounds and expected row-count/completeness rule. Every query and dependency must be version-bound and independently reviewed. A successful transaction start does not establish query compatibility.

### 5.2 Catalog/object coverage (C-12)

The versioned coverage matrix must explicitly account for relations and ownership; schemas including applicable temporary/system schemas; columns and types; ordinary, generated, dropped and identity columns; constraints and indexes; sequences and sequence ownership/dependencies; partitions and inheritance; role attributes and membership; effective privileges; and unknown/unrecognized catalog or object shapes.

The exact required visibility must be demonstrated under the exact dedicated non-owner role for every supported version. Hidden metadata, unknown object kinds or catalog-version drift must produce INDETERMINATE or abort, never a partial PASS.

### 5.3 SQL safety and prohibited constructs (C-13)

Only fixed, reviewed SQL templates are eligible. Prohibit arbitrary views, unreviewed views, SECURITY DEFINER routines, dynamic SQL, caller-controlled identifiers/fragments, extension functions, user-defined functions, unreviewed operators/types, unreviewed volatility or side effects, and any dependency not in the approved registry. Prohibit `nextval()`, `setval()` and equivalent sequence-mutating operations; do not use sequence reads with side effects as inspection shortcuts. Any newly introduced dependency or query-hash drift requires renewed review and approval.

### 5.4 Exact role restrictions (C-14)

The dedicated inspector role must be non-owner and must not possess superuser, REPLICATION, BYPASSRLS, CREATEDB, CREATEROLE, ownership, write, TRUNCATE, role-management or privilege-escalation capability. It must not switch identity through SET ROLE or SET SESSION AUTHORIZATION. TEMPORARY and every other database privilege not explicitly justified and approved are denied by default.

The effective privilege matrix must explicitly enumerate CONNECT; schema USAGE and CREATE; table SELECT and every write privilege; sequence privileges; routine EXECUTE; direct/inherited role membership and admin options; ownership; PUBLIC grants; and all elevated role attributes. No broad grant may be added merely to force catalog visibility.

### 5.5 Identity, dependency and privilege checkpoints (C-15)

Capture `current_user` and `session_user` and the exact server/database/role identity at the start and required checkpoints. Inspect every registered query dependency and bind it to the query hash and server version. Recheck effective role attributes, memberships and privileges after collection. The inspector must never change grants, roles, ownership or session authorization. Any identity or privilege drift aborts and invalidates the affected evidence.

### 5.6 Deterministic completeness proof (C-16)

Require deterministic keyset ordering/pagination, explicit row/page/time/byte limits, total/expected counts where defined, per-page identity and digest, and unambiguous completion markers. Detect and reject truncation, missing or duplicate pages, inconsistent counts, ordering instability, timeout, schema mismatch and incomplete result sets. Any missing or duplicate page, truncation or unproven completeness yields INDETERMINATE; it can never produce FINAL/PASS.

## 6. Concurrency, finalization and operational evidence controls (C-17–C-18)

### 6.1 Concurrent state and abort behavior (C-17)

Stop on any unexpected role/grant/ownership change, DDL, migration/deployment activity, endpoint/database/cluster change, failover/switchover, source-role transition or other scope-changing event. Preserve partial artifacts in a clearly aborted/incomplete state with provenance; never represent them as complete.

Crash before artifact commit, missing custody receipt, duplicate/replayed submission, inconsistent manifest, or uncertain commit outcome must not yield FINAL or PASS. Finalization requires a complete manifest, verified digests, custody receipt and required review state. No automatic retry, replay or resume may convert an incomplete run into success.

### 6.2 Operational controls (C-18)

Storage, access, encryption/key management, audit integrity, trusted time, backup/restore, recovery, watchdog/heartbeat, timeout/abort monitoring and cleanup must each have separately defined validation evidence and responsible authority. Validate cleanup of temporary files, staged material, sessions and resources without deleting or overwriting required evidence. A watchdog or cleanup claim without scoped test/evidence remains OPEN. The protected repository/custodian worksheet and 30L authorization matrix remain governing planning artifacts; no repository or custodian is selected here.

## 7. Canonical 29U evidence dossier reconciliation (C-19)

The 29U dossier remains the single canonical artifact and approval index. This addendum does not create replacement evidence IDs, populate evidence rows, record approvals or change the dossier.

Use the existing 29U index as follows:
- F01: U-F01-01 through U-F01-06, plus relevant exact-runtime evidence U-F02-01 and U-F02-03.
- F02: U-F02-01 through U-F02-04.
- F03: U-F03-01 through U-F03-06.
- Consolidated review and closure: U-ALL-01 and U-ALL-02.
- Approval decisions: A-U-01 through A-U-09, with exact scope/digest binding and distinct-person checks.
- Canonical test matrix: map all applicable cases to 29R §3.4; this crosswalk does not narrow that fixture set.

For every artifact, preserve the dossier's evidence ID, origin, scope, trusted timestamp basis, digest, provenance, sensitivity/storage reference, reviewer, disposition and supersession history. Preserve original artifacts; corrections create new versions and digests. Keep secrets, private keys, credentials, identity documents and sensitive production data out of Git and this report.

Review order and dependencies remain those in 29U: F02 identifies the exact TLS stack before F01 runtime revocation enforcement can be accepted; approved F01 policy is then tested on that exact stack; F03 SQL and role evidence binds to the same approved PostgreSQL/runtime scope; consolidated independent review precedes formal finding closure. Approvals must be by the required distinct natural persons and bind the same canonical payload digest. Any scope/build/policy/query/role change triggers revalidation.

## 8. Ordered cross-finding dependency and closure gate (C-20)

1. Identify and approve the exact F02 runtime/TLS implementation and immutable build identity.
2. Approve the F01 trust/revocation policy, source, issuer coverage, freshness and trusted-time rules.
3. Demonstrate F01 preflight and runtime enforcement using the exact approved F02 stack, including negative tests and emergency invalidation.
4. Approve the F03 PostgreSQL version scope, fixed query registry, dependency graph, catalog completeness contract and exact dedicated-role privilege matrix.
5. Demonstrate F03 query/role/visibility/completeness behavior on every supported version using the same declared runtime and exact role.
6. Complete protected custody, provenance, digest and operational controls for all evidence.
7. Obtain independent human/domain reviews and all required owner, DBA, PKI/security and other approvals under 29T/29U; enforce distinct-person rules and common digest binding.
8. Complete the formal closure record only when every mandatory criterion is ACCEPTED or specifically approved N/A and no blocker remains.

No stage in this sequence is deemed complete by this documentation addendum. Finding closure, implementation authorization, disposable test authorization and production inspection authorization remain separate decisions.

## 9. C-01–C-20 traceability disposition

| 30O check | Reconciliation location | Disposition |
|---|---|---|
| C-01 | §2 | State vocabulary and separate closure semantics explicitly recorded |
| C-02 | §3.1 | CRL issuer/intermediate/indirect/partitioned applicability and approved freshness/time decisions recorded |
| C-03 | §3.2 | Ordered pre-connection checks and credential boundary recorded |
| C-04 | §3.3 | Protected staging, atomic replacement, loaded-material proof and invalidation recorded |
| C-05 | §3.4 | Required negative cases and pre-authentication rejection recorded |
| C-06 | §4.1 | Complete immutable runtime BOM recorded |
| C-07 | §4.2 | TLS-only, full peer identity and no-downgrade transport profile recorded |
| C-08 | §4.3 | Full negative test and exact identity requirements recorded |
| C-09 | §4.4 | PG16/17 candidate-only; PG18 not in scope; PG15-and-earlier out of initial scope |
| C-10 | §4.5 | Primary-only, single bounded transaction, pre-query verification and rechecks recorded |
| C-11 | §5.1 | Stable per-query contract recorded |
| C-12 | §5.2 | Catalog/object coverage matrix recorded |
| C-13 | §5.3 | Prohibited SQL constructs and sequence mutation recorded |
| C-14 | §5.4 | Exact role restrictions and privilege dimensions recorded |
| C-15 | §5.5 | Identity capture, dependency inspection and post-collection privilege recheck recorded |
| C-16 | §5.6 | Deterministic pagination, bounds, counts and INDETERMINATE rules recorded |
| C-17 | §6.1 | Concurrent changes, partial artifacts and crash/replay/finalization controls recorded |
| C-18 | §6.2 | Watchdog, recovery and cleanup validation explicitly recorded |
| C-19 | §7 | 29U canonical evidence/approval index and review order reconciled by reference |
| C-20 | §8 | Ordered dependencies and signed distinct-person closure gate recorded |

**Reconciliation status:** all 20 audit items have an explicit location in this addendum. This is a documentation mapping result only. It does not assert that underlying technical controls exist, have been implemented, tested, evidenced, reviewed or approved. Any source conflict or ambiguity remains subject to owner/DBA/security resolution; this addendum does not override 29T, 29R or 29U.

## 10. Status, no-go and non-authorization boundary

- 30N remains the consolidated exit-gate report and its **NO-GO FOR EVIDENCE ACQUISITION** decision is unchanged.
- 30O remains the historical audit finding partial coverage at audit time; this 30P addendum records the subsequent documentation reconciliation.
- F01, F02 and F03 remain **OPEN**.
- All 29U evidence rows and approval rows remain in their existing OPEN / NOT AUTHORIZED states; no evidence is submitted or accepted by this stage.
- Owner/DBA/PKI decisions remain unresolved; candidates remain unidentified/unapproved; repository/custodian remain unselected/unappointed.
- No evidence acquisition, credentials, production connection/query, implementation, test execution, CI change, database change, migration, repair, role/grant change, merge or deployment is authorized.
- Existing `scripts/inspect-sql-migration-ledger.ts` test-only guard remains unchanged and must not be bypassed, weakened or repurposed.

**Final disposition: STAGE 30P DOCUMENTATION RECONCILIATION RECORDED; 30N NO-GO PRESERVED; F01/F02/F03 OPEN; NO TECHNICAL EVIDENCE, APPROVAL OR EXECUTION AUTHORITY IMPLIED.**
