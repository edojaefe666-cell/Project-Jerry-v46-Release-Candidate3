# Stage 2AZ.3.33H — Corrected Applicability Decision Schema and 22-Row Crosswalk

**Disposition: CORRECTIVE DOCUMENTARY REVISION COMPLETE; BLANK SCHEMA ONLY; NO APPLICABILITY DECISIONS POPULATED; STAGE 32N REMAINS CONTROLLING.**

## 1. Source precedence and exact audited baseline

Stage 32N controlling matrix blob: 6fad5932663e1608a9304f1f6868f191e3e93225.
Stage 33F prior proposal blob: d59d776f24b090e3da1482094b64deca17caa074.
Stage 33G audit blob: d56e010d3e99dff1d45f6a46bee628a4e6bef325.
Stage 33A lifecycle proposal blob: 7de687ed3451efe243673a23206b2586ef6be7b2.
Stage 33E proposed typed graph blob: 63942c1529d5b9abf9512fbcf5414409fbc5339e.

Stage 32N remains controlling for RV-01–RV-22 dependencies, accountable roles, closure criteria and blocking effects. Stages 33A and 33E remain supplemental proposals only. This document does not amend Stage 32N or elevate proposed graph edges into controlling requirements.

## 2. Corrected non-negotiable rules

1. A controlling unconditional Stage 32N prerequisite cannot be marked NOT_APPLICABLE. Dispute, missing rule, missing evidence or uncertainty yields UNRESOLVED.
2. NOT_APPLICABLE is permitted only where the controlling Stage 32N clause expressly makes that exact dependency conditional, the condition and scope are objectively defined, and a competent authority documents evidence supporting exclusion. A supplemental proposal cannot create conditionality.
3. If an unconditional Stage 32N requirement is considered inapplicable, contradictory or obsolete, the record remains UNRESOLVED pending a formally approved, versioned amendment by the competent owner-reserved authority. A schema decision cannot amend the matrix.
4. Applicability decision authority, source-dependency closure authority and target-RV accountable authority are separate roles and fields.
5. Each decision binds one immutable dependency tuple and exact scope. No inheritance to sibling edges, targets, artifacts, candidates or environments.
6. Applicability resolution never changes source closure, target closure, blocker, approval, gate or activity authorization status.
7. Missing, inaccessible, incomplete, truncated, stale or unverified material cannot prove NOT_APPLICABLE or ACCEPTED.
8. Unknown, conflicting, expired, revoked, unverifiable or incompletely propagated records remain UNRESOLVED or SUSPENDED as applicable.
9. P0–P8 edges proposed by Stage 33A/33E for RV-17/RV-19 are SUPPLEMENTAL_PROPOSED unless a controlling Stage 32N amendment is separately approved and referenced.
10. Creating, validating or signing an applicability record does not appoint a reviewer, grant access, accept evidence, close a gap, satisfy a gate or authorize ACT-RV19, ACT-TEST, ACT-IMPL or ACT-PROD.

## 3. Corrected schema

### 3.1 Dependency identity and classification

| Field | Required semantics |
|---|---|
| decision_record_id | Unique immutable ID; never reused |
| schema_version / schema_digest | Exact schema version and digest |
| applicability_status | PROPOSED, UNRESOLVED, APPLICABLE, NOT_APPLICABLE, SUPERSEDED, REVOKED, EXPIRED or REJECTED |
| dependency_class | CONTROLLING_UNCONDITIONAL, CONTROLLING_CONDITIONAL, SUPPLEMENTAL_PROPOSED or INFORMATIONAL |
| dependency_tuple_id | Unique stable ID for the exact edge tuple |
| dependency_tuple_digest | Digest of canonical tuple payload and canonicalization version |
| tuple_payload | Exact from_id, to_id, edge_type, applicability_condition and source_clause; no omitted or wildcard members |
| source_dependency_id / target_rv_id | Exact registered source node and RV-01–RV-22 target |
| relationship_type | Exact registered edge type; must match referenced register |
| edge_register_ref | Path, blob SHA, commit SHA, branch/ref and schema version |
| controlling_source_clause_ref | Exact Stage 32N clause/table row; mandatory for a claimed controlling dependency |
| supplemental_proposal_refs[] | Optional Stage 33A/33E references, explicitly non-controlling |
| authority_for_rule_ref | Formal approved rule/amendment/delegation, if any |
| precedence_result | CONTROLLING, SUPPLEMENTAL_ONLY or CONFLICT_UNRESOLVED |

