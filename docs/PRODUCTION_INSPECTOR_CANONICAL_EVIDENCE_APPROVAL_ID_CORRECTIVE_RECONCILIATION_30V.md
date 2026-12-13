# Production Read-Only Inspector — Canonical Evidence and Approval ID Corrective Reconciliation

Stage: **2AZ.3.30V — DOCUMENTATION-ONLY CORRECTIVE ADDENDUM**
Repository branch: `work/wp-01-owner-isolation-stage-2ae`
Canonical authority: `docs/PRODUCTION_INSPECTOR_CONSOLIDATED_EVIDENCE_AND_APPROVAL_DOSSIER.md` (29U)
Related records: 29T closure requirements; 29R PostgreSQL/TLS compatibility design; 30N evidence-acquisition exit-gate report; 30T documentation-to-evidence handoff; 30U handoff completeness audit.
Disposition: **CANONICAL ID MAPPINGS RESTATED; 30T/30U PRESERVED AS HISTORICAL RECORDS; 29U UNCHANGED AND AUTHORITATIVE; 30N NO-GO UNCHANGED; F01/F02/F03 OPEN; NO EVIDENCE OR EXECUTION AUTHORIZED.**

## 1. Purpose and authority

This additive corrective reconciliation resolves findings 30U-A01 and 30U-A02 by restating the canonical 29U evidence and approval register mappings exactly. It provides a reliable lookup for the existing 30T handoff without editing that historical handoff or altering 29U.

The ID titles and minimum-content statements below reproduce the controlling 29U index. References to 29R §3.4 and 29T provide subordinate technical detail; they do not change the canonical ID definitions. The 29U dossier remains the sole canonical evidence/approval register. In any conflict, 29U controls until amended through its own authorized governance process.

This document is a repository documentation artifact, not human security/PKI/DBA approval, technical evidence, evidence acceptance, finding closure, readiness certification or activity authorization.

## 2. Corrective disposition of 30U findings

- **30U-A01 — F01 evidence ID misalignment:** corrected in this addendum. U-F01-03 is the pre-connection preflight specification; U-F01-04 is the exact-runtime revocation configuration. U-F01-05 remains the CRL negative-test package; U-F01-06 remains rotation/emergency response evidence including existing session and authorization invalidation.
- **30U-A02 — approval ID mapping:** corrected by restoring the exact A-U-01–A-U-09 decisions and approver roles. General owner-scope, custody and activity/runbook requirements remain separate 30N/30L prerequisites and are not substituted for 29U approval IDs.
- **30U-A03 — F02/F03 and consolidated mapping:** canonical definitions and detailed test-matrix bindings are retained below.

## 3. Canonical evidence index — exact 29U mapping

All evidence rows remain **OPEN**. Add evidence IDs/digests only when actual artifacts are submitted and verified. The following artifact names and minimum content are the canonical 29U definitions.

