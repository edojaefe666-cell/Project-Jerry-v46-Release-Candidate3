# Stage 2AZ.3.32U — P0 Dependency-Cycle Resolution, Canonical U-F01-01/A-U-02 Semantics Reconciliation and Approval-Specific Decision Profile Design

Status: documentary design/correction only. No canonical register, approval, evidence status or authority is changed. This stage defines a non-circular proposed sequence and record schemas; it does not instantiate or approve them.

## 1. Stage 32T finding disposition

- 32T-F01: addressed at design level by splitting the criteria/protocol baseline from the reviewer-specific reporting/escalation implementation, with separate versioned records and a one-way dependency sequence.
- 32T-F02: corrected by restoring U-F01-01's canonical meaning as the approved PKI/trust/revocation mechanism decision. Any unapproved proposal is a non-canonical working proposal reference and cannot be represented as U-F01-01.
- 32T-F03: addressed by five approval-specific decision profiles below.
- 32T-F04: addressed by explicit source-of-truth precedence and versioned reconciliation rules.

These are design-level corrections only. Actual Stage 32T findings remain recorded as historical audit observations until an authorized governance process updates the controlling finding register.

## 2. RV-13 / RV-16 dependency-cycle resolution

Stage 32N's RV-13 and RV-16 descriptions both refer to the other, creating a cycle if treated as indivisible single-stage prerequisites. Do not delete either requirement. Split each into baseline and reviewer-specific components, all retained under their parent RV identifiers:

| Sequence | Record component | Parent gap | Prerequisite | Purpose / boundary |
|---|---|---|---|---|
| 1 | CRP-B0 — baseline review criteria and protocol specification | RV-13 | Owner scope and competent technical/owner authority prerequisites (RV-21, RV-01/RV-04 as applicable) | Establish versioned measurable criteria, evidence sufficiency/rejection rules, review method, severity model and decision authority before reviewer appointment. Does not depend on a reviewer-specific report template. |
| 2 | RTE-B0 — baseline reporting/escalation requirements | RV-16 | CRP-B0 | Defines required report sections, finding fields, dissent, escalation route, response rights and signature requirements as a requirements specification. It is not the final reviewer-specific report template. |
| 3 | RV-02/RV-03 assessments and RV-05 appointment | RV-02/RV-03/RV-05 | RV-01, RV-04, CRP-B0; exact scope and candidate-specific evidence | Reviewer competence/independence and appointment are evaluated against the approved baseline criteria. A-U-06 is downstream, never a competence prerequisite. |
| 4 | RTE-R1 — reviewer-specific report/escalation implementation | RV-16 | CRP-B0, RTE-B0, effective RV-05 appointment and reviewer scope | Instantiates the report template, contacts/escalation routing, response workflow and signature mechanics for the appointed reviewer and exact review scope. |
| 5 | CRP-R1 — reviewer-specific protocol conformance confirmation | RV-13 | CRP-B0, RTE-R1, appointed reviewer/scope and evidence manifest baseline | Confirms that the concrete review protocol and report route align with the approved baseline; any changes return for competent approval. |
| 6 | Formal evidence review and downstream decisions | RV-17–RV-20 / A-U-06/A-U-07/U-ALL-01/U-ALL-02 | Completed upstream prerequisites and separately authorized access/handoff | Review and closure decisions remain downstream and separate. |

**Cycle rule:** CRP-B0 and RTE-B0 are baseline specifications; neither depends on a completed reviewer-specific report route. RTE-R1 depends on CRP-B0/RTE-B0 and appointment. CRP-R1 depends on RTE-R1. No edge points backward from the baseline records to reviewer-specific outputs.

**Status rule:** RV-13 and RV-16 remain NOT PREPARED in their controlling register until their complete required parent-gap criteria are met. Component labels do not create new canonical evidence IDs, close either gap or change the Stage 32N source matrix. The competent authority must approve the component decomposition before adoption.

## 3. Canonical U-F01-01 / A-U-02 semantics

Restore and preserve the canonical evidence definition:

**U-F01-01 — approved PKI/trust/revocation mechanism decision.**

- U-F01-01 is the version-bound approved decision artifact, not a draft proposal.
- A-U-02 is the corresponding canonical approval gate/authority decision for the trust root, revocation/CRL source, freshness, time and rotation policy.
- Where governance defines U-F01-01 as the evidence artifact produced by A-U-02, the same signed decision instrument may satisfy both references, provided it contains the complete U-F01-01 evidence content and explicitly records the A-U-02 decision ID, scope, authority, criteria, signature, trusted time, conditions, expiry and revocation/supersession terms.
- Do not invent a second approval decision output or treat a proposal as approved evidence.
- Any pre-decision working proposal must use a clearly non-canonical working reference, e.g. `WORKING-PROPOSAL-F01-TRUST-01`. This is not a canonical evidence ID, is not part of the 18-item register and cannot close U-F01-01.
- If a competent authority later decides that a separate proposal evidence ID is required, the canonical evidence register and crosswalk must be formally versioned and approved before use.

