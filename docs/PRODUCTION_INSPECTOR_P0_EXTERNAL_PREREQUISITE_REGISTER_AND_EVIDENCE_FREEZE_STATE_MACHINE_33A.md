# Stage 2AZ.3.33A — External Prerequisite Register, Exact RV-17/RV-19 Dependencies and Evidence Freeze State Machine

**Disposition: DOCUMENTARY MODEL COMPLETE; GRAPH REQUIRES INDEPENDENT REPRODUCTION; NO ADOPTION; NO AUTHORITY GRANTED.** This stage expands the Stage 32Z external-prerequisite gap into a stable register and typed dependency model. It does not change Stage 32N, close blockers/evidence/approvals/gates, authorize collection/testing, appoint a reviewer or alter 30N.

## 1. Source snapshot and precedence

The following sources were re-fetched from `work/wp-01-owner-isolation-stage-2ae` at `2026-12-13T17:41:50.448Z`. SHA values are content blob identities at retrieval, not last-change commits, signatures or proof of human authority.

| Source | Blob SHA | Governing use |
|---|---|---|
| `PRODUCTION_INSPECTOR_P0_REVIEWER_HANDOFF_GAP_DEPENDENCY_OWNERSHIP_AND_CLOSURE_CRITERIA_MATRIX_32N.md` | `6fad5932663e1608a9304f1f6868f191e3e93225` | Controlling RV-01–RV-22 requirements until competent-authority adoption |
| `PRODUCTION_INSPECTOR_P0_FULL_RV_DEPENDENCY_GRAPH_REPAIR_AND_APPROVAL_CROSSWALK_32Y.md` | `b3b73de7c9c71be13a3820b606d7979dcde41a34` | Proposed 35-node RV component model |
| `PRODUCTION_INSPECTOR_P0_INDEPENDENT_35_NODE_GRAPH_AND_STAGE_32N_PRESERVATION_AUDIT_32Z.md` | `670e4381b65c2f7b562b16b10632fd07d36fb08c` | Independent 35-node model audit and identified omissions |
| `PRODUCTION_INSPECTOR_CONSOLIDATED_EVIDENCE_AND_APPROVAL_DOSSIER.md` | `c3b75383a0245f5130fdac1b0050f7bd7fa7ed2f` | Canonical 18 evidence IDs and approval meanings |
| `PRODUCTION_INSPECTOR_P0_REVIEWER_HANDOFF_CLOSURE_EVIDENCE_RECORD_TEMPLATES_AND_VERIFICATION_CHECKLIST_32O.md` | `f65ea81152455ebc6f26c0a0a929dad252f3844b` | T-01–T-10 schemas and cross-register mapping |
| `PRODUCTION_INSPECTOR_IMPLEMENTATION_TRACEABILITY.md` | `09ec5df3b073487847af16d0569582a0eef58032` | Lineage and global status |

Authority hierarchy remains: normative design → detailed technical security contract → compatibility finding closure requirements → canonical dossier → Stage 32N matrix. Stages 32Y/32Z/33A are proposals and audit records; they cannot override the hierarchy. The blob snapshot supports reproducibility but not source authority/delegation.

## 2. Typed prerequisite vocabulary

Use these relationship types explicitly; never flatten them into an ambiguous “depends on”:

- **PREREQUISITE:** the upstream record must be accepted before the dependent record can be accepted.
- **SUPPORTS:** evidence contributes to a decision but does not itself authorize or close it.
- **DECIDES:** the named competent authority makes a separate decision; a template or technical artifact cannot substitute.
- **PRODUCES:** the role prepares an artifact; production does not equal acceptance.
- **REVIEWS:** an independent reviewer evaluates an immutable version; review is not approval.
- **FREEZES:** an authorized custodian freezes a source snapshot; freeze is not evidence acceptance.
- **INVALIDATES:** a change to an upstream dependency invalidates or supersedes downstream digest-bound states.
- **SEPARATE-GATE:** a decision must be separately granted; no transitive authorization is implied.

Every node has its own immutable ID, version, owner role, state, source/digest references, acceptance authority, decision time basis, supersession pointer and change triggers. Roles are unassigned role categories, not people.

## 3. External prerequisite node register

