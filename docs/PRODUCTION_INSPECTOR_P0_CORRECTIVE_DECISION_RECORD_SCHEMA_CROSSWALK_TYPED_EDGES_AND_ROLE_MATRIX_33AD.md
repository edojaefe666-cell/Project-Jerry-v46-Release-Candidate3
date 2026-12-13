# Stage 2AZ.3.33AD — Corrective Decision-Record Schema, Exact Stage32N Decision Crosswalk, Typed Dependency Edges and Per-Decision Role Matrix

**Disposition: DOCUMENTARY DECISION-CONTROL CONTRACT ONLY — NO DECISION APPROVED; NO PERSON APPOINTED; NO AUTHORITY CREATED.** This addendum addresses Stage 33AC-F01–F04. It defines the minimum closed logical decision-record envelope, maps each D-33AB decision to Stage32N control families, declares typed dependency edges, and separates per-decision roles. It does not select any policy outcome or satisfy the underlying evidence, approval or authorization gates.

## 1. Immutable baseline and precedence

Repository: `edojaefe666-cell/Project-Jerry-v46-Release-Candidate3`  
Branch: `work/wp-01-owner-isolation-stage-2ae`  
Stage 33AB blob: `56e34081b13b3c01d65374631bc0af446194b13e`  
Stage 33AC audit: `docs/PRODUCTION_INSPECTOR_P0_INDEPENDENT_STAGE_33AB_DECISION_DEPENDENCY_REGISTER_COMPLETENESS_AUDIT_33AC.md`  
Stage 32N controlling matrix blob: `6fad5932663e1608a9304f1f6868f191e3e93225`

Stage 32N remains the sole controlling matrix, unchanged. This document is subordinate and cannot amend any RV row, closure criterion, dependency, authority role or conditional boundary.

## 2. Closed logical decision-record envelope

Every future decision record must be a closed record with exactly the following logical fields. This is a documentary logical schema, not yet machine-readable schema bytes. The exact schema dialect, wire constraints, canonicalization and signature profile remain subject to D-33AB-01 through D-33AB-08 and are not selected here.

| Field | Required type / semantics |
|---|---|
| `decision_id` | Stable identifier from the controlled decision register |
| `decision_version` | Immutable positive version within the decision ID |
| `record_schema_ref` | Exact schema ID/version/digest reference |
| `decision_status` | One of UNDECIDED, PROPOSED, BLOCKED, APPROVED_FOR_DEFINED_SCOPE, REJECTED |
| `question` | Non-empty decision question |
| `scope` | Exact environment, system, profile, artifact and applicability scope |
| `finding_refs` | Exact finding IDs and versions affected |
| `stage32n_refs` | Exact RV row/component, U ID, B ID, A-U ID and P gate references or explicit NO_DIRECT_MAPPING |
| `dependency_refs` | Exact predecessor decision IDs/versions and status requirements |
| `alternatives` | Enumerated options considered, each with immutable option ID |
| `selection_criteria` | Measurable comparison criteria and version |
| `selected_option_ref` | Exact option reference; null unless approved/rejected with a recorded outcome |
| `proposer_role` | Role type and producer reference; not an appointment |
| `accountable_authority_role` | Required competent role type and authority prerequisite reference |
| `decision_maker_ref` | Verified identity/delegation record; null until validly appointed and verified |
| `independent_reviewer_role` | Required independent role type; no self-review |
| `independence_record_ref` | Scope-specific conflict/independence disposition; null until verified |
| `technical_review_ref` | Review result and exact criteria/version; null until performed under authority |
| `rationale` | Reasoned outcome, including rejected alternatives |
| `risk_and_failure_analysis` | Failure modes, assumptions, mitigations and limitations |
| `residual_risk_owner_ref` | Verified risk owner decision reference; null until assigned by authority |
| `conditions` | Conditions, exclusions, limits and required follow-up |
| `effective_scope` | Exact scope where decision is effective; empty unless approved |
| `effective_time_ref` | Trusted-time reference under approved policy; null unless valid |
| `expiry` | Explicit expiry or controlled non-expiry rationale; never implicit |
| `revocation` | Revocation trigger, authority and process |
| `source_refs` | Immutable source artifact refs, versions and digests |
| `signature_refs` | Detached signature references bound to exact decision payload; null until policy approved and signed |
| `trusted_time_ref` | Trusted timestamp record; null until policy approved and verified |
| `decision_digest_ref` | Digest of exact canonical decision payload under approved profile; null until profile exists |
| `supersedes_ref` | Prior decision version if superseding |
| `change_impact_refs` | Downstream schema, inventory, package, review and approval invalidation records |

