# Production Read-Only Inspector — P0 Owner Package Intake-to-Review Responsibility and Segregation-of-Duties RACI Matrix

Stage: **2AZ.3.32E — P0 OWNER PACKAGE INTAKE-TO-REVIEW RESPONSIBILITY AND SEGREGATION-OF-DUTIES RACI MATRIX**
Branch: `work/wp-01-owner-isolation-stage-2ae`
Predecessors: Stage 32A owner-input gap register; 32B blank owner submission template and evidence-binding matrix; 32C fail-closed preflight checklist; 32D controlled submission/receipt/version-integrity protocol.
Disposition: **ROLE MODEL AND RESPONSIBILITY ALLOCATION DOCUMENTED ONLY. NO PERSONS OR AUTHORITIES WERE APPOINTED OR VERIFIED. NO PACKAGE WAS SUBMITTED OR REVIEWED. P0 NOT SATISFIED; B-01 OPEN / NOT ESTABLISHED; 30N FAIL / NO-GO.**

## 1. Purpose and limitations

This document defines a proposed responsibility model for a future, separately authorized P0 owner-package lifecycle. It identifies role-level accountability and segregation requirements for preparation, submission, receipt, custody, integrity verification, independent review, owner decision, risk acceptance, change control, withdrawal and records management.

It does not name or appoint people, create delegations, establish authority, approve a submission channel, assign actual risk ownership, or evidence that any required role exists. A role may be treated as filled only after a competent authority issues and the appropriate verifier validates a current, decision-specific appointment or delegation.

The RACI model is a governance design aid. It is not a substitute for the applicable policy, legal authority, formal appointment, owner decision or separate activity authorization.

## 2. RACI legend and application rules

- **R — Responsible:** performs the defined task under valid authority.
- **A — Accountable:** owns the outcome and makes or secures the required decision. Each activity has exactly one A role in this proposed model.
- **C — Consulted:** provides input before completion; consultation is recorded where material.
- **I — Informed:** receives the outcome or status through an authorized channel.
- **—:** no routine role in that activity.

Rules:
1. RACI letters do not appoint a person or grant permission. All assignments remain role placeholders until formally appointed and verified.
2. A single accountable role is shown per row to avoid divided or ambiguous accountability. Where the competent authority's actual structure differs, the matrix must be formally revised before use.
3. The same natural person must not occupy incompatible roles merely to make the matrix appear complete. Conflicts and required separation must be independently assessed.
4. The accountable owner decides the P0 owner matters. A reviewer cannot decide for the owner. A custodian cannot approve content. A submitter cannot alter the signed package. A risk owner cannot accept risk unless separately vested with that specific authority.
5. Technical/test/production authorization remains outside this RACI and requires its own approvals and gates.
6. If no valid appointee exists for an A or R role, the activity is **BLOCKED / NOT ASSIGNED**; do not infer a substitute.

## 3. Role catalogue — placeholders only

| Role ID | Role | Core responsibility | Appointment/authority evidence required before use |
|---|---|---|---|
| ROLE-OWN | Accountable P0 owner / competent decision-maker | Owns P0 decisions, purpose, scope, boundary, exclusions, risk governance and formal owner outcome | Verified identity, governing authority and decision-specific appointment/mandate |
| ROLE-DEL | Authorized owner delegate (conditional) | Acts only within a written, current and revocable delegation | Verified identity; signed delegation with decision, scope, effective period, conditions and revocation route |
| ROLE-SUB | Authorized package submitter | Transmits exact finalized package and manifest without changing content | Verified identity and owner-authorized submission mandate |
| ROLE-CUS | Receiving custodian | Receives, inventories, preserves, records custody and acknowledges receipt facts only | Formal custodian appointment, repository/channel authority and custody procedure |
| ROLE-IVF | Independent integrity verifier | Verifies package inventory, digest, signature, timestamp and provenance evidence | Competence, independence, appointment and approved verification method |
| ROLE-REV | Independent P0 reviewer | Reviews completeness, authority, contradictions, evidence bindings and preflight criteria | Formal reviewer appointment, competence, independence and conflict clearance |
| ROLE-GOV | Competent governance decision authority | Makes formal governance disposition under applicable governance rules | Governing instrument and decision-specific authority |
| ROLE-RSK | Accountable risk owner | Owns assigned risk statements, treatment plans and escalation | Risk-domain appointment and documented scope |
| ROLE-RAC | Competent residual-risk acceptance authority | Accepts or rejects specified residual risks where policy grants that authority | Explicit risk-acceptance authority and applicable policy; may not be assumed to be ROLE-RSK |
| ROLE-REC | Records/security authority | Defines approved channel, repository, classification, retention, access, audit and trusted-time controls | Formal records/security mandate |
| ROLE-CTL | Change-control authority | Controls revision, supersession, withdrawal, expiry and status history | Formal change-control mandate and scope |