### 3.1 Blocker nodes B-01–B-14

| Node | Required closure record / evidence | Direct dependency and linked RV | Gate | Current state |
|---|---|---|---|---|
| B-01 | Owner-signed purpose, environment, boundaries, exclusions, risk and decision authority | RV-21 → RV-01/RV-04/RV-22 | P0 | OUTSTANDING |
| B-02 | F01 trust/revocation policy package; U-F01-01/02/06 | U-F01-01/02/06; A-U-02; RV-11/RV-13 | P2 | OUTSTANDING |
| B-03 | Exact-runtime F01 preflight/enforcement and negative-test evidence; U-F01-03/04/05, U-F02-04 | B-02/B-04/B-05; U-F01-03/04/05; A-U-02/A-U-03 | P3 | OUTSTANDING |
| B-04 | Immutable runtime, TLS and build identity; U-F02-01/02/03/04 | A-U-01/A-U-03; RV-11/RV-12/RV-13 | P1 | OUTSTANDING |
| B-05 | Exact PostgreSQL major/minor, support, topology and compatibility record; U-F02-01/03/04 | A-U-01; RV-11/RV-12/RV-13 | P1 | OUTSTANDING |
| B-06 | Exact SQL registry and transitive dependency/side-effect record; U-F03-01/02 | A-U-04; RV-11/RV-13 | P4 | OUTSTANDING |
| B-07 | Dedicated role, effective privilege and catalog visibility/completeness proof; U-F03-03/04/05/06 | B-06; A-U-05; RV-11/RV-13/RV-14 | P5 | OUTSTANDING |
| B-08 | Protected evidence repository readiness/controls record | RV-08; P6; repository control proof | P6 | OUTSTANDING |
| B-09 | Custodian/deputy appointment, separation, custody and continuity record | B-08; RV-09; P6 | P6 | OUTSTANDING |
| B-10 | Activity-specific collection/review runbook, exact permitted methods, stop/escalation and prohibited operations | RV-13/RV-16/RV-21/RV-22; B-12 | P8 | OUTSTANDING |
| B-11 | Operational readiness, incident, recovery, monitoring and staffing record | B-08/B-09; RV-08/RV-09/RV-16/RV-22 | P7 | OUTSTANDING |
| B-12 | Verified distinct-person identities, authority, delegation and exact-scope approvals | RV-01/RV-03/RV-04/RV-05/RV-14/RV-17/RV-18/RV-22 | P8 | OUTSTANDING |
| B-13 | Independent evidence review and formal finding-closure governance; U-ALL-01/U-ALL-02 | RV-17/RV-18/RV-19/RV-20; A-U-06/A-U-07 | P10 | OUTSTANDING |
| B-14 | Separate disposable-test authorization with exact disposable target, data, scope, operator, limits and expiry | RV-22; distinct from production authorization | P9 | NOT GRANTED |

B-01–B-14 are distinct closure records. One artifact may support multiple blockers only when each blocker’s acceptance criteria are independently satisfied and cross-referenced. A shared template does not merge the decisions.

### 3.2 Canonical evidence nodes U-*