A record with missing mandatory fields, unresolved references, unapproved schema binding, absent authority, missing reviewer independence, invalid signature/time or contradictory status/scope must be BLOCKED or REJECTED. Null is not an implicit default or approval. No record may transition to APPROVED_FOR_DEFINED_SCOPE without verified authority, independent review where required, exact scope, approved signature/time/digest policy and all predecessor decisions in their required states.

### 2.1 Status semantics

- UNDECIDED: no proposal or approved outcome exists.
- PROPOSED: option submitted for competent consideration; no authority or approval.
- BLOCKED: prerequisite, authority, evidence or policy missing; no progression.
- APPROVED_FOR_DEFINED_SCOPE: explicit signed decision valid only for the named scope and term.
- REJECTED: competent authority rejects the proposal; retain immutable rationale and lineage.

Decision status is not evidence acceptance, A-U approval, gate closure, finding closure or execution authorization.

## 3. Decision-by-decision Stage32N crosswalk and role matrix

The following mappings are conditional. They identify the controlling rows and possible canonical evidence/approval references only when the actual decision content falls within that exact Stage32N scope. A decision record cannot close an evidence item.

| Decision | Exact RV references | Canonical U-* references | B blockers | A-U approvals | P gates | Proposer / accountable authority / independent review |
|---|---|---|---|---|---|---|
| D-33AB-01 schema dialect | RV-01, RV-04, RV-10, RV-11, RV-12, RV-13, RV-21 | NO_DIRECT_CANONICAL_U_MAPPING | B-01, B-08, B-09, B-12 | NO_DIRECT_A_U_MAPPING; A-U-06 only later consolidated review | P0, P6, P8, P10 | Schema architect / competent technical authority with owner governance where reserved / independent schema reviewer |
| D-33AB-02 field contract | RV-10, RV-11, RV-12, RV-13, RV-15 | NO_DIRECT_CANONICAL_U_MAPPING | B-08, B-09, B-12 | NO_DIRECT_A_U_MAPPING | P6, P8 | Schema producer / technical acceptance authority / independent schema reviewer |
| D-33AB-03 encoding and Unicode | RV-10, RV-12, RV-13, RV-15 | NO_DIRECT_CANONICAL_U_MAPPING | B-08, B-09 | NO_DIRECT_A_U_MAPPING | P6, P8 | Technical proposer / security-schema authority / independent reviewer |
| D-33AB-04 canonicalization/digest preimage | RV-08, RV-09, RV-10, RV-12, RV-15 | NO_DIRECT_CANONICAL_U_MAPPING; exact U-F01 only if a specific trust/revocation artifact is genuinely in scope | B-02, B-03, B-08, B-09 | A-U-02 only for exact F01 trust policy; otherwise NO_DIRECT_A_U_MAPPING | P2/P3 only for exact trust content; P6 | Cryptographic proposer / security-PKI authority / independent cryptographic reviewer |
| D-33AB-05 digest/signature profile | RV-08, RV-09, RV-10, RV-15 | U-F01-01/02/06 only for exact trust/revocation artifacts; otherwise NO_DIRECT_CANONICAL_U_MAPPING | B-02, B-03, B-08, B-09 | A-U-02 only for exact F01 trust policy | P2, P3, P6 | Security proposer / security-PKI authority / independent cryptographic reviewer |
| D-33AB-06 key custody/lifecycle | RV-08, RV-09, RV-10, RV-15 | U-F01-01/02/06 only for exact certificate/revocation/key-lifecycle content | B-02, B-03, B-08, B-09 | A-U-02 only for exact F01 trust policy | P2, P6 | PKI proposer / security-PKI authority / independent PKI reviewer |
| D-33AB-07 trusted time | RV-08, RV-09, RV-10, RV-15 | U-F01-06 only if its exact criterion covers the selected trusted-time/revocation evidence | B-02, B-03, B-08, B-09 | A-U-02 only if exact F01 policy requires it | P2, P6 | Time-policy proposer / security-time authority / independent reviewer |
| D-33AB-08 vocabulary/error precedence | RV-10, RV-11, RV-12, RV-13 | NO_DIRECT_CANONICAL_U_MAPPING | B-08, B-09, B-12 | NO_DIRECT_A_U_MAPPING | P6, P8 | Schema proposer / technical authority / independent schema reviewer |
| D-33AB-09 storage/custody | RV-08, RV-09, RV-10, RV-12, RV-14, RV-15 | NO_DIRECT_CANONICAL_U_MAPPING | B-08, B-09 | NO_DIRECT_A_U_MAPPING | P6 | Repository proposer / security-repository authority and owner-reserved custodian appointing authority / independent security reviewer |
| D-33AB-10 freeze authority/transitions | RV-01, RV-04, RV-05, RV-06, RV-07, RV-08, RV-09, RV-10, RV-12, RV-13, RV-14, RV-15, RV-16, RV-17, RV-19, RV-21 | U-ALL-01/U-ALL-02 are later review/closure outputs only, not freeze evidence | B-01, B-08, B-09, B-10, B-12, B-13 | A-U-06/A-U-07 only at their separate downstream decision stages | P0, P6, P8, P10 | Governance proposer / owner-reserved governance authority / independent governance reviewer |
| D-33AB-11 serialization authority | RV-01, RV-04, RV-13, RV-21 | NO_DIRECT_CANONICAL_U_MAPPING | B-01, B-12 | NO_DIRECT_A_U_MAPPING | P0, P8 | Architecture proposer / owner-reserved governance and technical authority / independent distributed-systems reviewer |
| D-33AB-12 target capability | RV-04, RV-10, RV-11, RV-13, RV-21 | NO_DIRECT_CANONICAL_U_MAPPING for general fencing; U-F03-01/02 only exact SQL/query; U-F03-03–06 only exact DB privilege/catalog scope | B-01, B-06, B-07, B-12 | A-U-04/A-U-05 only for exact SQL/privilege scope | P0, P4, P5, P8 | Technical proposer / owner-reserved risk authority plus technical authority / independent security and DBA reviewer as applicable |
| D-33AB-13 retention/replay/rollback | RV-08, RV-09, RV-13, RV-15, RV-21 | U-F01-01/02/06 only for exact trust/revocation retention; otherwise NO_DIRECT_CANONICAL_U_MAPPING | B-01, B-02, B-03, B-08, B-09 | A-U-02 only for exact F01 trust policy | P0, P2, P3, P6 | Risk/technical proposer / owner-reserved risk authority with security authority / independent security reviewer |
| D-33AB-14 profile change control | RV-01, RV-04, RV-10, RV-11, RV-12, RV-13, RV-21 | NO_DIRECT_CANONICAL_U_MAPPING | B-01, B-08, B-09, B-12 | NO_DIRECT_A_U_MAPPING | P0, P6, P8 | Configuration proposer / governance authority / independent configuration reviewer |