U-F01-01 remains OPEN and A-U-02 remains OPEN. This document corrects the Stage 32S editorial reclassification; it does not approve the PKI mechanism or change any register.

## 4. Approval-specific A-U-01–A-U-05 decision profiles

Each profile inherits the common decision-record fields: unique record ID/version; exact scope/environment/exclusions; competent authority and delegation proof; proposer/preparer; conflict and separation-of-duties check; criteria/policy version; exact evidence IDs and immutable artifact versions/digests; criterion-by-criterion findings; decision value (APPROVE/REJECT/DEFER/CONDITIONAL); rationale; exceptions/conditions; effective/expiry/review time; trusted-time/signature verification; revocation/supersession; and register update reference.

### A-U-01 — PostgreSQL major/minor support and update policy
Mandatory decision content:
- Explicit supported and excluded PostgreSQL major/minor versions and lifecycle/end-of-support policy.
- Supported topology and source/target role assumptions; compatibility and upgrade/update policy.
- Vendor/community support basis, patch/security update cadence, emergency update and deprecation criteria.
- Evidence inputs: U-F02-01 runtime bill of materials, U-F02-03 adapter security review, U-F02-04 TLS positive/negative test package, plus authoritative version/topology attestations as applicable.
- Per-version decision: supported / conditionally supported / unsupported, with rationale, constraints and expiry/review trigger.
A-U-01 remains OPEN.

### A-U-02 — trust root, revocation, CRL source/freshness/time/rotation policy
Mandatory decision content:
- Approved trust roots/issuers and trust-anchor lifecycle; revocation mechanism and authoritative source.
- CRL/OCSP selection where applicable, source authenticity, freshness/maximum age, next-update behavior, time source/tolerance, fail-closed behavior and outage handling.
- Rotation, emergency revocation, compromise response, rollback prohibition/controls and audit requirements.
- Evidence inputs: U-F01-01 as the resulting approved mechanism decision artifact; U-F01-02 CRL lifecycle/freshness policy; U-F01-03 preconnection preflight specification; U-F01-06 rotation/emergency response evidence, with exact versioned references.
- Decision must state exact supported environments, policy versions, residual exceptions and review/expiry.
A-U-02 remains OPEN; U-F01-01 remains OPEN.

### A-U-03 — Node/driver/TLS/OpenSSL stack and update policy
Mandatory decision content:
- Exact Node.js runtime, database driver, TLS library/provider, OpenSSL build/configuration and relevant OS/container/image identities.
- Supported combinations, compatibility matrix, patch cadence, vulnerability response, minimum versions, retirement and rollback controls.
- Evidence inputs: U-F02-01 bill of materials, U-F02-02 dependency/build provenance, U-F02-03 adapter security review, U-F02-04 TLS test package, plus U-F01-04 exact-runtime revocation configuration and U-F01-05 CRL negative-test package where relevant.
- Explicitly distinguish approved policy from test evidence and identify any combination not evaluated.
A-U-03 remains OPEN.

### A-U-04 — exact SQL registry and dependency scope
Mandatory decision content:
- Immutable registry of allowed SQL statements/IDs/digests, source location/version and parameter/output schema.
- Direct and transitive query dependencies, catalog access, side-effect classification, transaction/timeout/resource behavior and compatibility boundaries.
- Change-control, review and reapproval triggers for any SQL text, dependency, output schema or database-version change.
- Evidence inputs: U-F03-01 exact SQL registry and U-F03-02 query dependency/side-effect review.
- Explicit exclusion of unregistered/ad hoc SQL and production execution authorization.
A-U-04 remains OPEN.

### A-U-05 — dedicated role and effective privilege matrix
Mandatory decision content:
- Exact dedicated role identity/type, login/use restrictions, inheritance, memberships, grants, ownership, default privileges and object-level privileges.
- Role-to-query and query-to-privilege mapping, catalog visibility, completeness assumptions, denied privileges and negative-case expectations.
- Separation from owner/superuser/production credentials; no implicit elevation or role chaining outside approved scope.
- Evidence inputs: U-F03-03 DBA role/grant manifest, U-F03-04 query-to-privilege matrix, U-F03-05 catalog completeness tests, U-F03-06 visibility/completeness negative tests.
- State whether evidence is design-only or separately authorized test evidence; do not imply test execution.
A-U-05 remains OPEN.

The five profiles are schemas, not approvals. They do not create authority, satisfy the evidence inputs, permit testing, or change A-U-01–A-U-05 statuses.

## 5. Source-of-truth precedence and versioned reconciliation

