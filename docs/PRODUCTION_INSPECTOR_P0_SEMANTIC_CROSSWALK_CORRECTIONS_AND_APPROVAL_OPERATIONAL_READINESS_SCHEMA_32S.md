

---

# Stage 2AZ.3.32S — P0 Semantic Crosswalk Corrections and Approval/Operational-Readiness Record Schema Completion

Status: documentary correction and schema-definition audit report; corresponding addendum appended to the Stage 32O template source. All records remain blank; no decision, appointment, access, evidence acceptance, finding closure or gate transition is created.
Predecessor: Stage 32R semantic audit. Governing sources: Stage 32M readiness register and Stage 32N dependency/closure matrix.

## 1. Correction result and semantic relationship vocabulary

Stage 32R findings 32R-F01–32R-F07 are addressed in this addendum as documentary mapping/schema corrections. This does not constitute independent sign-off or close any governing readiness gap.

Every crosswalk relationship must use exactly one primary type:
- **DIRECT CLOSURE EVIDENCE** — the artifact/decision directly demonstrates the stated closure criterion.
- **UPSTREAM PREREQUISITE** — a condition that must be satisfied before the target activity/decision.
- **SUPPORTING/CONTEXTUAL CONTROL** — related control that remains independently governed and cannot substitute for target closure evidence.
- **DOWNSTREAM DECISION** — a later decision that consumes prior outputs and cannot be a prerequisite to them.
- **GLOBAL STOP CONDITION** — a hold/no-go condition governing progression; not evidence that a local blocker is closed.

Where a relationship has more than one role, create separate rows. Every non-obvious relationship must cite its controlling register and criterion. Presence in a crosswalk is never evidence of completion.

## 2. Corrected RV-02 reviewer competence dependency

| Target | Relationship type | Correct dependency / record | Explicit exclusion |
|---|---|---|---|
| RV-02 competence assessment | UPSTREAM PREREQUISITE | RV-01 appointing authority; RV-05 defined review scope; RV-13 approved criteria/protocol | A-U-06 is not a competence prerequisite |
| RV-02 competence assessment | DIRECT CLOSURE EVIDENCE | Blank T-02 assessment populated only in a separately authorized process with independently verified qualifications, criteria, verifier and protected references | A draft/CV/self-attestation alone is not verification |
| A-U-06 consolidated review | DOWNSTREAM DECISION | Completed independent review package, U-ALL-01, applicable RV-17 decision record | A-U-06 cannot be used to establish RV-02 eligibility |

## 3. Corrected B-10 activity-runbook relationships

B-10/P8 closure must be demonstrated by a separately approved, activity-specific collection plan/runbook and exact-scope authorization package, not by general review documentation.

| Related item | Relationship type to B-10 | Treatment |
|---|---|---|
| Activity-specific runbook, source/target/environment, tools and versions, collection steps, limits, minimization, stop/abort conditions, contacts and time window | DIRECT CLOSURE EVIDENCE | Required B-10/P8 artifact; currently NOT PREPARED |
| RV-13 approved criteria/review protocol | UPSTREAM PREREQUISITE where the activity's evidence must be evaluated against approved criteria | Separate approval; does not itself close B-10 |
| RV-16 review report/escalation route | SUPPORTING/CONTEXTUAL CONTROL | Review-output routing; not the collection runbook |
| RV-21/P0 owner governance | UPSTREAM PREREQUISITE | Owner-reserved governance prerequisite; never a runbook artifact |
| RV-22/30N reconsideration | GLOBAL STOP CONDITION and potentially DOWNSTREAM DECISION | Not direct B-10 closure evidence; no-go remains controlling |
| B-12 exact authorization and required distinct-person decisions | UPSTREAM PREREQUISITE / separate gate | No activity starts merely because a runbook is drafted |

B-10 remains NOT PREPARED. B-12 remains NOT PREPARED. No collection activity is authorized.

## 4. P7/B-11 operational-readiness record schema

P7 operational readiness is distinct from P6 evidence repository and custody readiness. Create one future blank **Operational Readiness Assessment Record (ORAR)** with these mandatory fields:

1. Record identity: ORAR ID, schema version, status, prepared date/time and trusted-time source reference.
2. Exact activity binding: activity ID, purpose, source/target, environment class, scope, exclusions, proposed window and runbook version/digest.
3. Backup and recovery: backup owner, backup/PITR design reference, latest separately authorized restore evidence reference, recovery objectives, limitations and acceptance authority.
4. Monitoring and resource controls: monitoring coverage, alert ownership, capacity/resource ceilings, throttling, saturation thresholds and stop triggers.
5. Change/failover coordination: change freeze or coordination reference, failover/maintenance dependencies, escalation contacts and rollback/abort ownership.
6. Incident response: incident commander role, security/privacy/DBA escalation, notification path, severity thresholds and emergency stop authority.
7. Operational window: proposed start/end with timezone, staffing/coverage, expiry, blackout constraints and renewal rule.
8. Dependency register: each prerequisite ID, relationship type, controlling source, exact status and decision/reference; P6 custody controls must be shown as separate dependencies, not as B-11 proof.
9. Objective readiness criteria: criterion ID/version, evidence expected, pass/fail/unknown state, verifier and rationale.
10. Residual risks and exceptions: risk ID, impact, mitigation, owner role, expiry and competent risk-acceptance decision reference (if separately authorized).
11. Decision: READY / NOT READY / BLOCKED / NOT ASSESSED; decision authority, scope, conditions, expiry, signature and trusted-time reference.
12. Change control: supersedes, source versions/digests, revision reason, revalidation triggers and audit references.

The ORAR must include distinct evidence for backup/PITR/restore, monitoring/resource limits, change/failover coordination, incident/abort contacts and exact activity window. A populated ORAR would still not authorize execution; exact activity authorization remains a separate gate.

### B-11 relationship classification

| Related item | Relationship type | Boundary |
|---|---|---|
| ORAR and its objective operational criteria/evidence | DIRECT CLOSURE EVIDENCE | Direct B-11/P7 closure path |
| RV-08 protected repository | SUPPORTING/CONTEXTUAL CONTROL or separate UPSTREAM PREREQUISITE where evidence handling requires it | P6; not operational-readiness proof |
| RV-09 custodian/deputy | SUPPORTING/CONTEXTUAL CONTROL or separate UPSTREAM PREREQUISITE where custody is required | P6; not operational-readiness proof |
| RV-16 review report/escalation route | SUPPORTING/CONTEXTUAL CONTROL | P10 review output route; not B-11 proof |
| RV-22/30N | GLOBAL STOP CONDITION / DOWNSTREAM DECISION | No-go remains binding; not B-11 closure evidence |

B-11/P7 remains NOT PREPARED. The ORAR is a blank schema only; no readiness assessment has been performed.

## 5. Distinct A-U-01–A-U-05 approval decision record schema

Use a separate immutable record instance for each approval ID. The generic schema below is an index/record specification, not a delegated approval or replacement for any authority's required instrument.

Required fields for each distinct decision:
- Decision record ID; approval ID; schema version; status; supersedes/revision reference.
- Exact decision subject and bounded scope, including exclusions and applicable environment.
- Competent decision authority identity/role, source of authority/delegation, authority validity and independent verification reference.
- Proposer/preparer and technical owner; separation-of-duties/conflict declaration; distinct-person check.
- Governing criterion/policy version and decision standard.
- Supporting evidence IDs, exact artifact versions/digests and provenance references; distinguish proposal inputs from signed decision outputs.
- Review/consultation records, dissent, assumptions, limitations and unresolved exceptions.
- Decision value: APPROVE / REJECT / DEFER / CONDITIONAL, with rationale and explicit conditions.
- Effective time, expiry/review date, trusted-time reference, signature/seal validation reference and revocation/supersession conditions.
- Required implementation/test/production boundaries; an approval does not itself grant A-U-08, A-U-09 or P9/B-14.
- Register update reference and independent verification of record completeness.

Approval-specific binding:

| Approval | Decision subject | Evidence relationship |
|---|---|---|
| A-U-01 | PostgreSQL major/minor support and update policy | U-F02-01/U-F02-03/U-F02-04 and authoritative source/topology attestations are supporting inputs; the signed A-U-01 decision record is the decision output |
| A-U-02 | Trust root/revocation/CRL source/freshness/time/rotation policy | Proposed trust/revocation package and U-F01-02/U-F01-03/U-F01-06 support the decision; signed A-U-02 decision record is the decision output |
| A-U-03 | Node/driver/TLS/OpenSSL stack and update policy | U-F01-04/U-F01-05 and U-F02-01–U-F02-04 are supporting technical inputs as applicable |
| A-U-04 | Exact SQL registry/dependency scope | U-F03-01/U-F03-02 are proposed registry and dependency-review inputs |
| A-U-05 | Dedicated role/effective privilege matrix | U-F03-03–U-F03-06 are proposed role, grant, mapping and visibility evidence inputs |

A-U-01–A-U-05 each remain OPEN. Their decision records do not use the T-10 A-U-06/A-U-07/U-ALL-02 records as substitutes. T-10 remains reserved for its defined downstream decisions; this generic schema is a distinct upstream approval-record specification. No decision instrument is populated or signed.

## 6. U-F01-01 / A-U-02 proposal-versus-output correction

For unambiguous semantics, **U-F01-01 is a proposed PKI/trust/revocation mechanism decision package awaiting A-U-02**, not an already-approved decision output. It must include proposal version, scope, alternatives, rationale, trust-root/revocation design, source references, freshness/time/rotation considerations, risks and submission reference.

A-U-02 is the separate competent-authority decision record. If A-U-02 is later approved, its signed/version-bound decision record is a distinct decision output linked to the submitted U-F01-01 proposal version. The proposal does not prove approval; the decision output does not retroactively change the proposal's status.

Canonical U-F01-01 status remains OPEN. A-U-02 remains OPEN. No approval is implied.

## 7. Corrected status and source-of-truth rules

The following per-RV statuses are transcribed from Stage 32M without normalization:

| RV ID | Controlling Stage 32M status |
|---|---|
| RV-01 | NOT ESTABLISHED |
| RV-02 | NOT PREPARED |
| RV-03 | NOT PREPARED |
| RV-04 | NOT PREPARED |
| RV-05 | NOT PREPARED |
| RV-06 | NOT PREPARED |
| RV-07 | NOT PREPARED |
| RV-08 | BLOCKED |
| RV-09 | BLOCKED |
| RV-10 | NOT PREPARED |
| RV-11 | OPEN / NOT ACCEPTED |
| RV-12 | DOCUMENTARY VERSION AVAILABLE; formal source freeze NOT APPROVED |
| RV-13 | NOT PREPARED |
| RV-14 | NOT AUTHORIZED |
| RV-15 | NOT ESTABLISHED FOR THIS HANDOFF |
| RV-16 | NOT PREPARED |
| RV-17 | OPEN |
| RV-18 | OPEN |
| RV-19 | OPEN |
| RV-20 | OPEN |
| RV-21 | OPEN / NOT ESTABLISHED |
| RV-22 | FAIL / NO-GO |

Stage 32M is the source for this reviewer/handoff gap snapshot. If the controlling live register is subsequently revised, a new dated/version-bound snapshot must cite that revision; never silently normalize or overwrite an individual status.

All blocker, evidence, approval and gate states remain controlled by their respective canonical registers. Aggregate prose such as “all RV gaps open” must not replace the per-ID state table.

## 8. Corrected crosswalk excerpt with typed relationships