| Node | Required evidence | Blocker / approval / gate | Acceptance boundary |
|---|---|---|---|
| U-F01-01 | Approved PKI/trust/revocation mechanism decision | B-02; A-U-02; P2 | Signed/versioned explicit CRL-only or specifically named supported alternative/additional mechanism; owner + DBA + PKI/security approvals same immutable policy digest |
| U-F01-02 | CRL lifecycle/freshness policy | B-02; A-U-02; P2 | Issuer coverage, distribution, freshness/max age, trusted time/skew, outage/fail-closed, rotation |
| U-F01-03 | Preconnection preflight specification | B-03; A-U-02; P3 | Ordering and failure-before-connection/credentials/query |
| U-F01-04 | Exact-runtime revocation configuration | B-03; A-U-02/A-U-03; P3 | Effective exact-stack CRL/revocation behavior, no fallback/cache ambiguity |
| U-F01-05 | CRL negative-test package | B-03; A-U-02/A-U-03; P3 | Full applicable 29R §3.4 mapping; test execution separately gated |
| U-F01-06 | Rotation/emergency response evidence | B-02/B-03; A-U-02/A-U-03; P2/P3 | Rotation, emergency revocation, session invalidation and fail-closed behavior |
| U-F02-01 | Runtime bill of materials | B-04/B-05; A-U-01/A-U-03; P1 | One immutable Node/driver/TLS/libpq/OpenSSL/OS/image identity |
| U-F02-02 | Dependency/build provenance | B-04; A-U-03; P1 | Lockfile, transitive dependencies, build inputs and lifecycle provenance |
| U-F02-03 | Connection adapter security review | B-04/B-05; A-U-01/A-U-03; P1 | Effective CA, chain, hostname/SNI, revocation and unsupported-option fail-closed behavior |
| U-F02-04 | TLS positive/negative test package | B-03/B-04/B-05; A-U-01/A-U-03; P1/P3 | Every result bound to exact runtime/build/configuration; tests separately gated |
| U-F03-01 | Exact SQL registry | B-06; A-U-04; P4 | Stable query IDs, exact SQL digests, output schema and version scope |
| U-F03-02 | Query dependency/side-effect review | B-06; A-U-04; P4 | Direct/transitive dependencies and proof no mutation |
| U-F03-03 | DBA role/grant manifest | B-07; A-U-05; P5 | Exact dedicated non-owner role, memberships, direct/effective grants, ownership, PUBLIC and elevated attributes |
| U-F03-04 | Query-to-privilege matrix | B-07; A-U-05; P5 | Each query/dependency mapped to effective privilege and visibility requirements |
| U-F03-05 | Catalog completeness tests | B-07; A-U-05; P5 | Version-bound catalog/object coverage; test execution separately gated |
| U-F03-06 | Visibility/completeness negative tests | B-07; A-U-05; P5 | Hidden/incomplete/unknown/truncated metadata yields INDETERMINATE/reject; no broad grants or sequence mutation |
| U-ALL-01 | Independent consolidated review | B-13; A-U-06; P10 | Independent review of frozen complete evidence package; not approval itself |
| U-ALL-02 | Formal finding closure record | B-13; A-U-07; P10 | Distinct competent closure decision after pre-decision disposition, independent review and domain decisions |

All 18 nodes remain OPEN. The U-* nodes are evidence records, not authority grants. For tests, the artifact may be specified or prepared only within the existing authorization boundaries; execution remains prohibited unless the separately applicable test authorization is granted.

### 3.3 Approval nodes A-U-01–A-U-09

| Node | Decision and required principals | Evidence binding | Gate / current state |
|---|---|---|---|
| A-U-01 | PostgreSQL support/update; owner + DBA, distinct natural persons | U-F02-01/03/04; exact server/topology/candidate identity | P1 / OPEN |
| A-U-02 | PKI/trust/revocation/time/rotation; PKI/security + DBA + owner, distinct approvers | U-F01-01–06 and exact-runtime U-F02-01/03; identical immutable policy digest | P2 / OPEN |
| A-U-03 | Runtime/driver/TLS/OpenSSL stack/update; runtime owner + independent security reviewer + DBA + owner; owner/DBA distinct | U-F02-01–04 and applicable F01 runtime evidence; single immutable BOM/build digest | P1/P3 / OPEN |
| A-U-04 | Exact SQL registry/dependencies; schema owner + DBA + independent security reviewer + owner | U-F03-01/02 and applicable completeness evidence; exact query/dependency digests | P4 / OPEN |
| A-U-05 | Dedicated role/effective privilege matrix; DBA + independent security reviewer + owner | U-F03-03–06; exact role/query/privilege matrix digest | P5 / OPEN |
| A-U-06 | Consolidated evidence package review; distinct competent authority | U-ALL-01, RV-17, frozen evidence manifest/snapshot | P10 / OPEN |
| A-U-07 | Formal F01/F02/F03 closure; distinct competent closure authority | U-ALL-02, RV-18, accepted domain criteria and risk dispositions | P10 / OPEN |
| A-U-08 | Future implementation proposal authorization | Separate proposal and explicit decision | NOT AUTHORIZED |
| A-U-09 | Production inspection authorization | Separate exact-scope production package and explicit decision | NOT AUTHORIZED |

