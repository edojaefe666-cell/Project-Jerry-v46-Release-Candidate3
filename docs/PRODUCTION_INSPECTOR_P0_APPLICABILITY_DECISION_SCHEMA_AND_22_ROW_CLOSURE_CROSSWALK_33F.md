# Stage 2AZ.3.33F — Applicability Decision Schema and 22-Row Closure Crosswalk

**Disposition: PROPOSED DECISION SCHEMA AND ROW-BY-ROW CROSSWALK COMPLETE AS A DOCUMENTARY TEMPLATE; NO APPLICABILITY DECISIONS MADE; NO READINESS OR AUTHORITY STATUS CHANGED.**

## 1. Source precedence and purpose

This stage uses the current Stage 32N matrix as the sole controlling dependency/role/closure baseline (blob `6fad5932663e1608a9304f1f6868f191e3e93225`). It also uses Stage 33A's proposed lifecycle/invalidation rules, Stage 33E's 92-node/428-edge proposal and the current traceability register. Stage 33A/33E remain proposals; this schema does not amend Stage 32N or make any individual dependency applicable.

The purpose is to define a repeatable, auditable record for deciding whether a conditional dependency applies to a specific downstream decision, whether it is excluded with authority, or whether its applicability remains unresolved.

## 2. Non-negotiable decision rules

1. **No inference from graph presence.** A node or edge in Stage 33E is a candidate relationship, not proof of applicability, satisfaction, acceptance or authorization.
2. **No silent N/A.** `NOT_APPLICABLE` requires an identified competent authority, exact scope, criterion, rationale, evidence reference and independent verification where required. Blank, missing, unknown or unverified means `UNRESOLVED`, never N/A.
3. **Separate applicability from closure.** An applicable dependency may be OPEN/BLOCKED/NOT READY/REJECTED/INDETERMINATE. A decision that a dependency applies does not close it.
4. **Separate closure from activity authorization.** A completed prerequisite, gate or approval record does not authorize a test, review, implementation, production connection or deployment unless a separate exact-scope authorization explicitly does so.
5. **Exact version/digest binding.** Decisions bind the controlling source matrix version, target RV row, dependency register revision, evidence manifest/snapshot digests and decision-record digest. A changed source, scope, artifact, signer authority or policy triggers impact review and possible invalidation.
6. **No self-approval.** The decision-maker cannot verify their own identity/authority, independently verify their own evidence, or approve their own appointment/access/evidence/finding where Stage 32N requires separation.
7. **Expiry/revocation are active controls.** Expiry, revocation, suspension, signer/issuer authority loss, trust-root/CRL changes, repository/custodian changes or stop-condition activation suspend affected dependent states until revalidated.
8. **Owner-reserved decisions remain owner-reserved.** A schema cannot create a delegate, appoint a reviewer, approve a risk, grant access or change 30N FAIL / NO-GO.

## 3. Applicability decision schema

Every proposed dependency tuple must be decided independently for each downstream target and exact scope. One record per (target RV, source dependency, scope, source baseline) is required; do not bundle different sources or scopes into a single blanket decision.

### 3.1 Required fields

| Field | Required content / validation |
|---|---|
| decision_record_id | Unique immutable identifier; never reused |
| schema_version | Exact schema version and digest |
| decision_status | PROPOSED, UNRESOLVED, APPLICABLE, NOT_APPLICABLE, SUPERSEDED, REVOKED, EXPIRED or REJECTED |
| source_dependency_id | Exact RV/B/U/A/P/ACT identifier; must exist in the referenced register |
| target_rv_id | Exact RV-01–RV-22 downstream target |
| relationship_type | PREREQUISITE, SUPPORTS, PRODUCES, DECIDES or SEPARATE-GATE; must match the typed register or be justified by a controlled amendment |
| source_clause | Exact Stage 32N clause/table row; Stage 33A/33E proposal clauses are supplemental only |
| applicability_rule_id | Versioned, approved rule; if absent, status remains UNRESOLVED |
| scope | Candidate, artifact IDs, domain, environment class, repository/source, time window and exclusions; no wildcard scope |
| applicability_rationale | Factual explanation linking source requirement to target criteria |
| evidence_refs | Immutable artifact IDs, versions, digests, origin, custody and trusted-time refs supporting the decision |
| source_baseline | Stage 32N file/blob plus exact repository commit/ref; dependent matrix/graph revisions and digests |
| decision_authority | Required role from Stage 32N; actual person not populated until a valid appointment/delegation exists |
| decision_maker_identity | Verified identity reference, issuer, method, verifier, verification time and protected record reference |
| authority_chain | Delegation chain, scope, limits, issuer, validity interval, signature and revocation-check result |
| independent_verifier | Distinct verifier identity/authority reference, method, result and time; required where segregation/independence applies |
| decision_time | Trusted timestamp, time source/policy version, signature and validation result |
| effective_from / expires_at | Explicit trusted-time bounds; no indefinite authorization |
| revocation | Revocation authority, reason/code, effective time, distribution/propagation status and affected dependent IDs |
| conditions / stop_conditions | Machine-checkable or objectively testable conditions; fail-closed behavior |
| impact_set | Exact downstream records, approvals, gates, artifacts and activities affected by change/revocation |
| disposition | Decision rationale, exceptions, residual risk owner, escalation and appeal/reconsideration route |
| signatures | Required signer identities, key IDs, detached signature refs and validation result |
| record_digest | Digest algorithm/value over canonical serialized record excluding detached signature envelope; immutable storage reference |
| audit_event_refs | Append-only receipt, review, correction, supersession, suspension and revocation events |

