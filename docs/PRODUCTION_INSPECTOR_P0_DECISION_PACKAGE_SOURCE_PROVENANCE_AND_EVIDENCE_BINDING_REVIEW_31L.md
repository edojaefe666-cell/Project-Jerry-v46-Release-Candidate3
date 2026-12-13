# Production Read-Only Inspector — P0 Decision-Package Source-Provenance and Evidence-Binding Review

Stage: **2AZ.3.31L — P0 DECISION-PACKAGE SOURCE-PROVENANCE AND EVIDENCE-BINDING REVIEW**  
Branch: `work/wp-01-owner-isolation-stage-2ae`  
Review basis: 31J P0 readiness review; 31K field-level completeness and contradiction checklist; 30Z prioritized blocker-resolution roadmap; 30N consolidated evidence-acquisition exit gate; canonical 29U evidence/approval dossier; 30L activity readiness/authorization matrix; 31H/31I consolidated gate reconciliation and independent documentary audit.  
Disposition: **DOCUMENTARY REVIEW COMPLETE — SOURCE-PROVENANCE AND EVIDENCE-BINDING RULES DEFINED FOR A FUTURE P0 PACKAGE; NO OWNER DECISION, SIGNED APPROVAL, SIGNER IDENTITY PACKAGE OR SUPPORTING EVIDENCE PACKAGE HAS BEEN PROVIDED OR ACCEPTED; P0 NOT SATISFIED; B-01 OPEN / NOT ESTABLISHED; 30N FAIL / NO-GO ACTIVE.**

## 1. Purpose and authority boundary

This report defines how future supporting records must be sourced, authenticated, checked for authority and provenance, versioned, integrity-protected, and bound to the exact P0 owner decision. It follows the field-level requirements and contradiction tests in 31K.

This is a documentation standard, not an evidence submission or acceptance decision. It does not:
- make the owner's business, scope, environment, boundary, exclusion, risk or target-policy decisions;
- identify or appoint an owner, delegate, signer, reviewer, custodian or operator;
- establish that any source record, identity, signature, delegation, timestamp or attestation exists or is valid;
- select a candidate, endpoint, source, target, environment, technical stack or repository;
- accept residual risk, close B-01 or any other blocker, accept a canonical evidence item, or change any approval state;
- authorize testing, evidence acquisition, credential provisioning, production access, implementation or execution.

The accountable owner makes the substantive P0 decision. Source owners attest facts within their authority. Independent reviewers verify provenance, identity, authority, integrity, consistency and completeness. These roles are not interchangeable.

## 2. Governing source hierarchy

Apply the following hierarchy when assessing a future P0 package:

1. **30N** controls the global evidence-acquisition exit-gate decision and minimum B-01 proof. Its current result is FAIL / NO-GO.
2. **29U** controls canonical evidence and approval identifiers, required approval-record fields, evidence custody/integrity expectations and approval separation requirements.
3. **30L** controls activity-specific planning and authorization status, including A-01 candidate-source identification and the separate A-04 PostgreSQL compatibility plan.
4. **30Z** controls the P0–P10 dependency order and P0 hold point: no candidate selection or activity planning beyond templates before an approved, versioned, digest-bound owner scope decision.
5. **31J and 31K** define P0 package fields, completeness tests and contradiction checks. This 31L report defines source-provenance and evidence-binding rules; it does not amend the controlling records above.
6. **31H/31I** preserve the reconciled blocker/evidence/approval states and distinctions between governance decisions and activity controls.

A GitHub commit identifies repository content at a revision; it does not, by itself, prove the natural-person identity, organizational authority, informed approval or trusted-time basis of an owner decision. A chat acknowledgement, draft, template, CI result, file name, email display name, unsigned PDF or self-asserted role is not sufficient signer or decision proof.

## 3. Provenance record required for every supporting source

Every source record cited to support any P0 field should have a source-provenance entry containing, at minimum:

| Provenance element | Required content | Validation rule |
|---|---|---|
| Source record identity | Stable source-record ID; record type; title/description; issuing organization/system | Unique, unambiguous and traceable to the actual artifact |
| Origin and custodian | Originating authority/system; source owner; current custodian or authoritative retrieval channel | Source owner/custodian authority established; no reliance on unattributed copies |
| Original artifact reference | Protected repository/object reference; tenant/location as permitted; immutable version/object ID | Reference resolves to the exact artifact; access is controlled; public documentation contains no sensitive material |
| Revision and state | Version/revision; issued/effective date; status (draft, approved, superseded, revoked, expired) | Status and revision are explicit; draft or superseded material is not represented as current approval |
| Integrity | Cryptographic digest and algorithm; byte count or equivalent artifact identity; signature container/reference if applicable | Digest independently recomputed against the retrieved original bytes; mismatch blocks use |
| Issuer identity and authority | Named issuing natural person or authoritative service identity; role; organization; authority basis for the attestation | Issuer and authority are verified for the exact statement and effective period |
| Signature/approval | Signature or controlled approval record; signed payload scope; signer identity; verification result | Signature validates against the exact artifact or explicitly defined canonical payload |
| Time provenance | Issued/signed timestamp; time zone/UTC normalization; trusted-time source/basis; validation time | Time source and clock basis are stated and trustworthy for the decision; do not infer trusted time from file metadata or commit time |
| Scope applicability | P0 field(s) supported; system/environment/data boundary; applicability period; exclusions | Record supports the exact decision field and scope; adjacent or broader scope is not silently substituted |
| Supersession and revocation | Supersedes/superseded-by links; withdrawal/revocation state; effective interval; revalidation trigger | No stale, withdrawn, revoked or expired source is used as current proof |
| Retrieval and audit | Retrieval event/reference; retrieving verifier; date/time; method; protected audit entry | Reproducible retrieval and audit trail; retrieval does not modify the source |
| Limitations | Known gaps, assumptions, exceptions, unresolved contradictions and confidence | Limitations remain visible; unknown or unverifiable facts remain INDETERMINATE |

The public Git repository may hold non-secret source identifiers, references, status summaries and digests where permitted. It must not hold identity documents, credentials, private keys, signing secrets, private certificates, sensitive personal data or protected evidence bytes. Store those only in the separately approved protected repository under its controls; that repository is not selected or approved by this report.

## 4. Signer identity, role and delegation verification

For the P0 decision signer and each supporting attestation/approval, the future reviewer must verify:

1. **Natural-person identity:** identity is verified through an authoritative organizational or approved identity process. A display name, email address, username, Git author field or chat account alone is insufficient.
2. **Organizational role:** the person's role and organizational affiliation are confirmed from an authoritative record effective at the signing time.
3. **Decision-specific authority:** the role or instrument grants authority for the exact decision or attestation being signed, not merely general participation in the project.
4. **Validity interval:** authority was effective at the decision time and had not expired, been suspended or revoked.
5. **Delegation:** if delegated, retain a signed/controlled delegation record identifying delegator and delegate, authority basis, exact decision types and scope, effective date, expiry, conditions, revocation/supersession and audit trail. Delegation must explicitly cover the P0 owner decision; general assistance or project membership is not enough.
6. **Separation of duties:** compare signer identities across owner, DBA, PKI/security, runtime, records, reviewer, implementer, operator and custodian roles as applicable. Apply 29U's exact distinct-person requirements. A person cannot satisfy a distinct-person requirement by using multiple accounts, signatures, role labels or organizational aliases.
7. **Independent verification:** the verifier must not simply rely on the signer’s self-assertion. Record the verification method/reference in protected storage and expose only a non-secret verification reference in the decision manifest.
8. **Role changes:** any material change in role, delegation, employment, authority or status triggers revalidation; a previously valid signature does not automatically authorize a later or broader decision.

If identity, authority, delegation or separation cannot be verified, the related field/approval remains NOT ESTABLISHED or INDETERMINATE. Do not resolve a conflict by assuming the more senior title controls; obtain an authoritative decision from the proper governance channel.

## 5. Decision artifact and canonical binding model

A future P0 package should have one authoritative decision artifact and a separate manifest that binds its supporting records. The manifest is an index, not a substitute for the signed decision.

### 5.1 Decision identity tuple

The decision should be uniquely identified by a tuple containing:

- decision ID;
- decision artifact title/type;
- revision/version;
- decision status;
- decision date and effective interval;
- exact cryptographic digest and algorithm of the decision artifact;
- signer identity/authority verification reference;
- signature/approval artifact reference and verification result;
- trusted-time basis;
- supersession/revocation state.

All approval and attestation records must refer to the same decision ID, revision and digest when they approve that decision. A reference to “latest”, a moving branch, an unpinned URL, a mutable filename or an unspecified document version is not sufficient.

### 5.2 Supporting evidence binding tuple

Each supporting source must be bound using:

- evidence/source ID;
- exact artifact reference and immutable version;
- digest and algorithm;
- source issuer/owner and authority-verification reference;
- issue/effective/expiry dates and status;
- P0 field ID(s) supported;
- exact system/environment/boundary/scope applicability;
- decision ID/revision/digest to which it is submitted;
- relationship type: **supports**, **attests**, **constrains**, **records approval**, or **records independent verification**;
- known limitations and contradiction disposition;
- retrieval and verification record references.

The relationship type matters. A technical attestation may support an environment or boundary fact; it does not approve the owner's business purpose. An independent verification report may confirm a signature or digest; it does not become the owner decision. An approval record may approve a defined control; it does not automatically authorize a separate activity.

### 5.3 Change and invalidation rules

- Any change to decision content, scope, boundary, exclusions, environment, target-selection policy, risk ownership, residual-risk process, signer authority or conditions requires a new decision revision and digest.
- Any approval bound to a prior digest is not silently carried forward to a changed decision. Obtain renewed approval from the required authority.
- Any changed supporting source, changed source revision, expired attestation, revoked delegation, changed environment, or changed technical fact triggers applicability review.
- A source that no longer supports the exact field/scope must be marked stale, superseded, withdrawn or inapplicable, with reason and reviewer record.
- Do not overwrite or delete prior decision/evidence records to hide history. Preserve supersession and revocation links in the protected audit record.
- If the effect of a change cannot be determined, the field is INDETERMINATE and P0 acceptance is blocked.

## 6. P0 field-to-source binding map

The following identifies the kinds of source evidence that may support each P0 field. These are required source classes, not claims that specific artifacts or authorities have been supplied or selected.

| P0 field | Supporting source classes | Required binding and authority checks | Current state |
|---|---|---|---|
| P0-01 Decision-maker and authority | Authoritative organization/role record; identity-verification reference; delegation instrument if applicable | Bind signer identity, role, authority, effective interval and delegation scope to exact decision ID/revision/digest | NOT ESTABLISHED |
| P0-02 Business purpose | Business/service mandate; documented assurance need; owner rationale | Source owner may attest business facts; accountable owner must expressly adopt the purpose in signed decision | NOT PROVIDED |
| P0-03 Environment class | Authoritative environment inventory/classification; system-owner attestation; applicable data classification | Bind each environment identifier, classification authority/date and actual system boundary; owner approves selected class | NOT SELECTED |
| P0-04 System boundary | Controlled architecture/inventory/interface/dependency records; system-owner attestations | Bind exact included/excluded components, interfaces, data domains and revision; reconcile dependencies and trust boundaries | NOT DEFINED |
| P0-05 Exact scope | Owner-authored scope statement; relevant technical/privacy/security constraints; data-minimization specification | Bind allowed purpose, information categories, limits and exclusions to the same decision revision; owner approves scope | NOT DEFINED |
| P0-06 Exclusions | Owner-authored prohibited-system/environment/data/operation list; mandatory domain restrictions | Bind explicit exclusions to boundary and scope; verify no source or dependency reintroduces excluded activity | NOT DEFINED |
| P0-07 Risk ownership | Risk register; role/authority records; escalation and risk governance policy | Bind each material risk to an accountable authority and escalation route; verify no unsupported or conflicting assignment | NOT ESTABLISHED |
| P0-08 Target-selection policy | Owner-authored selection criteria and change-control policy; source-provenance rules | Bind criteria and selection authority to decision; verify it does not itself identify a target or replace 30L A-01 | NOT DEFINED |
| P0-09 Residual-risk process | Risk assessment/acceptance policy; approval authority matrix; expiry/review/revocation controls | Bind who may accept which risk, conditions and time limits; verify authority and separation; no risk acceptance inferred | NOT DEFINED |
| P0-10 Constraints/prohibited inferences | Owner-approved constraints; applicable security, privacy, legal and technical control records | Bind prohibitions and gate hierarchy to exact scope; verify no override of 30N, P9, A-U-08/A-U-09 or activity controls | NOT APPROVED |
| P0-11 Versioned decision record | Controlled decision artifact; revision history; supersession/revocation register | Bind one authoritative revision, status, dates, conditions and digest; verify no competing current version | NOT PROVIDED |
| P0-12 Integrity and signer verification | Protected artifact object; signature/approval record; digest manifest; trusted-time record; identity/authority verification | Recompute digest; verify signature against exact bytes/payload; verify signer authority and time; retain protected audit trail | NOT PROVIDED |