Global rules: owner and DBA are distinct natural persons; security/reviewer independence is verified against relevant authors, implementers and grant authors; authority/delegation is independently verified; each required signer binds the same exact immutable payload digest; no role label or multiple account substitutes for a distinct person. A-U-06/A-U-07 do not imply A-U-08/A-U-09.

### 3.4 Roadmap gate nodes P0–P10

| Node | Required prerequisites and decision | Current state / hard boundary |
|---|---|---|
| P0 | B-01; RV-21; owner purpose/scope/risk and boundaries | NOT SATISFIED |
| P1 | B-04/B-05; U-F02-01–04 as applicable; A-U-01/A-U-03 | OPEN |
| P2 | B-02; U-F01-01/02/06; A-U-02 | OPEN |
| P3 | B-03; U-F01-03/04/05 and U-F02-04; A-U-02/A-U-03 | OPEN; test execution separately gated |
| P4 | B-06; U-F03-01/02; A-U-04 | OPEN |
| P5 | B-07; U-F03-03/04/05/06; A-U-05 | OPEN; test execution separately gated |
| P6 | B-08/B-09; RV-08/RV-09; repository/custody controls | BLOCKED |
| P7 | B-11; operational readiness evidence | NOT PREPARED |
| P8 | B-10/B-12; exact activity runbook and scope-specific approvals | NOT PREPARED |
| P9 | B-14; separate disposable-only test authorization | NOT GRANTED |
| P10 | B-13; U-ALL-01/U-ALL-02; RV-17–RV-20; A-U-06/A-U-07 | NOT PREPARED / NOT AUTHORIZED |

A gate state is not implied by a related evidence node being present. Each gate requires its own decision record and competent authority. P9 is not production authority; A-U-09 is not disposable-test authority.

## 4. Exact RV-17 and RV-19 prerequisite expansion

The following replaces ambiguous “RV-02–RV-16 as applicable” only in this proposal. It does not amend Stage 32N.

### 4.1 RV-19 / U-ALL-01 independent review

RV-19 requires, before independent review can be accepted:

1. RV-01 and RV-21: verified appointing authority and approved owner scope.
2. RV-02 and RV-03: independently verified competence and scope-specific independence/conflict disposition.
3. RV-04: approved separation-of-duties RACI and distinct-person map.
4. RV-05 and RV-06: effective signed appointment and verified reviewer identity/authority.
5. RV-07: executed confidentiality/data-handling undertaking.
6. RV-08 and RV-09: accepted protected repository and custodian/deputy/custody controls.
7. RV-10A/RV-10B and RV-11A/RV-11B: provenance manifest and complete canonical evidence package, with no unresolved missing/invalid item hidden.
8. RV-12A/RV-12B: preliminary crosswalk and final frozen snapshot bound to the exact manifest/package digests.
9. RV-13A/RV-13B: approved measurable criteria and reviewer-specific protocol.
10. RV-14: separate, verified, read-only, time-bounded, logged, least-privilege access decision; no production credentials/direct production connectivity.
11. RV-15: approved trusted-time/signature verification policy and verified artifact/approval timestamps.
12. RV-16A/RV-16B: approved report/escalation requirements and reviewer-specific reporting route.
13. B-01–B-13 dispositions as relevant to the exact evidence and review scope; all applicable U-* artifacts individually reconciled; A-U-01–A-U-05 prerequisites resolved for the findings in scope; P0–P8 prerequisite records in the status required by the approved governance sequence.
14. A valid, separately authorized review activity record under P8; review does not imply permission to test, query, connect to production, or perform remediation.

RV-19 output is U-ALL-01 and a signed T-09 report. It records every criterion as accepted, rejected, not demonstrated, not applicable only with explicit authority, or indeterminate; findings, exceptions, limitations, dissent and residual risk are explicit. The reviewer cannot approve their own appointment, own implementation, own grant changes or own evidence as independent evidence.

### 4.2 RV-17 / A-U-06 consolidated package decision