### 3.2 Decision-status semantics

- `PROPOSED`: template or draft; no authority or effect.
- `UNRESOLVED`: source clause, applicability rule, evidence, authority or scope is missing/ambiguous.
- `APPLICABLE`: competent authority determines the dependency applies to the exact target and scope; it remains separately subject to closure.
- `NOT_APPLICABLE`: competent authority explicitly excludes it for exact scope with evidence and rationale; cannot waive a global requirement or contradict Stage 32N.
- `REJECTED`: decision package fails authority, evidence, scope, signature, trust or consistency checks.
- `EXPIRED`: validity interval ended; dependent use suspended.
- `REVOKED`: competent revocation event invalidated the decision; downstream impact propagation required.
- `SUPERSEDED`: replaced by a new immutable decision; historical record retained.

Only a valid `APPLICABLE` or `NOT_APPLICABLE` decision resolves applicability. Neither means the underlying dependency is closed. A missing/blank field cannot be defaulted.

### 3.3 Minimum decision validation

A future validator must fail closed if any of the following is true:
- source clause is missing or not present in the controlling source revision;
- no approved applicability rule exists for the target/source pair;
- scope is wildcard, incomplete or differs from the evidence/approval digest scope;
- decision authority role is not the Stage 32N role or its delegation is unverified/expired/revoked;
- decision-maker or verifier is missing, self-approving or not independent where required;
- trusted timestamp, signature, key trust or revocation status cannot be verified;
- evidence is missing, stale, superseded, revoked, rejected, indeterminate or out of scope;
- expiry is absent or elapsed, revocation status is unknown, or revocation propagation is incomplete;
- a dependent source, artifact, policy, scope or gate changed without an impact decision;
- the proposed disposition contradicts Stage 32N, relaxes a required prerequisite, or implies execution authority.

No automated or human validator is authorized by this document to run against live systems.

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

### 4.1 Conditional dependency decision queues

**RV-17**
- Conditional range: RV-02–RV-16 “as applicable”; explicit U-ALL-01 and RV-21.
- For each RV-02 through RV-16 candidate, create an individual applicability record. The Stage 32N matrix supplies the dependency range but does not define a per-row exclusion test. Until an approved rule and competent decision exist, mark UNRESOLVED.
- A-U-01–A-U-05 and B-01–B-13 are considered only to the extent they relate to the exact consolidated package scope under Stage 33A §4.2; Stage 32N does not delegate the relevance decision to this schema.
- P0–P8 state prerequisites and the exact U-ALL-01 review report remain distinct. A-U-06 is a separate decision and RV-17 is not closed by U-ALL-01 alone.

**RV-19**
- Conditional range: RV-02–RV-16, complete evidence and authorized access; RV-01/RV-05 authority validation is explicit.
- Do not replace the Stage 32N range with an assumed all-or-none applicability rule. Each RV-02–RV-16 dependency must be separately decided against the exact independent-review scope.
- U-* artifacts, relevant B-01–B-13 dispositions, A-U-01–A-U-05 domain decisions and P0–P8 gate records require item/scope-specific applicability records under the proposed Stage 33A sequence.
- A valid P8 state does not grant review activity. Exact-scope activity authorization remains separate; ACT-RV19 is not an implied permission.

**RV-22**
- RV-01–RV-21 “as applicable” remains a conditional range; P0–P10 and B-01–B-14 are separately enumerated global prerequisites in Stage 32N.
- Create an individual applicability record for every RV-01–RV-21 candidate. No row is excluded merely because it is not in a narrow technical domain; exclusion needs an authorized, documented rationale.
- All P0–P10 and B-01–B-14 decisions must be separately reconciled; their current OPEN/NOT SATISFIED/NOT AUTHORIZED statuses remain unchanged.
- RV-22 cannot alter 30N FAIL / NO-GO unless a competent owner and gate authority make a separate explicit decision with exact environment, scope, conditions, expiry and stop controls.

## 5. Authority, identity, digest, expiry and revocation controls

### 5.1 Authority and identity
- Record the required role from the Stage 32N row; do not invent a named person or infer delegation from repository access.
- Verify the issuer and complete delegation chain against an authoritative source, including scope, limitations, effective interval, revocation endpoint and signer trust.
- Keep decision-maker, evidence producer, independent verifier, custodian and downstream approver separate wherever Stage 32N requires distinct roles.
- Retain only a protected identity reference and minimum necessary verification metadata.