| Evidence ID | Finding | Required artifact | Canonical minimum content / binding | State |
|---|---|---|---|---|
| U-F01-01 | F01 | Approved PKI, trust and revocation-mechanism decision | Issuer hierarchy, trust roots, approved source, versions/digests; explicit signed/versioned choice of CRL-only or a specifically named additional/alternative mechanism; supported-stack evidence, policy scope, freshness/outage/fail-closed semantics, owner + DBA + PKI/security approval | OPEN |
| U-F01-02 | F01 | CRL lifecycle/freshness policy | Distribution, issuer coverage, max age, trusted time, skew, rotation and emergency revocation | OPEN |
| U-F01-03 | F01/F02 | Pre-connection preflight specification | Ordering proof; path/permissions/parse/signature/issuer/time checks before connection or credentials | OPEN |
| U-F01-04 | F01/F02 | Exact-runtime revocation configuration | Actual TLS component, effective CRL loading/enforcement, no fallback/cache ambiguity | OPEN |
| U-F01-05 | F01 | CRL negative-test package | Complete test-ID mapping to 29R §3.4: chain, hostname, SAN, validity interval, wrong trust root, revoked leaf and (where supported) intermediate, missing/stale/expired/malformed/wrong-issuer/unreadable CRL, CRL directory indexing/rehash, trust-root and server-certificate rotation, DNS/endpoint mismatch, TLS disabled, GSS preference, runtime/build/config mismatch; rejection before credentials/query | OPEN |
| U-F01-06 | F01 | Rotation/emergency response evidence | Existing session and authorization invalidation behavior; controlled tests | OPEN |
| U-F02-01 | F02 | Runtime bill of materials | Node, driver, TLS component, libpq if applicable, OpenSSL, OS/image, versions and digests | OPEN |
| U-F02-02 | F02 | Dependency/build provenance | Lockfile, transitive graph, build inputs, lifecycle scripts, immutable build identity | OPEN |
| U-F02-03 | F02 | Connection adapter security review | Effective CA, chain, hostname/SNI and revocation settings; unsupported-option fail-closed behavior | OPEN |
| U-F02-04 | F02 | TLS positive/negative test package | Complete test-ID mapping to 29R §3.4, including valid chain/hostname/SAN, validity interval, wrong trust root, revoked leaf/intermediate where supported, CRL source and directory handling, rotations, DNS/endpoint mismatch, TLS disabled, GSS preference, ignored/unsupported option, negotiated transport, and exact driver/libpq/OpenSSL/runtime/configuration mismatch; every result bound to exact build identity | OPEN |
| U-F03-01 | F03 | Exact SQL registry | Fixed SQL, IDs, digests, dependencies, output schema and per-version support | OPEN |
| U-F03-02 | F03 | Query dependency/side-effect review | Relations, views, functions, operators, types, extension/user-defined code and no hidden mutation | OPEN |
| U-F03-03 | F03 | DBA role/grant manifest | Exact dedicated non-owner role; CONNECT; schema USAGE/CREATE; table SELECT and all write privileges; sequence privileges; routine EXECUTE; direct/inherited memberships and admin options; ownership; PUBLIC grants; superuser and all elevated role attributes; exact PostgreSQL version and effective-grant evidence | OPEN |
| U-F03-04 | F03 | Query-to-privilege matrix | For every stable query ID and dependency: CONNECT; schema USAGE/CREATE; table SELECT and write privileges; sequence privileges; routine EXECUTE; role membership/admin options; ownership; PUBLIC grants; elevated attributes; effective privilege calculation, catalog visibility assumptions, exact role and PostgreSQL version | OPEN |
| U-F03-05 | F03 | Catalog completeness test package | Per-version fixtures and stable test IDs for partitioned objects, inheritance, ordinary/generated/dropped/identity columns, indexes, constraints, sequences, sequence ownership/dependencies, schemas, ownership and unrecognized catalog/object kinds; verify exact result shape and completeness | OPEN |
| U-F03-06 | F03 | Visibility and completeness negative tests | Hidden metadata, denied access, incomplete role visibility, unknown object/dependency, truncation, missing/duplicate pagination pages, row-count mismatch and hash drift => INDETERMINATE/reject. Prove no sequence mutation: prohibit nextval(), setval() and equivalent mutating sequence operations; no broad privilege grants to force visibility | OPEN |
| U-ALL-01 | All | Independent consolidated review | Scope, digests, completeness, dependencies, findings and unresolved risks | OPEN |
| U-ALL-02 | All | Formal finding closure record | Each criterion accepted, exceptions justified, distinct approvers signed | OPEN |

### 3.1 Canonical test-matrix binding

U-F01-05 and U-F02-04 are subordinate to, and must map every applicable case in, 29R §3.4 (TLS test fixtures). The evidence register is an index, not a narrowed replacement test plan.