RV-17 follows RV-19, not vice versa. It requires:
- accepted U-ALL-01 report and signed T-09;
- accepted RV-10B/RV-11B/RV-12B frozen manifest/package/snapshot;
- RV-02–RV-16 individual prerequisite records as itemized in §4.1, each with its own status and evidence reference;
- RV-21 owner governance scope;
- A-U-01–A-U-05 decisions applicable to F01/F02/F03;
- B-01–B-13 dispositions relevant to the package and P0–P8 gate records in their required states;
- distinct A-U-06 authority and verified identity/delegation; A-U-06 signs exact evidence manifest, crosswalk snapshot, criteria, report and exception digests;
- P10 decision record separate from the technical report.

RV-17 produces the A-U-06 decision record. The independent reviewer produces U-ALL-01; the reviewer does not make the A-U-06 approval decision unless separately and validly authorized under a role arrangement that preserves independence and distinct-person rules. No conditional/partial A-U-06 result may be represented as complete acceptance.

### 4.3 RV-18 / RV-20 anti-cycle boundary

Preserve the Stage 32Y proposal split:
- RV-20A: pre-decision finding disposition package, after RV-17/RV-19 and completed remediation/independent verification records.
- RV-18: A-U-07 per-domain closure decision uses RV-20A and accepted RV-11/RV-13/RV-16/RV-17 prerequisites, not final U-ALL-02.
- RV-20B: final signed U-ALL-02 after RV-20A/RV-17/RV-18/RV-19.
- RV-20 parent: roll-up only after RV-20A and RV-20B are accepted.

No finding closure is inferred from a proposed schema.

## 5. Evidence lifecycle state machine and digest rules

### 5.1 Permitted states

| State | Meaning | Permitted transition |
|---|---|---|
| SPECIFIED | Requirement and schema defined; no artifact submitted | → SUBMITTED when actual artifact is received and registered |
| SUBMITTED | Artifact received; not yet validated | → PROVENANCE-VERIFIED or REJECTED |
| PROVENANCE-VERIFIED | Origin, source/version, digest, size, signature/time basis and custody checked | → SCOPE-VERIFIED or REJECTED |
| SCOPE-VERIFIED | Artifact matches exact finding, candidate, build, query, role, fixture and scope | → REVIEW-PENDING or REJECTED |
| REVIEW-PENDING | Independent criterion review assigned under valid authority | → ACCEPTED, REJECTED or INDETERMINATE |
| ACCEPTED | Criterion-level evidence accepted by competent acceptance authority | → SUPERSEDED or REVOKED only through controlled change |
| REJECTED | Evidence fails a criterion or integrity/scope rule | New version may be SUBMITTED; old version retained |
| INDETERMINATE | Completeness, visibility, trust, provenance or interpretation cannot be established | Remediation/new version; never treated as PASS |
| SUPERSEDED | A newer immutable version replaces this version | Terminal for current decision; retain lineage |
| REVOKED | Authority, source, key, signer, policy or artifact validity revoked | Terminal; invalidate dependent acceptance where applicable |

No state may skip provenance and scope verification. SUBMITTED is not accepted. An unavailable/hidden catalog, truncated output, missing test case, mismatched runtime or stale revocation data is INDETERMINATE or REJECTED, never PASS.

### 5.2 Manifest and snapshot sequence

1. **RV-10A schema freeze:** approve canonical ID namespace, digest algorithm, artifact metadata schema, source identity, trusted-time policy reference, signature policy and immutable storage reference. Schema version has its own digest.
2. **RV-11A expected inventory:** enumerate all 18 U-* items and all blocker-supporting records with expected artifact types, scope, producer role, acceptance authority and required tests. Missing/not-applicable/negative/contradictory states are explicit; no acceptance.
3. **RV-12A preliminary crosswalk:** bind source revisions, provisional evidence IDs, blocker/approval/gate references and source blob/commit identifiers. Mark PROVISIONAL; it cannot authorize handoff.
4. **RV-10B final manifest:** after each submitted artifact's provenance and scope checks, bind canonical ID, artifact digest, size, source/version, origin, acquisition/transform lineage, signer/signature, trusted timestamp, custody references, verification result and supersession pointer. The manifest does not hash itself; its canonical payload is serialized and signed externally, with detached signature and digest record.
5. **RV-11B final package:** reconcile every expected ID against RV-10B; no missing, duplicate, mismatched, expired, revoked, invalid, out-of-scope or unreviewed evidence may be marked accepted. The package digest binds the manifest digest and item dispositions.
6. **RV-12B final snapshot:** atomically bind RV-10B manifest digest, RV-11B package digest, RV-12A crosswalk digest, source snapshot, criteria version, reviewer identity/appointment, approval states, blocker/gate states, exclusions and unresolved findings. The snapshot cannot be used to generate the manifest/package it hashes.
7. **RV-19 review and RV-17 decision:** reviewer report and A-U-06 approval each bind exact RV-10B/RV-11B/RV-12B digests plus criteria/report versions. Any mismatch rejects the review/decision.
8. **RV-20A/RV-18/RV-20B:** pre-decision findings package, domain closure decision and final U-ALL-02 each bind the same exact upstream frozen snapshot and the prior component digest; parent RV-20 is a roll-up.