### 3.1 Role incompatibility rules

- Proposer cannot be sole decision-maker or sole independent reviewer for their own proposal.
- Decision-maker authority and delegation must be independently verified under RV-01/RV-05/RV-06 as applicable.
- Reviewer competence and independence must satisfy RV-02/RV-03.
- RACI and incompatible role combinations must satisfy RV-04.
- Appointment, identity and confidentiality requirements remain RV-05/RV-06/RV-07.
- Repository/custody and access controls remain RV-08/RV-09/RV-14.
- Integrity verification does not replace technical review or approval.
- The independent reviewer cannot issue A-U-06/A-U-07 merely by writing a review report.
- Owner-reserved P0/RV-21 decisions cannot be substituted by a technical authority, reviewer, custodian or agent.
- Owner and DBA remain distinct natural persons where Stage32N requires.
- No role is filled or person appointed by this document.

## 4. Typed decision dependency edges

Edge types:
- `PREREQUISITE`: source decision must be approved before target decision can be approved.
- `SUPPORTING`: source record informs target but is not sufficient by itself.
- `INVALIDATES`: a change to source requires target re-evaluation/new version.
- `AUTHORITY_GATE`: target cannot be approved until the named Stage32N authority/gate prerequisite is satisfied.

| Source | Target | Edge type | Condition / effect |
|---|---|---|---|
| D-33AB-01 | D-33AB-02 | PREREQUISITE | Schema dialect determines representable contract features |
| D-33AB-03 | D-33AB-04 | PREREQUISITE | Encoding/Unicode rules precede canonical byte definition |
| D-33AB-01 | D-33AB-08 | PREREQUISITE | Schema dialect constrains vocabulary/schema validation |
| D-33AB-02 | D-33AB-08 | SUPPORTING | Field contract defines applicable validation/error classes |
| D-33AB-03 | D-33AB-07 | SUPPORTING | Encoding/time record representation must be compatible |
| D-33AB-04 | D-33AB-05 | PREREQUISITE | Signature profile must bind a defined canonical preimage |
| D-33AB-06 | D-33AB-05 | PREREQUISITE | Key lifecycle/custody must exist before signature reliance |
| D-33AB-07 | D-33AB-05 | PREREQUISITE | Trusted-time policy must exist before time-bound signature acceptance |
| D-33AB-08 | D-33AB-10 | PREREQUISITE | State/error vocabulary precedes transition validation |
| D-33AB-09 | D-33AB-10 | PREREQUISITE | Custody/storage controls precede package freeze |
| D-33AB-05 | D-33AB-10 | PREREQUISITE | Signature/digest profile precedes signed freeze events |
| D-33AB-07 | D-33AB-10 | PREREQUISITE | Trusted-time profile precedes time-bound freeze events |
| D-33AB-11 | D-33AB-12 | PREREQUISITE | Authority/generation semantics precede target capability classification |
| D-33AB-12 | D-33AB-13 | SUPPORTING | Target capability and unsupported-effect boundaries inform rollback/retention scope |
| D-33AB-13 | D-33AB-14 | SUPPORTING | Retention/replay policy informs profile version lifecycle |
| D-33AB-01 | D-33AB-14 | INVALIDATES | Schema dialect change requires profile compatibility review |
| D-33AB-02 | D-33AB-14 | INVALIDATES | Field contract change requires package/profile re-version |
| D-33AB-04 | D-33AB-14 | INVALIDATES | Canonicalization/digest change invalidates dependent package signatures/digests |
| D-33AB-05 | D-33AB-14 | INVALIDATES | Signature/key policy change invalidates affected signed decisions |
| D-33AB-07 | D-33AB-14 | INVALIDATES | Time policy change requires timestamp/review validity reassessment |
| D-33AB-09 | D-33AB-14 | INVALIDATES | Storage/custody change requires provenance and custody revalidation |
| RV-21/P0 | D-33AB-10/D-33AB-11/D-33AB-12/D-33AB-13/D-33AB-14 | AUTHORITY_GATE | Owner scope/risk authority must be valid before reserved governance decisions |
| RV-01/RV-04 | all decision approvals | AUTHORITY_GATE | Verified appointing/role-separation prerequisites apply as Stage32N requires |
| RV-02/RV-03/RV-05/RV-06 | independent review | AUTHORITY_GATE | Competence, independence, appointment and identity must be valid |
| RV-08/RV-09/RV-14/RV-15 | freeze/review reliance | AUTHORITY_GATE | Custody, access and trusted-time/signature prerequisites must be satisfied |