## 7. Validation sequence and disposition semantics

A future reviewer should apply the following sequence to every P0 field and the decision package as a whole:

1. **Resolve source:** obtain the exact artifact from its authoritative source or controlled repository; do not rely on an unattributed copy.
2. **Identify artifact:** record stable ID, issuer, revision, status, scope and immutable reference.
3. **Verify integrity:** independently recompute digest and compare with the submitted manifest; validate signature where applicable.
4. **Verify issuer and authority:** confirm identity, organizational role, decision-specific authority and effective period.
5. **Verify time:** validate issue/signing time against the stated trusted-time basis; check expiry, revocation and chronology.
6. **Verify scope applicability:** ensure source supports the exact P0 field, system boundary, environment, decision revision and time period.
7. **Bind to decision:** link the source to decision ID/revision/digest with a declared relationship type.
8. **Check consistency:** run 31K field-specific and cross-field contradiction checks; compare all approvals and attestations against the same canonical payload.
9. **Record independent disposition:** record reviewer, independence basis, review date/time, methods, results, limitations and unresolved discrepancies.
10. **Preserve history:** retain source revisions, verification results, supersession and revocation events in protected audit storage.

Use conservative statuses:
- **VERIFIED:** exact artifact, provenance, authority, integrity, time and scope all verified for the stated relationship.
- **PARTIALLY VERIFIED:** some elements verified, but one or more mandatory elements are missing; cannot satisfy P0.
- **NOT VERIFIED:** required validation not performed or source cannot be authenticated.
- **STALE / REVOKED / SUPERSEDED:** source was once valid or submitted but is no longer current for this decision.
- **CONTRADICTORY:** sources or fields conflict and the proper authority has not resolved the conflict.
- **INDETERMINATE:** missing, ambiguous, inaccessible or unverifiable facts prevent a reliable disposition.
- **NOT APPLICABLE:** permitted only with explicit rationale and approval by the authority competent to approve that applicability decision; never use as a silent omission.

A P0 field can be considered supported only when all mandatory source checks for that field are VERIFIED, the owner has made the required substantive decision, and the decision artifact itself passes signer, integrity and binding validation. A verified supporting source alone does not close a P0 field.

## 8. Approval and evidence custody controls

Consistent with 29U:

- Each approval record must identify approval ID and control, named natural-person approver, verified organizational role and authority for the exact decision, identity-verification reference in protected storage, exact scope and canonical payload/evidence digest, decision and rationale, timestamp with trusted-time basis, conditions, expiry, revocation/supersession status, signed-artifact evidence ID/digest, and distinct-person/separation-of-duties check.
- Owner and DBA approvals, where both required, must bind the same canonical payload digest and be from distinct natural persons under the applicable 29U rules.
- The operator and independent run reviewer must be distinct natural persons for production inspection; implementers cannot independently approve their own implementation. Apply all other role-specific separation requirements in 29U.
- Store signed artifacts, identity-verification material and evidence bytes only in the separately approved protected repository. The public dossier may contain non-secret references and digests only.
- Evidence is not ACCEPTED until digest, provenance, scope, completeness and reviewer disposition have been checked. No P0 source or artifact is accepted by this report.
- A Git documentation commit is not a substitute for protected test evidence, a signed owner decision, or an immutable custody receipt.

## 9. Reconciliation with separate gates and activity controls

This provenance/binding standard does not merge or replace the following controls:

- **B-01/P0:** owner purpose, environment class, scope, exclusions, risk ownership, target-selection policy and residual-risk process; remains OPEN / NOT ESTABLISHED.
- **30L A-01:** “Identify candidate source and authoritative owner”; remains NOT PREPARED. P0 target-selection policy is not candidate identification.
- **30L A-04:** PostgreSQL compatibility evidence plan; remains BLOCKED — F02 OPEN. A generic environment record or P0 decision cannot substitute for PostgreSQL version/build/topology/source-role evidence and DBA-signed scope decision.
- **29U canonical evidence:** all 18 evidence items remain OPEN; no source-binding template changes their state.
- **29U canonical approvals:** A-U-01–A-U-07 remain OPEN; A-U-08/A-U-09 remain NOT AUTHORIZED.
- **P9/B-14:** separate exact-scope disposable-test authorization remains NOT GRANTED.
- **30N:** global evidence-acquisition exit gate remains FAIL / NO-GO and must be formally reconsidered and explicitly changed by required authorities before any evidence-acquisition or test activity.
- **Production inspection:** separately prohibited absent A-U-09 and applicable exact-scope activity authorizations. Disposable-test authority, if separately granted later, does not authorize production.

All prerequisites remain conjunctive. No P0 provenance record, verified digest, identity check or owner decision by itself authorizes evidence acquisition, testing, credential provisioning, production access or execution.

## 10. Current disposition

| Control | Current state |
|---|---|
| P0 owner decision package | NOT PROVIDED / NOT SATISFIED |
| Supporting source-provenance package | NOT PROVIDED |
| Signer identity/authority verification package | NOT PROVIDED |
| Delegation evidence | NOT PROVIDED / NOT ESTABLISHED |
| Decision artifact signature/digest/trusted-time binding | NOT PROVIDED |
| P0-01 through P0-12 | Remain in the 31K states; no field closed by 31L |
| B-01–B-14 | ALL OUTSTANDING |
| 18 canonical evidence items | ALL OPEN |
| A-U-01–A-U-07 | OPEN |
| A-U-08 / A-U-09 | NOT AUTHORIZED |
| 30L A-01 | NOT PREPARED |
| 30L A-04 | BLOCKED — F02 OPEN |
| P9 / B-14 disposable-test authority | NOT GRANTED |
| Global 30N evidence-acquisition gate | **FAIL / NO-GO** |

## 11. Non-execution and safety boundary

This stage performed repository-document retrieval and documentary analysis only. No identity verification was attempted; no person was contacted or appointed; no signature, delegation or protected evidence was submitted or validated; no protected repository was selected or accessed; no candidate, source, target or environment was selected.

No scripts, builds, tests, database queries, disposable database operations, credentials, certificates, evidence generation/acquisition/submission, production access/connections, implementation, CI/database changes, migrations, role/grant changes, merge or deployment were performed or authorized.

The existing `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts` remains unchanged and must not be weakened, bypassed or repurposed.

## 12. Final disposition

**STAGE 2AZ.3.31L COMPLETE — P0 SOURCE-PROVENANCE, SIGNER/AUTHORITY VERIFICATION, DECISION-ARTIFACT IDENTITY, SUPPORTING-EVIDENCE BINDING, INTEGRITY, TRUSTED-TIME, CHANGE-INVALIDATION AND REVIEW RULES DOCUMENTED. NO OWNER DECISION OR SUPPORTING SIGNED AUTHORITY PACKAGE HAS BEEN PROVIDED OR ACCEPTED. P0 REMAINS NOT SATISFIED; B-01 REMAINS OPEN / NOT ESTABLISHED; ALL OTHER BLOCKERS, EVIDENCE AND APPROVAL STATES REMAIN UNCHANGED; 30N FAIL / NO-GO REMAINS ACTIVE. NO APPOINTMENT, TARGET SELECTION, RISK ACCEPTANCE, TEST, EVIDENCE ACQUISITION, PRODUCTION ACCESS OR EXECUTION AUTHORITY IS CREATED.**

Recommended next stage: **31M — P0 Decision-Package Review Handoff and Independent Verification Protocol**, documentation-only, to define the handoff contents, reviewer-independence checks, review record and disposition path for a future package once supplied by the proper authority. It must not imply that a package exists, appoint a reviewer or accept P0.