### 5.3 Invalidation and supersession matrix

| Change event | Mandatory effect |
|---|---|
| Any source blob/commit, normative requirement, criterion, scope, exclusion or test-matrix revision | Invalidate affected RV-12A/B, RV-13A/B and downstream review/approval/closure; rebuild source snapshot and reassess scope |
| Artifact bytes, metadata, origin, transformation, signature, trusted timestamp or custody change | New artifact version and digest; old version SUPERSEDED/REVOKED; rebuild RV-10B/RV-11B/RV-12B and downstream reviews |
| Runtime, driver, TLS/OpenSSL/libpq, OS/image, lockfile or build changes | Invalidate applicable U-F02 and dependent U-F01/U-F03 test results, A-U-01/A-U-03, RV-11B/RV-12B, RV-19/RV-17 and any downstream closure |
| PostgreSQL major/minor, topology, extension/catalog version or fixture change | Invalidate applicable U-F02/U-F03 scope evidence and A-U-01/A-U-04/A-U-05; rebuild relevant package and review |
| Trust root, CRL source, issuer, freshness, revocation mechanism, trusted-time or rotation policy change | Invalidate U-F01 and affected runtime evidence, A-U-02/A-U-03, RV-15, manifest/snapshot and dependent reviews |
| SQL text, query ID, dependency, role, membership, grant, ownership or effective privilege change | Invalidate U-F03-01–06 as applicable, A-U-04/A-U-05, RV-11B/RV-12B and dependent review/closure |
| Reviewer identity, authority, competence, independence, conflict or appointment change | Suspend/revoke access and affected appointment/review; redo RV-02/03/05/06/14 and independent review; no inherited acceptance |
| Custodian, deputy, repository control, key, storage location or access-policy change | Revalidate RV-08/09/14/15 and chain of custody; invalidate affected manifest/snapshot/receipts |
| Approval signer authority, delegation, signature, expiry or revocation changes | Revalidate signer and invalidate every decision bound to affected approval digest |
| Any finding disposition, remediation or residual-risk owner changes | Reopen affected finding; update RV-20A, repeat independent verification, redo RV-18/RV-20B as applicable |
| Gate status, stop condition, authorization scope or expiry changes | Immediately suspend affected activity; require a new separate gate/authorization decision before any continuation |

A change does not silently mutate an accepted artifact. It creates a new immutable version, links supersession/revocation, computes new digests and triggers a documented downstream impact review. Unaffected evidence may be retained only with a recorded impact rationale approved by the competent authority.

## 6. Explicit edge register: external nodes to RV nodes

Notation: `A → B` means A is a prerequisite of B. Edges below are proposal-level typed edges. They are not execution instructions.

### 6.1 Blocker and gate edges