Canonical tuple rule: serialize the five tuple members in the exact order shown above using a declared canonicalization version, UTF-8 encoding and deterministic field ordering. Store both payload and digest. Any member, condition, source clause, edge type or register revision change requires a new tuple ID/digest and new decision record.

Dependency-class validation:
- CONTROLLING_UNCONDITIONAL: NOT_APPLICABLE is prohibited. Applicability may be APPLICABLE or unresolved/rejected lifecycle dispositions; source dependency closure remains separately governed.
- CONTROLLING_CONDITIONAL: NOT_APPLICABLE may be considered only when the controlling Stage 32N clause expressly supports the condition and exact exclusion is evidenced and independently verified.
- SUPPLEMENTAL_PROPOSED: analysis only; cannot impose, waive or close a Stage 32N requirement.
- INFORMATIONAL: cannot be used as a prerequisite or closure basis.
- If classification or precedence cannot be established, use UNRESOLVED and CONFLICT_UNRESOLVED.

### 3.2 Separated authority and responsibility fields

| Field | Required semantics |
|---|---|
| applicability_decision_authority_role | Competent role permitted to decide this exact dependency, grounded in Stage 32N or approved controlling instrument |
| applicability_decision_maker_identity_ref | Protected verified identity record; only after independent verification |
| applicability_delegation_chain_ref | Exact delegation chain, scope, limits, validity and revocation |
| source_dependency_closure_authority_role | Role competent to close/accept the source dependency under its controlling register |
| source_dependency_closure_decision_ref | Separate closure decision/evidence; blank unless independently issued |
| target_rv_accountable_authority_role | Target accountable role per Stage 32N; not proof of appointment |
| independent_applicability_verifier_ref | Distinct verifier identity/authority, method, result and trusted time where required |
| verifier_independence_basis | Segregation/conflict check and approved exception reference |
| evidence_producer_role / custodian_role | Producer and custody roles; neither implies acceptance authority |

The target RV accountable role cannot close the source dependency unless separately authorized for that source decision. The source closure authority cannot unilaterally waive a target prerequisite unless its authority instrument expressly grants that power. No self-verification where independence is required.

### 3.3 Structured exact-scope schema

| Scope field | Required treatment |
|---|---|
| candidate_id / candidate_version | Exact immutable candidate identity/version, or explicit not-applicable basis |
| environment_class | Exact environment; no cross-environment inheritance |
| repository_or_source_identity | Exact repository/system/source identity and immutable revision |
| domain | Exact F01/F02/F03 or governance domain |
| canonical_evidence_ids_and_digests | Exact U-* IDs and artifact digests in scope |
| criteria_version | Exact approved criteria/protocol version |
| reviewer_or_role_scope | Exact role, appointment and bounded review scope, where relevant |
| access_class | Exact access category; never implies access grant |
| activity_type | Exact activity type, if relevant; never implies authorization |
| valid_from / valid_until | Trusted-time interval; bounded, non-indefinite |
| time_window | Exact evidence/decision period |
| exclusions | Explicit enumerated exclusions with rationale and source authority |
| not_in_scope_reason | Required for each dimension asserted not applicable |
| scope_digest | Digest over canonical structured scope and schema version |

No wildcard, implicit default, inheritance, unbounded time or cross-candidate/domain/environment use. Missing required dimension, ambiguous exclusion or scope-digest mismatch means UNRESOLVED.

### 3.4 Typed evidence-reference schema

Each evidence reference must include evidence_ref_id; evidence_kind (ARTIFACT, CONTROLLING_POLICY, AUTHORITY, DELEGATION, NEGATIVE_TEST, COVERAGE, ABSENCE_ATTESTATION, INDEPENDENT_VERIFICATION or AUDIT_EVENT); immutable locator; source owner/issuer and source identity; artifact/version ID; digest algorithm/value and size where bytes exist; origin and custody; exact scope binding; trusted timestamp; verification method, verifier, result and limitations.

ABSENCE_ATTESTATION is not positive proof of NOT_APPLICABLE. An absence claim is only a bounded search/coverage statement with defined source universe, method, time, completeness limitations and independent verification. Missing, inaccessible, truncated, incomplete or unverified material remains UNRESOLVED/INDETERMINATE and cannot support ACCEPTED or NOT_APPLICABLE.

### 3.5 Separate status axes