ROLE-DEL is optional and does not replace ROLE-OWN's accountability unless a governing instrument explicitly permits delegation of the relevant decision. Any such delegation must be documented and verified; the model must then identify the precise decision delegated.

## 4. Lifecycle RACI matrix

| # | Activity / deliverable | OWN | DEL | SUB | CUS | IVF | REV | GOV | RSK | RAC | REC | CTL |
|---:|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| 1 | Establish P0 mandate, business purpose and decision scope | A/R | C | I | — | — | C | C | C | C | I | — |
| 2 | Verify owner identity and decision authority | A | R* | — | — | C | C | C | — | — | I | — |
| 3 | Issue/verify any owner delegation | A | R* | I | — | C | C | C | — | — | I | — |
| 4 | Define environment class, system boundary, exact scope and exclusions | A/R | C* | I | — | — | C | C | C | — | I | — |
| 5 | Identify risk owners, risk method and escalation route | A | C* | I | — | — | C | C | R | C | I | — |
| 6 | Decide target-selection policy and prohibited inferences | A/R | C* | I | — | — | C | C | C | — | I | — |
| 7 | State residual-risk decisions and acceptance conditions | C | C* | I | — | — | C | C | R | A | I | — |
| 8 | Prepare blank-to-completed owner decision package | A | R* | C | — | — | C | I | C | C | C | C |
| 9 | Assemble evidence crosswalk and source references | A | C* | R | — | C | C | I | C | C | C | — |
| 10 | Approve submission channel, repository and handling controls | C | — | I | C | C | I | A | — | — | R | — |
| 11 | Authorize exact package transmission and recipient | A | R* | R | I | — | I | C | — | — | C | — |
| 12 | Transmit frozen package and manifest | A | C* | R | I | — | I | — | — | — | C | — |
| 13 | Receive, inventory and preserve exact submitted bytes | I | — | I | A/R | C | I | — | — | — | C | — |
| 14 | Verify artifact/package digests, signature and trusted time | I | — | I | C | A/R | I | — | — | — | C | — |
| 15 | Record and resolve receipt/custody exceptions | I | — | C | A/R | R | I | C | — | — | C | C |
| 16 | Refer exact verified receipt to independent reviewer | I | — | I | R | C | A | I | — | — | C | — |
| 17 | Conduct independent P0 preflight and document findings | I | — | I | C | C | A/R | I | C | C | C | — |
| 18 | Respond to findings and prepare a corrected owner revision | A | R* | R | I | C | C | I | C | C | C | C |
| 19 | Decide P0 owner outcome and conditions | A/R | C* | I | — | — | C | C | C | C | I | — |
| 20 | Make formal governance disposition under governing rules | C | I | I | — | C | C | A/R | C | C | I | — |
| 21 | Approve and record residual-risk acceptance (where applicable) | C | I | I | — | — | C | C | R | A | I | — |
| 22 | Control revision, expiry, review, supersession or withdrawal | A | C* | I | C | C | C | C | C | C | C | R |
| 23 | Preserve decision, review, custody and audit records | I | — | I | R | C | C | I | I | I | A | C |
| 24 | Communicate final status and restrictions to authorized stakeholders | A | C* | I | I | I | C | R | I | I | C | C |