No cycle is intended in the declared decision edges. INVALIDATES edges trigger new decision versions and downstream impact review; they do not mutate prior signed decisions. A formal graph validator and signed decision records are not present and have not been run.

## 5. Status, nullability and fail-closed behavior

- UNDECIDED/PROPOSED/BLOCKED/REJECTED records cannot populate `effective_scope` as an approved scope.
- `selected_option_ref`, `decision_maker_ref`, `independence_record_ref`, `technical_review_ref`, `signature_refs`, `trusted_time_ref` and `decision_digest_ref` may be null only under the state-specific rules; null never means verified or approved.
- APPROVED_FOR_DEFINED_SCOPE requires all required predecessor decisions, Stage32N authority prerequisites, a verified decision-maker, independent review where required, exact scope and approved digest/signature/time policy.
- Any changed source, option, scope, authority, signer, key, policy or evidence requires a new immutable decision version and downstream impact analysis.
- Unknown, missing, stale, contradictory or unverifiable data remains BLOCKED/INDETERMINATE, never PASS.

## 6. Reserved machine-schema and policy dependencies

This logical envelope is not a frozen JSON Schema or equivalent. D-33AB-01 through D-33AB-08 remain prerequisites for machine validation. The actual outcomes for all D-33AB decisions remain UNDECIDED. No algorithm, key, time provider, retention value, storage system, authority technology or person is selected here.