Each test record must carry a stable test ID, case/expected result, exact PostgreSQL version and fixture, exact Node/driver/TLS/libpq/OpenSSL build identity as applicable, configuration and artifact digests, execution timestamp/trusted-time basis, result, reviewer and disposition. The 29U restriction to local disposable CA/server certificates and isolated local/CI PostgreSQL services remains controlling; no production credentials, certificates or endpoints may be used.

U-F03-05/U-F03-06 must map all applicable catalog and privilege cases in 29T/29R, including partitioning, inheritance, ordinary/generated/dropped/identity columns, indexes, constraints, sequences and ownership/dependencies, unrecognized catalog shapes, role visibility, pagination and completeness. Query/dependency review must prohibit nextval(), setval() and equivalent sequence mutation. Hidden or incomplete metadata is INDETERMINATE; broadening grants to force visibility is not an acceptable test fix.

## 4. Canonical approval register — exact 29U mapping

Approval IDs and states below are exactly as defined in 29U. No person is named or appointed by this addendum.

| Approval ID | Canonical decision | Required approver role(s) | Distinct-person check | State |
|---|---|---|---|---|
| A-U-01 | PostgreSQL major/minor support and update policy | Owner + DBA | Record actual people; distinct where required | OPEN |
| A-U-02 | Trust-root, revocation-mechanism choice, CRL source, freshness/time and rotation policy | PKI/security authority + DBA + owner; explicit signed/versioned CRL-only or named supported alternative/additional mechanism decision | Distinct approvers; bind same canonical policy digest | OPEN |
| A-U-03 | Node/driver/TLS/OpenSSL stack and update policy | Runtime owner + security reviewer + DBA + owner | Reviewer independent of implementer | OPEN |
| A-U-04 | Exact SQL registry and dependency scope | Schema owner + DBA + security reviewer + owner | Reviewer independent of authors | OPEN |
| A-U-05 | Dedicated role and effective privilege matrix | DBA + security reviewer + owner | Reviewer independent of grant author | OPEN |
| A-U-06 | Consolidated evidence package | Independent human security reviewer | Reviewer independent of implementers/authors | OPEN |
| A-U-07 | Formal closure of F01/F02/F03 | Required finding authorities + owner | Apply distinct-person rules | OPEN |
| A-U-08 | Future implementation proposal | Owner, separate explicit decision | Not implied by dossier | NOT AUTHORIZED |
| A-U-09 | Any production inspection | Owner + DBA, exact target and time window | Separate authorization | NOT AUTHORIZED |

For every approval, 29U requires a normalized record containing approval ID; decision/control; named natural-person approver; verified organizational role and authority; identity-verification method/reference held in protected storage; exact scope and canonical payload/evidence digest; decision and rationale; timestamp with trusted-time basis; conditions, expiry and revocation/supersession status; signed-artifact evidence ID and digest; and distinct-person/separation-of-duties check.

For production inspection, owner and DBA approver must be distinct natural persons. Operator and independent run reviewer must also be distinct. Implementers cannot independently approve their own implementation; reviewers must be independent of authors/implementers for reviewed work. Any role substitution requires documented authority delegation before approval. Owner and DBA approvals bind the same canonical payload digest; any scope change invalidates prior approval and requires a new record. Signed approvals and identity-verification material belong only in protected storage; no signatures, identity documents, credentials or secrets in this repository.

## 5. Separate prerequisite categories from 29U approval IDs

The following are material 30N/30L readiness blockers and must remain visible, but **are not substitutes or aliases for A-U-01 through A-U-07**:

1. Owner purpose, scope, environment, exclusions, risk ownership and activity window.
2. Candidate identification and exact technical identity for PKI/trust/revocation, runtime/build/TLS, PostgreSQL topology/version, SQL registry, inspector role, evidence repository and trusted time.
3. Protected evidence repository, data location, encryption/key management, access controls, immutable audit, backup/restore, retention/legal hold/deletion, export/exit and named custodian/deputy.
4. Activity-specific runbook, operator, independent run reviewer, source/target, method, bounds, timeout, stop/abort, incident handling, cleanup and exact window.
5. Separate written authorization for each disposable test or evidence-acquisition activity.
6. Operational readiness and recovery proof.
7. A future documentary reconsideration of the 30N NO-GO gate.