| Information domain | Controlling source | Use of historical/documentary summaries |
|---|---|---|
| Canonical evidence IDs, names, required artifacts and status | Current canonical evidence register / authorized revision | Stage 32M/32S/32T summaries cannot rename or reclassify an ID |
| Blocker IDs and status | Current canonical B-01–B-14 register | Roadmap and audit prose are derivative only |
| Approval IDs, subject, authority and status | Current canonical A-U-01–A-U-09 register | Templates and profile schemas cannot approve or redefine them |
| Roadmap gate state and no-go | Current authoritative P0–P10 and 30N gate record | No stage report or checklist can self-clear a gate |
| Reviewer/handoff gap definition and per-RV status | Current authorized RV register; absent a newer authorized revision, Stage 32M is the dated baseline and Stage 32N supplies dependency/closure criteria | Stage 32M status snapshot is historical, not an override of other registers |
| Cross-register relationships | Latest approved, version-bound crosswalk, subject to each source register above | A crosswalk cannot change the source register's meaning or status |
| Template field/schema design | Latest approved template/schema revision | Templates are blank instruments, not evidence or authority |

Reconciliation rules:
1. Record source path, exact commit/blob, retrieval date/time and version for every status snapshot.
2. Never derive a canonical status from narrative summaries when a current controlling register is available.
3. If sources conflict, preserve both values, mark the affected mapping CONFLICT / UNRESOLVED, identify the authority needed to reconcile, and do not choose the more permissive state.
4. A historical Stage 32M RV status is retained as historical evidence only; current blocker/evidence/approval/gate registers control their respective domains.
5. Any canonical ID/definition change requires a separately authorized source-register revision, version increment, rationale, approver and impact analysis. No addendum can silently redefine an ID.
6. Any change to source commit/blob invalidates the prior reconciliation snapshot and requires a new version-bound review.
7. Absence of a status record is NOT VERIFIED / UNKNOWN, never PASS or CLOSED.

## 6. Revalidation of Stage 32T findings

| Finding | Stage 32U design result |
|---|---|
| 32T-F01 RV-13/RV-16 cycle | ADDRESSED AT DESIGN LEVEL — baseline and reviewer-specific components sequenced one-way; adoption/approval still outstanding |
| 32T-F02 U-F01-01 semantics | CORRECTED IN DOCUMENTATION — canonical approved-decision meaning restored; proposal given non-canonical working reference |
| 32T-F03 A-U-01–A-U-05 profiles | ADDRESSED AT SCHEMA LEVEL — five subject-specific mandatory content profiles defined |
| 32T-F04 source precedence | ADDRESSED AT DOCUMENTATION LEVEL — domain-specific source precedence and conflict rules defined |

No finding is represented as closed in an authoritative governance register. Independent re-review is required.

## 7. Unchanged status and safety boundaries

- P0 remains NOT SATISFIED.
- RV-01–RV-22 retain their current controlling-register states; no component sequence changes those states.
- All 18 canonical evidence items remain OPEN.
- B-01–B-14 remain outstanding.
- A-U-01–A-U-07 remain OPEN.
- A-U-08/A-U-09 remain NOT AUTHORIZED.
- P9/B-14 disposable-test authorization remains NOT GRANTED.
- 30L A-01 remains NOT PREPARED.
- 30L A-04 remains BLOCKED — F02 OPEN.
- 30N remains FAIL / NO-GO.
- All T-01–T-10 remain blank. No ORAR or approval record was instantiated, populated, signed or approved.
- No reviewer, appointing authority, custodian, deputy or approver was appointed; no access, handoff, evidence acquisition, evidence acceptance, testing, production connection, implementation, CI/database change, migration, merge or deployment occurred or was authorized.
- Preserve the existing `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`; do not weaken, bypass or repurpose it.

## 8. Next stage

**Stage 2AZ.3.32V — P0 Dependency Graph Revalidation, Canonical Evidence/Approval Crosswalk Integrity Audit and Approval Profile Field-Level Validation.**

Re-fetch the canonical registers and Stage 32U documents; independently verify one-way dependency ordering, U-F01-01/A-U-02 linkage, all five decision profiles, source precedence and no-go preservation. Do not declare package acceptance until that review passes and the required human/authority processes remain separately satisfied.

**STAGE 2AZ.3.32U DOCUMENTARY DESIGN COMPLETE — FOUR STAGE 32T FINDINGS ADDRESSED AT DESIGN/SCHEMA LEVEL; CANONICAL U-F01-01 MEANING PRESERVED; RV-13/RV-16 SEQUENCED WITHOUT DROPPING CONTROLS; FIVE APPROVAL PROFILES DEFINED; SOURCE PRECEDENCE DOCUMENTED. NO GOVERNANCE STATUS OR AUTHORITY CHANGED; ALL FORMS BLANK; 30N FAIL / NO-GO REMAINS ACTIVE.**