* ROLE-DEL is conditional. It may perform only the expressly delegated portion of the task; it is not automatically R or A. The accountable role remains as shown unless a governing instrument explicitly and validly reallocates accountability.

## 5. Mandatory segregation-of-duties constraints

The following separations are required in the proposed model unless a competent governing authority documents a justified alternative that preserves equivalent independent control. A claimed exception cannot waive a legal, policy or security requirement.

| Separation ID | Incompatible combination / control | Required safeguard |
|---|---|---|
| SOD-01 | Owner decision-maker and independent reviewer | Reviewer must be a different, independently appointed person; no self-review of the owner's decision |
| SOD-02 | Package submitter and receiving custodian | Prefer distinct people; if unavoidable under an approved exception, independent receipt verification and immutable transfer logs are mandatory |
| SOD-03 | Custodian and independent integrity verifier | Independent verification of the preserved received bytes; custodian cannot self-certify all integrity controls |
| SOD-04 | Risk owner and residual-risk acceptance authority | Separate competent acceptance decision unless policy explicitly authorizes the same role and independent challenge is documented |
| SOD-05 | Package author/editor and final signature verifier | Signature and digest verification must be performed independently of artifact preparation |
| SOD-06 | Owner delegate and delegation issuer/verifier | Delegate cannot create or self-validate their own authority |
| SOD-07 | Governance decision authority and technical operator | Governance disposition does not arise from operational convenience or operator action |
| SOD-08 | Records custodian and records-policy approver | Repository/control owner must not unilaterally self-approve the adequacy of its own controls |
| SOD-09 | Reviewer and finding-closure evidence author | Reviewer independently evaluates closure evidence; submitter response alone does not close a finding |
| SOD-10 | Change initiator and supersession/withdrawal approver | Changes require authorized approval, preserved history and independent validation of affected version links |

No actual exception is granted by listing these controls. If the required distinct people or controls are unavailable, record **NOT SATISFIED / BLOCKED** and keep the relevant gate open.

## 6. Decision rights and non-delegable boundaries

1. P0 purpose, environment, boundary, scope, exclusions, target-selection policy, constraints and owner outcome must be decided by the competent owner or a delegate whose exact authority is independently established.
2. Residual-risk acceptance belongs only to the authority identified by the governing risk policy for that risk. Being named a risk owner does not automatically confer acceptance authority.
3. A custodian's receipt acknowledgement records delivery/inventory/integrity facts only; it cannot accept content or risk.
4. An integrity verifier reports technical verification results; it cannot validate business purpose or decide P0.
5. An independent reviewer issues findings and a bounded recommendation; it cannot replace owner judgment or grant activity authorization.
6. A governance authority makes only the decisions within its governing mandate. It cannot infer technical compliance from a completed form.
7. No role in this matrix can use this P0 process to grant production access, run tests, collect evidence, use credentials, alter a database, merge code or deploy.
8. Any delegation must specify what is delegated, to whom, for what period, under what conditions, with what limitations and revocation process. Silence does not delegate.

## 7. Role appointment and readiness register — intentionally blank