| Axis | Field | Meaning |
|---|---|---|
| Applicability | applicability_status | Whether this exact dependency applies to this exact scope |
| Source closure | dependency_closure_status | Source blocker/evidence/approval/gate state copied only from its controlling register and closure decision |
| Target gap | target_rv_status | Target RV state copied only from Stage 32N controlling status record |
| Activity authority | activity_authorization_status | Separate activity authorization; never derived from applicability |

APPLICABLE does not mean closed, accepted, satisfied, authorized or ready. NOT_APPLICABLE does not close the source node or target RV. No automatic transition between axes; each non-applicability axis retains its own controlling vocabulary.

### 3.6 Trusted time, expiry, revocation and transition events

Each status transition requires an immutable event with transition_event_id; prior_status/new_status/reason; transition authority role, verified decision-maker and delegation; trigger/evidence refs; trusted time and policy version; decision_record_id, tuple digest and scope digest; impact_set_digest; downstream_suspension_receipts and acknowledgement status; revalidation requirement; supersedes/revokes links; signatures, record digest and append-only audit-event reference.

Expiry or revocation suspends reliance. If downstream propagation or acknowledgement is incomplete or unverifiable, affected dependent use remains SUSPENDED/UNRESOLVED. Reinstatement requires a new valid decision and independent verification. Stage 33A artifact lifecycle states remain separate from applicability states.

### 3.7 Immutable baseline and change binding

Separate immutable references are required for the controlling Stage 32N path/blob/commit; source node/register path/blob/commit; target RV register path/blob/commit; typed-edge register path/blob/commit; schema/rule version and digest; evidence inventory/package/manifest digests if they exist; source snapshot and trusted-time reference.

Any relevant source clause, tuple, register baseline, scope, criterion, authority, artifact, signature, trusted-time policy or rule change triggers impact analysis and revalidation. Create new immutable versions and retain history; do not mutate accepted records in place.

## 4. RV-01–RV-22 row-by-row closure crosswalk

The following row summaries are retained from Stage 33F and remain subordinate to exact Stage 32N wording. They are preparation aids only.

## 4. RV-01–RV-22 row-by-row closure crosswalk

The following table preserves Stage 32N's exact dependency and role semantics in summarized form. It is a record-preparation guide, not evidence that a row is satisfied. Every listed dependency still requires its own exact-scope applicability and closure treatment where conditional.