- B-01 → P0, RV-01, RV-04, RV-21, RV-22.
- B-02 → U-F01-01/U-F01-02/U-F01-06, A-U-02, P2, RV-11, RV-13.
- B-03 → U-F01-03/U-F01-04/U-F01-05/U-F02-04, P3, RV-11, RV-13.
- B-04 → U-F02-01/U-F02-02/U-F02-03/U-F02-04, A-U-01/A-U-03, P1, RV-11/RV-12/RV-13.
- B-05 → U-F02-01/U-F02-03/U-F02-04, A-U-01, P1, RV-11/RV-12/RV-13.
- B-06 → U-F03-01/U-F03-02, A-U-04, P4, RV-11/RV-13.
- B-07 → U-F03-03/U-F03-04/U-F03-05/U-F03-06, A-U-05, P5, RV-11/RV-13/RV-14.
- B-08 → P6, RV-08; B-09 → P6, RV-09; P6 → RV-10A/RV-11A/RV-12A/RV-14.
- B-10 → P8, RV-13B/RV-16B/RV-22; B-11 → P7, RV-22; B-12 → P8, RV-01/RV-03/RV-04/RV-05/RV-14/RV-17/RV-18/RV-22.
- B-13 → P10, RV-17/RV-18/RV-19/RV-20; B-14 → P9, RV-22.
- P0 → P1–P8 as their own prerequisite decisions require; P1–P5 technical gates → RV-11B/RV-13A; P6 → RV-08/RV-09/RV-10A/RV-11A/RV-12A; P7 → RV-22; P8 → RV-14/RV-16B/RV-19 activity; P9 → only separately scoped disposable-test execution; P10 → RV-17/RV-18/RV-20 closure path.
- A-U-08 and A-U-09 remain separate authorization nodes. Neither is a prerequisite substitute for P9; P9 does not grant production access.

### 6.2 Evidence and approval edges

- U-F01-01/02/06 → A-U-02; U-F01-03/04/05 + U-F02-04 → A-U-02/A-U-03 as applicable.
- U-F02-01/03/04 → A-U-01; U-F02-01–04 → A-U-03.
- U-F03-01/02 → A-U-04; U-F03-03–06 → A-U-05.
- U-ALL-01 → A-U-06; U-ALL-02 plus RV-20A/RV-18/RV-19 → A-U-07.
- A-U-01–A-U-05 (as applicable) → accepted technical evidence/package state RV-11B/RV-12B; U-* items cannot be considered accepted solely because approval exists.
- RV-19 → U-ALL-01 → RV-17/A-U-06. RV-17/A-U-06 → RV-20A. RV-20A → RV-18/A-U-07. RV-18 + RV-19 + RV-20A → RV-20B/U-ALL-02. RV-20A + RV-20B → parent RV-20.
- RV-01/RV-04/RV-21 → RV-05S; RV-05S → RV-02/RV-03; RV-02/RV-03/RV-04/RV-13A/RV-16A → RV-05; RV-05/RV-06/RV-07/RV-08/RV-09/RV-12B + separate access decision → RV-14.

### 6.3 RV-17/RV-19 exact edges and non-circular ordering

- RV-01/RV-21 → RV-02/RV-03/RV-04/RV-05S.
- RV-02/RV-03/RV-04/RV-13A/RV-16A → RV-05; RV-05 → RV-06/RV-07; RV-07/RV-08 → RV-14.
- RV-08/RV-09/RV-15 → RV-10A; RV-08/RV-09 → RV-11A; RV-10A/RV-11A/RV-15 → RV-12A.
- RV-10A/RV-11A/RV-12A/RV-15 → RV-10B; RV-10B/RV-11A → RV-11B; RV-10B/RV-11B/RV-12A → RV-12B.
- RV-01/RV-04/RV-11B/RV-21 → RV-13A; RV-01/RV-04/RV-13A → RV-16A; RV-05/RV-06/RV-13A/RV-16A → RV-16B; RV-05/RV-12B/RV-13A/RV-16B → RV-13B.
- RV-05/RV-06/RV-07/RV-08/RV-09/RV-12B + distinct access decision → RV-14; RV-08/RV-09 + approved trust/time policy → RV-15.
- RV-02/RV-03/RV-04/RV-05/RV-06/RV-07/RV-08/RV-09/RV-10B/RV-11B/RV-12B/RV-13B/RV-14/RV-15/RV-16B/RV-21 + B-01–B-13 applicable dispositions + P0–P8 prerequisite decisions → RV-19.
- RV-19 → U-ALL-01 → RV-17; RV-17 → A-U-06 decision; RV-17/A-U-06 → RV-20A.
- RV-20A + RV-11B/RV-13B/RV-16B/RV-17 + applicable technical blocker dispositions → RV-18; RV-18 → A-U-07; RV-20A/RV-18/RV-19 → RV-20B/U-ALL-02; RV-20A/RV-20B → RV-20 parent.
- RV-22 requires RV-01–RV-21 as applicable, B-01–B-14 dispositions, P0–P10 separate decision records, A-U-08/A-U-09 as separate scope-specific authorization only where the proposed action requires them. RV-22 cannot itself grant A-U-08/A-U-09 or P9.