| Role ID | Named appointee | Appointment/delegation reference | Scope and effective period | Identity/authority verified by | Conflict assessment | Status |
|---|---|---|---|---|---|---|
| ROLE-OWN | [NOT APPOINTED] | [NOT PROVIDED] | [NOT ESTABLISHED] | [NOT VERIFIED] | [NOT ASSESSED] | OPEN |
| ROLE-DEL | [NOT APPOINTED / OPTIONAL] | [NOT PROVIDED] | [NOT ESTABLISHED] | [NOT VERIFIED] | [NOT ASSESSED] | OPEN |
| ROLE-SUB | [NOT APPOINTED] | [NOT PROVIDED] | [NOT ESTABLISHED] | [NOT VERIFIED] | [NOT ASSESSED] | OPEN |
| ROLE-CUS | [NOT APPOINTED] | [NOT PROVIDED] | [NOT ESTABLISHED] | [NOT VERIFIED] | [NOT ASSESSED] | OPEN |
| ROLE-IVF | [NOT APPOINTED] | [NOT PROVIDED] | [NOT ESTABLISHED] | [NOT VERIFIED] | [NOT ASSESSED] | OPEN |
| ROLE-REV | [NOT APPOINTED] | [NOT PROVIDED] | [NOT ESTABLISHED] | [NOT VERIFIED] | [NOT ASSESSED] | OPEN |
| ROLE-GOV | [NOT APPOINTED] | [NOT PROVIDED] | [NOT ESTABLISHED] | [NOT VERIFIED] | [NOT ASSESSED] | OPEN |
| ROLE-RSK | [NOT APPOINTED] | [NOT PROVIDED] | [NOT ESTABLISHED] | [NOT VERIFIED] | [NOT ASSESSED] | OPEN |
| ROLE-RAC | [NOT APPOINTED] | [NOT PROVIDED] | [NOT ESTABLISHED] | [NOT VERIFIED] | [NOT ASSESSED] | OPEN |
| ROLE-REC | [NOT APPOINTED] | [NOT PROVIDED] | [NOT ESTABLISHED] | [NOT VERIFIED] | [NOT ASSESSED] | OPEN |
| ROLE-CTL | [NOT APPOINTED] | [NOT PROVIDED] | [NOT ESTABLISHED] | [NOT VERIFIED] | [NOT ASSESSED] | OPEN |

The register is a status snapshot of this documentation stage, not a request for the user to nominate people in chat and not evidence that an organization has made appointments.

## 8. RACI completeness and conflict review checklist

A future governance owner must verify all items before this RACI is adopted for actual use:

- [ ] Governing policy and organizational decision rights support each A assignment.
- [ ] Exactly one accountable role is defined for every activity; any variance is formally approved.
- [ ] Each R role has competence, capacity, access and authority to perform the assigned task.
- [ ] All required role appointments and delegations are authentic, current, scoped and revocable.
- [ ] Identity verification is independent and recorded.
- [ ] Conflicts of interest and incompatible role combinations are assessed.
- [ ] The reviewer is independent of owner decision, package authorship and evidence collection as required.
- [ ] Risk ownership is distinguished from residual-risk acceptance authority.
- [ ] Custody, integrity verification and substantive review remain distinct.
- [ ] Channel/repository/security controls have an accountable authority and responsible operator.
- [ ] Substitution, absence, escalation and role-vacancy rules are formally established.
- [ ] Changes to roles or delegation trigger reassessment of affected decisions and prior actions.
- [ ] Stakeholder communication is limited to authorized recipients and does not disclose protected material.
- [ ] RACI adoption itself is versioned, approved and retained under the applicable records policy.

A blank or unchecked item is not a pass. If the matrix conflicts with governing policy, governing policy controls and this matrix must be corrected before use.

## 9. Role changes, vacancy, revocation and audit trail

- Every appointment and delegation must have an issuer, unique reference, scope, effective period, conditions and revocation method.
- Role vacancy or loss of authority immediately blocks affected activities until a valid replacement is appointed and verified.
- Revocation, expiry, suspension or conflict discovery must be recorded and propagated to relevant decision and custody records.
- A replacement does not inherit prior authority or approvals by implication.
- Changes to ROLE-OWN, ROLE-REV, ROLE-CUS, ROLE-IVF or ROLE-RAC require reassessment of independence, decision validity, custody integrity and affected findings.
- RACI revisions must have unique version, author, approver, effective date, change rationale, supersession link and integrity record.
- Preserve prior RACI revisions; never overwrite historical responsibility assignments.
- No appointment or revocation is performed by this document.