| Target | Stage 32N dependency basis | Accountable authority role (not assigned) | Minimum closure evidence / decision binding |
|---|---|---|---|
| RV-01 | RV-21; B-01 | Owner-reserved governance authority | Written delegation and independent authority verification; scope, limits, term, revocation |
| RV-02 | RV-01; RV-05 scope; RV-13 | Appointing authority | Competence matrix mapped to required F01/F02/F03 and audit/evidence skills; independently verified |
| RV-03 | RV-01; RV-04; RV-05 scope | Independent conflict-assessment authority | Signed scope-specific conflict declaration; disposition, mitigation or rejection |
| RV-04 | RV-01; RV-21; applicable B-12 | Owner-reserved governance authority | Approved RACI, incompatible roles, distinct-person rules, delegation, recusal and exceptions |
| RV-05 | RV-01; RV-02; RV-03; RV-04; RV-13; RV-16 | Verified appointing authority | Signed instrument binds identity, exact scope, artifacts, criteria, exclusions, term, permitted methods and revocation |
| RV-06 | RV-01; RV-05 | Appointing authority and independent identity verifier | Identity and issuer authority checked using approved authoritative method; verifier, method, result, time and protected reference |
| RV-07 | RV-05; RV-08 classification/handling | Security/privacy and appointing authorities | Executed purpose-limited undertaking covering disclosure, incident, retention, return/destruction |
| RV-08 | P6; B-08; RV-21 | Security/repository service-owner authority | Protected repository control evidence, encryption, logs, integrity, trusted time, recovery, retention and access review |
| RV-09 | P6; B-09; RV-08 | Owner-reserved custodian appointing authority | Written custodian/deputy appointments, segregation, dual control, intake/transfer/sealing/revocation |
| RV-10 | RV-08; RV-09; RV-11; RV-12; RV-15 | Evidence acceptance authority | Artifact-level canonical ID, origin, version, transformation, digest, size, immutable reference, trusted time and verification |
| RV-11 | Applicable F01/F02/F03; B-02–B-07; RV-08–RV-10 | Domain acceptance authorities; consolidated completeness authority | All 18 canonical U-* items reconciled with artifact, scope, provenance, version, digest, status and item-level acceptance |
| RV-12 | RV-08–RV-11; corrected 32J/32K lineage | Governance/evidence configuration authority | Versioned source snapshot binds commits/blobs, crosswalk, 12 categories, 18 IDs, blockers, approvals, gates and exclusions |
| RV-13 | RV-01; RV-04; RV-11 scope; RV-16 | Competent technical/owner acceptance authorities | Measurable versioned criteria mapped to evidence/finding, sufficiency/rejection rules, method, exception severity and authority |
| RV-14 | RV-05–RV-09; RV-12; separate access approval | Repository access authority | Separate verified, read-only, least-privilege, time-bounded, logged permission; expiry/revocation; no production credentials/connectivity |
| RV-15 | RV-08; RV-09; approved trust/time policy | Security/PKI/time authority | Approved trusted-time source, timestamp semantics, signature/key/trust/revocation procedure; version/time-bound verification |
| RV-16 | RV-01; RV-04; RV-13 | Owner-reserved governance and review acceptance authorities | Approved report format: criteria, evidence, findings, exceptions, limitations, dissent, escalation, response and signatures |
| RV-17 | RV-02–RV-16 as applicable; U-ALL-01; RV-21 | Distinct competent A-U-06 authority | Decision binds reviewer, scope, exact manifest/digests, criteria, report, exceptions, conditions, trusted time, expiry/revocation and rationale |
| RV-18 | RV-11; RV-13; RV-16; RV-17; U-ALL-02; relevant blockers | Distinct competent formal closure authority | Per-domain decision demonstrates criteria, evidence traceability, exception disposition/risk acceptance and formal U-ALL-02 record |
| RV-19 | RV-02–RV-16; complete evidence; authorized access; RV-01/RV-05 authority | Appointed independent reviewer; authority validated | Criterion-by-criterion signed review of frozen package; independently verified provenance/integrity; findings, exceptions and limitations |
| RV-20 | RV-17; RV-18; RV-19; finding disposition criteria | Competent closure authority distinct from reviewer/evidence producer | Every finding uniquely identified, severity, criterion, evidence, remediation, independent verification, disposition, risk owner, approval and trusted-time/version binding |
| RV-21 | Owner-reserved decision | Project owner / authorized owner delegate | Owner-signed purpose, environment, boundaries, exclusions, risk ownership, prohibited actions and decision authority |
| RV-22 | RV-01–RV-21 as applicable; P0–P10; B-01–B-14 | Competent owner and specifically delegated gate authorities | Separate evidence-based no-go reconsideration: environment/scope, conditions, authorities, expiry, stop conditions and residual risks |

## 5. Conditional-dependency handling and supplemental proposal boundary

Stage 32N explicitly contains conditional wording in RV-04 (applicable B-12 role governance), RV-11 (applicable F01/F02/F03 evidence prerequisites), RV-17 (RV-02–RV-16 as applicable), and RV-22 (RV-01–RV-21 as applicable). RV-19's Stage 32N row states RV-02–RV-16 together with its complete evidence/access/authority conditions; no blanket exclusion may be inferred. For each candidate conditional edge, quote the controlling row, identify precise condition, bind scope, identify competent authority and provide positive evidence supporting applicability or exclusion. If unresolved, remain UNRESOLVED.

Stage 33A/33E P0–P8 relationships to RV-17/RV-19 are SUPPLEMENTAL_PROPOSED unless a separately approved controlling amendment is cited. Stage 32N RV-17/RV-19 rows do not expressly enumerate P0–P8 as standalone gate dependencies; RV-22 expressly references P0–P10 and B-01–B-14. Supplemental proposals cannot add, waive or close controlling dependencies. ACT-RV19, ACT-TEST, ACT-IMPL and ACT-PROD remain separate activity-authorization nodes.

U-ALL-02 remains one canonical evidence ID. U-ALL-02A/U-ALL-02B are proposed lifecycle/decomposition nodes, not additional canonical evidence IDs or separate closure authority.

## 6. Canonical register coverage and current disposition