## 7. Governance preservation and non-execution

- Stage 32N remains the sole controlling matrix and unchanged.
- D-33AB-01–D-33AB-14 remain UNDECIDED.
- 33AC-F01–F04 remain OPEN pending independent audit.
- 33W-F01/F04 remain OPEN; 33W-F02/F03 have documentary coverage but remain formally OPEN; 33W-F05 is documentarily addressed but formally OPEN.
- 33U-F01–F05 remain OPEN.
- B-01–B-14 remain OUTSTANDING; all 18 canonical U-* remain OPEN.
- A-U-01–A-U-07 remain OPEN; A-U-08/A-U-09 remain NOT AUTHORIZED.
- P0 remains NOT SATISFIED; P9/B-14 remains NOT GRANTED.
- P7/P8 remain NOT PREPARED; P10 remains NOT PREPARED / NOT AUTHORIZED.
- 30L A-01 remains NOT PREPARED; 30L A-04 remains BLOCKED — F02 OPEN.
- 30N remains FAIL / NO-GO; T-01–T-10 remain blank.
- No reviewer appointed, no evidence accepted, no decision approved, no finding closed and no authority granted.

No code, parser, fixture runner, test, script, build, query, database, service, runtime, credential, production system or external target was executed or changed. No evidence was acquired, package frozen, reviewer appointed, access granted, approval made, implementation performed, CI/database changed, migration run, merge performed or deployment performed.

Preserve `NODE_ENV=test` and the disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`.

**STAGE 2AZ.3.33AD COMPLETE — LOGICAL DECISION RECORD ENVELOPE, PER-DECISION STAGE32N CROSSWALK, TYPED DEPENDENCY EDGES AND ROLE INCOMPATIBILITY RULES PUBLISHED; NO DECISION APPROVED; NO PERSON APPOINTED; 33AC-F01–F04 AWAIT INDEPENDENT AUDIT; STAGE 32N CONTROLS; 30N FAIL / NO-GO PRESERVED.**

Next: **Stage 2AZ.3.33AE — Independent Stage 33AD Decision-Control Contract Acceptance Audit**, documentary-only.