### 5.2 Digest and immutable baseline
- Bind every decision to the Stage 32N blob and repository commit/ref, the exact target row, source dependency row, applicability-rule version, scope, artifact manifest, crosswalk/snapshot and relevant approval/gate digests.
- Canonicalize the decision record before hashing; record algorithm, digest, serialization/schema version, byte size and immutable storage reference.
- Store signatures detached from the payload; record signer key ID, certificate/trust chain, validation time, revocation status and trusted-time source.
- Never edit a signed decision in place. Corrections create a new record linked by supersedes/revokes events.

### 5.3 Expiry and revocation propagation
- Every decision and delegation has an explicit effective-from and expires-at value.
- At expiry, suspend dependent acceptance/use until a renewed decision is independently verified.
- On revocation or authority loss, mark the decision REVOKED, suspend affected dependent approvals/access/activities, identify the full impact set, and re-evaluate downstream records.
- If revocation status cannot be checked or propagation cannot be proven complete, status is UNRESOLVED and the dependent path remains blocked.
- Changes to scope, source revision, evidence digest, reviewer identity, custodian, trust policy, time policy or gate status trigger the Stage 33A §5.3 invalidation/impact review.

## 6. Cross-register closure coverage

| Register | Required decision coverage | Present disposition |
|---|---|---|
| RV-01–RV-22 | One closure/applicability record per prerequisite row and each conditional incoming dependency | Template only; no records populated |
| B-01–B-14 | Blocker-to-target applicability, closure authority, evidence support, disposition and gate impact | All outstanding; no blocker closed |
| 18 canonical U-* IDs | Item-level scope, provenance, digest, status, acceptance authority, expiry/revocation and target applicability | All OPEN |
| A-U-01–A-U-09 | Approval-specific authority, signer, digest, scope, decision, validity and revocation | A-U-01–A-U-07 OPEN; A-U-08/A-U-09 NOT AUTHORIZED |
| P0–P10 | Gate-specific decision authority, prerequisite state, exact scope, conditions, expiry, stop and revocation | P0 NOT SATISFIED; P9/B-14 NOT GRANTED; no other gate satisfaction inferred |
| ACT-RV19 / ACT-TEST / ACT-IMPL / ACT-PROD | Separate activity authorization, scope, environment, identity, term, stop and revocation | No activity authorized |

### 6.1 Required bidirectional reconciliation

For every RV target, enumerate all incoming dependencies and verify each has exactly one current applicability disposition for that scope. For every B/U/A/P/ACT source, enumerate all outgoing target references and verify each target has a matching decision/closure record or a documented unresolved state. Orphan records, duplicate active decisions, missing target references and inconsistent digests are findings, not silently ignored.

No summary count can substitute for item-level coverage. A record may not be reused across different scopes, environments, candidate versions or artifact digests unless the competent authority explicitly authorizes that reuse and documents equivalence.

## 7. Change-control and review requirements

A future controlled amendment to Stage 32N is required if the project wants to change dependency semantics, remove a listed prerequisite, define new binding applicability rules, or change accountable authority roles. The amendment must:
1. cite the exact old Stage 32N clause and proposed replacement;
2. provide a reasoned impact analysis across all 22 RV rows, B-01–B-14, 18 U IDs, A-U-01–A-U-09 and P0–P10;
3. include owner-reserved approval and independent contradiction review;
4. version and digest the amended matrix;
5. rebuild the graph and independently rerun endpoint, duplicate, Kahn and Tarjan checks;
6. preserve prior versions and supersession lineage.

This stage itself does not propose normative edits to Stage 32N.

## 8. Current status and non-execution boundary

**Decision: SCHEMA AND CROSSWALK DOCUMENTED; APPLICABILITY UNRESOLVED; NO CLOSURE OR AUTHORITY EFFECT.**

- RV-01–RV-22 remain OPEN / NOT READY / BLOCKED as recorded.
- B-01–B-14 remain outstanding.
- All 18 canonical U-* evidence IDs remain OPEN.
- A-U-01–A-U-07 remain OPEN; A-U-08/A-U-09 remain NOT AUTHORIZED.
- P0 remains NOT SATISFIED; P9/B-14 disposable-test authorization remains NOT GRANTED.
- 30L A-01 remains NOT PREPARED; 30L A-04 remains BLOCKED — F02 OPEN; 30N remains FAIL / NO-GO.
- T-01–T-10 remain blank.

No individual was appointed; no authority/delegation was verified or granted; no applicability decision was issued; no evidence was acquired, accepted, transferred or reviewed; no access, test, query, build, script, implementation, CI/database change, migration, merge, deployment or production activity was authorized or performed. Preserve the existing `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`; never weaken or bypass it.

## 9. Next recommendation

Stage 2AZ.3.33G — perform a documentary schema conformance and contradiction audit of the 33F applicability schema against Stage 32N, Stage 33A lifecycle controls, Stage 33E typed edges and canonical B/U/A/P inventories. Produce a field-by-field coverage matrix and explicit unresolved-field register; do not populate real decisions or alter Stage 32N. No status or authorization changes.