| Register | Canonical inventory | Required handling | Current disposition |
|---|---:|---|---|
| RV | 22 (RV-01–RV-22) | Exact incoming dependency decisions only where supported by controlling conditional wording | No decisions populated; states remain as Stage 32N |
| B | 14 (B-01–B-14) | Source identity, closure authority and evidence separately bound | All outstanding |
| U | 18 canonical IDs | 6 F01 + 4 F02 + 6 F03 + U-ALL-01 + U-ALL-02 | All OPEN |
| A-U | 9 (A-U-01–A-U-09) | Approval authority and decision separate from applicability | A-U-01–A-U-07 OPEN; A-U-08/A-U-09 NOT AUTHORIZED |
| P | 11 (P0–P10) | Gate authority and decision separate from applicability | P0 NOT SATISFIED; P9/B-14 authorization NOT GRANTED |
| ACT | 4 proposed activity nodes | Separate exact activity authorization | No activity authorized |

U-ALL-02A/B do not increase the canonical 18-item evidence count. Inventory presence is not evidence of closure.

## 7. Stage 33G finding-by-finding corrective disposition

| Finding | Corrective provision |
|---|---|
| 33G-F01 Critical | §§2, 3.1: unconditional dependency N/A prohibition |
| 33G-F02 High | §3.2: separate applicability/source-closure/target roles |
| 33G-F03 High | §3.1: exact immutable tuple ID/digest |
| 33G-F04 High | §§1, 3.1: controlling vs supplemental references |
| 33G-F05 High | §3.3: structured scope and digest |
| 33G-F06 High | §3.4: typed evidence; absence is not proof |
| 33G-F07 Medium | §3.6: authorized transition and propagation receipts |
| 33G-F08 Medium | §3.7: separate immutable baseline references |
| 33G-F09 Medium | §3.5: separate applicability/closure/target/activity axes |
| 33G-F10 Medium | §5: P0–P8 RV-17/RV-19 edges proposal-only |

These are documentary corrections only. Independent acceptance has not yet occurred.

## 8. Validation checklist for future record preparation

- [ ] Exact source/target IDs exist in cited immutable registers.
- [ ] Exact five-member tuple, tuple ID and digest match cited edge register.
- [ ] Dependency class and precedence are grounded in controlling clause, not proposal.
- [ ] NOT_APPLICABLE is rejected for CONTROLLING_UNCONDITIONAL.
- [ ] Conditionality is expressly grounded in Stage 32N and evidenced.
- [ ] Applicability authority, source closure authority and target accountable role are separately identified and verified.
- [ ] Delegation, identity, independence and conflicts are independently verified.
- [ ] Structured scope is complete, bounded and digest-bound.
- [ ] Evidence references are typed, immutable, scope-bound and independently verified; absence is not proof.
- [ ] Applicability, source closure, target status and activity authority remain separate.
- [ ] Trusted time, expiry, revocation, impact set and downstream suspension receipts are complete.
- [ ] Controlling Stage 32N baseline and relevant register/schema digests match.
- [ ] Contradictions remain UNRESOLVED and are escalated through competent change control.

This checklist is not a live form and must not be populated as a substitute for required decisions.

## 9. Change control and non-execution boundary

Stage 33H supersedes Stage 33F only as a proposed schema design for future documentary work; it does not erase the historical Stage 33F record and is not adopted as a controlling amendment to Stage 32N. Independent Stage 33I review is required before any decision-record population is considered.

No applicability decision was made. No person appointed, delegation verified or granted, evidence acquired/accepted/transferred/reviewed, access granted, finding or gap closed, gate satisfied, or activity authorized. No test, script, build, query, credential use, production access, implementation, CI/database change, migration, merge or deployment was performed or authorized.

Preserve the existing NODE_ENV=test and disposable-database-name guard in scripts/inspect-sql-migration-ledger.ts; never weaken, bypass or repurpose it.

All controlling statuses remain unchanged: B-01–B-14 outstanding; all 18 canonical U-* items OPEN; A-U-01–A-U-07 OPEN; A-U-08/A-U-09 NOT AUTHORIZED; P0 NOT SATISFIED; P9/B-14 disposable-test authorization NOT GRANTED; 30L A-01 NOT PREPARED; 30L A-04 BLOCKED — F02 OPEN; 30N FAIL / NO-GO; T-01–T-10 blank. RV-01–RV-22 remain as recorded by Stage 32N. No authority or execution permission is created.

## 10. Next recommendation

Stage 2AZ.3.33I — independent field-by-field re-audit of Stage 33H against Stage 32N, Stage 33A, Stage 33E and Stage 33G; verify all ten corrective provisions, tuple/authority/scope/evidence/status safeguards and canonical register counts. Do not populate decisions or change governing statuses.