| Target | Relationship type | Source / record | Current state |
|---|---|---|---|
| RV-02 | UPSTREAM PREREQUISITE | RV-01, RV-05, RV-13 | NOT PREPARED |
| RV-02 | DIRECT CLOSURE EVIDENCE | T-02 competence assessment (blank) | NOT PERFORMED |
| A-U-06 | DOWNSTREAM DECISION | U-ALL-01 and RV-17/T-10 A-U-06 | OPEN |
| B-10/P8 | DIRECT CLOSURE EVIDENCE | Activity-specific collection runbook | NOT PREPARED |
| B-10/P8 | UPSTREAM PREREQUISITE | RV-13 approved criteria; RV-21 P0 governance | NOT PREPARED / OPEN |
| B-10/P8 | SUPPORTING/CONTEXTUAL CONTROL | RV-16 report/escalation route | NOT PREPARED |
| B-10/P8 | GLOBAL STOP CONDITION | RV-22 / 30N | FAIL / NO-GO |
| B-11/P7 | DIRECT CLOSURE EVIDENCE | ORAR and its operational evidence | NOT PREPARED |
| B-11/P7 | SUPPORTING/CONTEXTUAL CONTROL | RV-08/RV-09 P6 custody; RV-16 P10 report route | BLOCKED / NOT PREPARED |
| U-F01-01 | SUPPORTING INPUT / PROPOSAL | Proposed trust/revocation mechanism package | OPEN |
| A-U-02 | DOWNSTREAM DECISION | Separate signed approval record | OPEN |

## 9. Revalidation and acceptance criteria for this documentation correction

- 32R-F01: PASS at documentary mapping level — A-U-06 removed from RV-02 prerequisites.
- 32R-F02: PASS at documentary mapping level — B-10 links are typed; RV-21 is upstream governance, RV-22 global stop/downstream, RV-16 contextual.
- 32R-F03: PASS at schema-definition level — separate ORAR/P7 criteria defined; P6 and P10 controls cannot substitute.
- 32R-F04: PASS at schema-definition level — generic distinct A-U-01–A-U-05 decision-record schema and per-approval bindings defined.
- 32R-F05: PASS at semantic-definition level — U-F01-01 is explicitly a proposal awaiting A-U-02; no approval implied.
- 32R-F06: PASS at documentary mapping level — controlled relationship vocabulary and typed examples defined.
- 32R-F07: PASS at snapshot level — all 22 Stage 32M individual statuses are retained verbatim in a per-ID table.

These are documentation-correction results only. They do not establish actual readiness, evidence, authority, approval, operational capability or gate passage. A later independent re-review is required before the template package can be declared semantically accepted.

## 10. Blank-form and status preservation

All T-01–T-10 fields remain blank. The ORAR and A-U-01–A-U-05 schema are specifications only; no records were instantiated, populated, signed, approved or verified. No Stage 32R finding is treated as a real-world control failure or operational finding closure.

Unchanged governing status:
- P0 NOT SATISFIED.
- RV-01–RV-22 retain the exact individual Stage 32M statuses in Section 7 above.
- All 18 canonical evidence items remain OPEN.
- B-01–B-14 remain outstanding.
- A-U-01–A-U-07 remain OPEN.
- A-U-08/A-U-09 remain NOT AUTHORIZED.
- P9/B-14 disposable-test authorization remains NOT GRANTED.
- 30L A-01 remains NOT PREPARED.
- 30L A-04 remains BLOCKED — F02 OPEN.
- 30N remains FAIL / NO-GO.

No reviewer/authority/custodian appointment, identity or credential verification, access provisioning, evidence acquisition/transfer/acceptance, testing, script/build/query execution, production connection, implementation, CI/database change, migration, role/grant change, merge or deployment occurred or was authorized. Preserve the existing `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`; do not weaken, bypass or repurpose it.

**STAGE 2AZ.3.32S DOCUMENTARY CORRECTIONS COMPLETE — SEVEN STAGE 32R SEMANTIC FINDINGS ADDRESSED AT DOCUMENTATION/SCHEMA LEVEL; RV-02 DEPENDENCY DIRECTION CORRECTED; B-10 RELATIONSHIPS TYPED; DISTINCT P7 ORAR DEFINED; A-U-01–A-U-05 DECISION RECORD SCHEMA DEFINED; U-F01-01 CLARIFIED AS A PROPOSAL AWAITING A-U-02; CONTROLLED RELATIONSHIP VOCABULARY ADDED; 22 INDIVIDUAL RV STATUSES PRESERVED. ALL FORMS REMAIN BLANK. NO GOVERNANCE STATUS OR AUTHORITY CHANGED. 30N FAIL / NO-GO REMAINS ACTIVE.**