These prerequisites must be tracked under their own 30N/30L decision and activity records. Their existence does not imply that the corresponding canonical 29U approval has been obtained.

## 6. Cross-finding order and acceptance boundaries

Preserve the dependency order:
1. Owner scope/risk and exact candidate scope are established under the relevant 30N/30L prerequisite records.
2. A-U-01 governs PostgreSQL major/minor support and update policy.
3. A-U-03 governs the Node/driver/TLS/OpenSSL stack and update policy; exact immutable runtime identity must be known before F01 enforcement can be demonstrated.
4. A-U-02 governs trust-root/revocation mechanism, CRL source, freshness/time and rotation policy; F01 enforcement must be proven through the exact F02 stack.
5. A-U-04 governs exact SQL registry/dependency scope; A-U-05 governs the dedicated role/effective privilege matrix.
6. Evidence packages are acquired only after separate activity-specific authorization; each canonical evidence row remains OPEN until actual submission and verification.
7. A-U-06 independent consolidated evidence review precedes A-U-07 formal finding closure under the dossier's distinct-person and evidence-acceptance rules.
8. A-U-08 implementation proposal and A-U-09 production inspection remain separate explicit decisions; neither is implied by documentation completion, evidence submission or acceptance.

Evidence submission is not acceptance; acceptance is not finding closure. No blank field, commit, CI result, prior stage approval or AI-generated document constitutes approval.

## 7. Reconciliation with 30T and 30U

- 30T remains unchanged as the historical handoff, including its useful high-level dependency and prerequisite inventory.
- 30U remains unchanged as the audit record identifying the mapping defects.
- This 30V addendum supplies the exact canonical crosswalk. For any evidence/approval ID references in 30T that conflict with the tables in this addendum, use the canonical 29U mapping reproduced here.
- Owner scope, repository/custody, operational readiness and activity/runbook requirements in 30T remain valid separate 30N/30L prerequisites; they are not reassigned to 29U approval IDs.
- 29U itself is not modified.

## 8. State and non-authorization

Canonical states remain:
- U-F01-01–U-F01-06: **OPEN**.
- U-F02-01–U-F02-04: **OPEN**.
- U-F03-01–U-F03-06: **OPEN**.
- U-ALL-01 and U-ALL-02: **OPEN**.
- A-U-01–A-U-07: **OPEN**.
- A-U-08 and A-U-09: **NOT AUTHORIZED**.
- F01/F02/F03: **OPEN**.
- 30N evidence-acquisition gate: **NO-GO**.

No evidence was acquired, created, submitted or accepted. No approval was granted. No person, candidate, policy, runtime, PostgreSQL minor, SQL query, role, custodian, operator, reviewer, repository, source, target, method or window was selected or appointed by this addendum. No lifecycle script, build hook, database query or test was run. No credentials were provisioned. No production endpoint, certificate or data was accessed. No implementation, CI/database change, migration, role/grant change, merge or deployment occurred or is authorized.

**Final disposition: STAGE 30V CANONICAL EVIDENCE/APPROVAL ID CORRECTIVE RECONCILIATION RECORDED; 30U-A01/A02/A03 ADDRESSED BY EXACT 29U CROSSWALK; 29U UNCHANGED AND AUTHORITATIVE; 30T/30U PRESERVED; 30N NO-GO UNCHANGED; F01/F02/F03 OPEN; ALL EVIDENCE ROWS OPEN; A-U-01–A-U-07 OPEN; A-U-08/A-U-09 NOT AUTHORIZED; NO EVIDENCE ACQUISITION, TESTING, IMPLEMENTATION OR PRODUCTION ACTIVITY AUTHORIZED.**