The edge model deliberately treats RV-19 (independent review) as the producer of U-ALL-01 and RV-17 as the separate A-U-06 decision. This avoids a false loop in which approval is required before the review report that supports approval. RV-20A/RV-20B preserve the separate pre-decision and final closure events.

## 7. Proposed graph completeness and validation boundary

The external register contains 14 blocker nodes, 18 evidence nodes, 9 approval nodes, 11 gate nodes and the 35 RV parent/component nodes (87 named nodes before any subordinate source, criterion, test-case, person/authority, artifact-version or signature nodes). A full edge-accurate graph must add those subordinate objects where the exact criterion requires them; this 87-node register is a stable top-level control model, not a claim that every artifact/test/identity is already enumerated.

No topological-pass claim is made in this stage. The RV component proposal and external edges must be assembled and independently checked for:
- unique node IDs and declared node types;
- all edge endpoints present;
- explicit edge direction and type;
- no cycles, including RV-17/RV-19/U-ALL-01 and RV-18/RV-20/U-ALL-02;
- no hidden “as applicable” dependency without a finite cross-reference;
- all B/U/A/P/RV mappings bidirectional and reconciled;
- no path from a documentation node, evidence submission, or review output that implies P9, A-U-08 or A-U-09 authorization;
- invalidation edges propagate to every dependent manifest, snapshot, review, approval and closure record.

## 8. Status preservation and prohibited actions

- Stage 32N remains the controlling RV-01–RV-22 matrix; this proposal is not adopted.
- B-01–B-14 remain outstanding.
- All 18 canonical evidence IDs remain OPEN.
- A-U-01–A-U-07 remain OPEN; A-U-08/A-U-09 remain NOT AUTHORIZED.
- P0 NOT SATISFIED; P9/B-14 NOT GRANTED; P7 NOT PREPARED; P8 NOT PREPARED; P10 NOT PREPARED / NOT AUTHORIZED.
- 30L A-01 NOT PREPARED; 30L A-04 BLOCKED — F02 OPEN.
- 30N remains FAIL / NO-GO.
- T-01–T-10 remain blank. This stage defines schemas/relationships only; it does not fill records.
- No reviewer appointment, identity verification, access, handoff, evidence acquisition, evidence acceptance, test execution, script/build/query, credential use, production access, production inspection, implementation, CI/database change, migration, merge or deployment is authorized or performed.
- Preserve `NODE_ENV=test` and the disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`; never weaken or bypass them.

## 9. Next stage

**Stage 2AZ.3.33B — Independent 87-Node/Typed-Edge Graph Reconstruction, Cross-Register Bidirectional Coverage Audit and State-Machine Transition Verification.**

Independently enumerate the 87 top-level nodes, extract every proposed edge, check cycle-free ordering, validate exact RV-17/RV-19 edges, verify all blocker/evidence/approval/gate crosswalks in both directions, and test every invalidation transition against downstream manifest/snapshot/review/approval nodes. If any node/edge or status is ambiguous, report FAIL/PARTIAL and repair the proposal before authority submission. Do not adopt Stage 32N amendment or change 30N.

**STAGE 2AZ.3.33A COMPLETE — 87 TOP-LEVEL CONTROL NODES REGISTERED (35 RV + 14 B + 18 U + 9 A-U + 11 P); RV-17/RV-19 PREREQUISITES EXPLICITLY EXPANDED; RV-20A/RV-20B ANTI-CYCLE BOUNDARY RETAINED; EVIDENCE STATE MACHINE AND INVALIDATION RULES DEFINED; GRAPH NOT YET INDEPENDENTLY VALIDATED; NOT ADOPTED; ALL GOVERNING STATUSES UNCHANGED; 30N FAIL / NO-GO REMAINS ACTIVE.**