## 10. Relationship to prior stages

- **32A:** defines P0-01–P0-12 owner inputs and exact gaps.
- **32B:** supplies the blank owner-authored decision package and field-to-evidence binding template.
- **32C:** defines fail-closed preflight, contradiction and non-acceptance criteria.
- **32D:** defines controlled submission, receipt, custody, version integrity and review referral.
- **32E:** assigns proposed role-level accountability and separation across that lifecycle.

These documents form a documentary workflow, not a completed governance process. A blank RACI does not prove the roles are staffed; a completed RACI does not prove authority unless supported by verified appointments.

## 11. Current status and authorization boundary

Preserved status:
- P0 **NOT SATISFIED**; B-01 **OPEN / NOT ESTABLISHED**.
- B-02 OPEN; B-03 OPEN / TEST NOT AUTHORIZED; B-04 OPEN; B-05 OPEN / A-04 BLOCKED — F02 OPEN; B-06 OPEN; B-07 OPEN / TEST NOT AUTHORIZED.
- B-08/B-09 BLOCKED; B-10/B-11/B-12 NOT PREPARED; B-13 NOT PREPARED / NOT AUTHORIZED; B-14 NOT GRANTED.
- All 18 canonical evidence IDs OPEN.
- A-U-01–A-U-07 OPEN; A-U-08/A-U-09 NOT AUTHORIZED.
- 30L A-01 NOT PREPARED; A-04 BLOCKED — F02 OPEN.
- 30N **FAIL / NO-GO**.

No owner, delegate, submitter, custodian, verifier, reviewer, governance authority, risk owner, risk-acceptance authority, records/security authority or change-control authority was appointed or verified in this stage.

## 12. Non-execution boundary

Documentation-only. No external person or owner was contacted; no appointment, delegation, identity or authority was verified; no package was submitted, received or reviewed; no repository/channel/custodian was created or designated; no evidence was collected.

No tests, scripts, builds, queries, credentials, production access, implementation, CI/database changes, migrations, role/grant changes, merge or deployment were performed or authorized.

The existing `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts` remains unchanged and must not be weakened, bypassed or repurposed.

## 13. Final disposition

**STAGE 2AZ.3.32E COMPLETE — ROLE CATALOGUE, LIFECYCLE RACI MATRIX, SEGREGATION-OF-DUTIES CONSTRAINTS, DECISION-RIGHT BOUNDARIES, BLANK APPOINTMENT REGISTER, READINESS CHECKLIST AND ROLE-CHANGE CONTROLS DOCUMENTED. NO PERSONS OR AUTHORITIES WERE APPOINTED OR VERIFIED; NO PACKAGE WAS SUBMITTED OR REVIEWED. P0 REMAINS NOT SATISFIED; B-01 REMAINS OPEN / NOT ESTABLISHED; B-02–B-14 RETAIN THEIR INDIVIDUAL STATES; ALL 18 CANONICAL EVIDENCE ITEMS REMAIN OPEN; A-U-01–A-U-07 REMAIN OPEN; A-U-08/A-U-09 REMAIN NOT AUTHORIZED; P9/B-14 REMAINS NOT GRANTED; 30N FAIL / NO-GO REMAINS ACTIVE. NO TEST, EVIDENCE ACQUISITION, PRODUCTION ACCESS OR EXECUTION AUTHORITY IS CREATED.**

Recommended next stage: **32F — P0 Governance Workflow Gate-Transition and Decision-State Model**, documentation-only, to define permissible state transitions from draft through submitted, received, verified, independently reviewed, owner-decided, governance-recorded, expired, withdrawn and superseded; include explicit guard conditions and forbidden transitions so no administrative event can silently close B-01 or lift 30N NO-GO.
