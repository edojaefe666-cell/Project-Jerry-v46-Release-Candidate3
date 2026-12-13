# Production Read-Only Inspector — P0 Decision-Package Evidence Provenance, Source Authority and Chain-of-Custody Verification Standard

Stage: **2AZ.3.31R — P0 DECISION-PACKAGE EVIDENCE PROVENANCE, SOURCE AUTHORITY AND CHAIN-OF-CUSTODY VERIFICATION STANDARD**  
Branch: `work/wp-01-owner-isolation-stage-2ae`  
Review basis: Stages 31J–31Q; canonical 29U evidence/approval dossier; 30L activity readiness/authorization matrix; 30N consolidated evidence-acquisition exit gate; 30Z prioritized blocker-resolution roadmap.  
Disposition: **DOCUMENTARY STANDARD COMPLETE — NO ACTUAL SUPPORTING EVIDENCE WAS COLLECTED, RECEIVED, AUTHENTICATED OR ACCEPTED; NO CUSTODIAN OR SOURCE AUTHORITY WAS APPOINTED OR VERIFIED; P0 NOT SATISFIED; B-01 OPEN / NOT ESTABLISHED; 30N FAIL / NO-GO ACTIVE.**

## 1. Purpose and boundaries

This standard defines how future evidence supporting a P0 owner decision package must be sourced, attributed, authorized, acquired, preserved, transferred, integrity-checked, version-bound, reviewed and retained. It establishes a verifiable chain from the originating source and authorized source representative through capture, custody, submission, review and final disposition.

This is a documentary standard only. It does not collect evidence, authorize access to a source system, approve an evidence repository, appoint a custodian, authorize a source representative, or establish that any source or evidence item exists or is valid.

Evidence provenance, source authority, integrity, custody and substantive truth are distinct properties. Passing one check does not imply that the others pass. A digest can establish byte-level consistency against a recorded value; it does not establish who created the content, whether the source was authoritative, whether the content is true, or whether collection was authorized.

## 2. Required evidence identity and binding

Each future evidence item must have a unique immutable evidence ID and a controlled record containing, at minimum:
- canonical evidence ID and descriptive title;
- evidence class and purpose;
- exact P0 field(s), requirement(s), blocker(s) or finding(s) it is intended to support;
- source system, source artifact and source owner/authority reference;
- source record/object identifier and immutable version or revision;
- source-origin timestamp and its trust basis;
- collection/capture timestamp and time source;
- collector identity, role and collection authority reference;
- collection method, tool/version and parameters, where applicable;
- original format, encoding, size and exact captured bytes or immutable object reference;
- cryptographic digest and algorithm, computed at capture and rechecked at intake;
- source signature/attestation and validation result, if available and required;
- transfer, receipt and custody event references;
- transformations, redactions, normalization or derivatives and their parent-child links;
- confidentiality/classification and access restrictions;
- retention, legal hold, expiry and disposition requirements;
- verification outcome, reviewer and review record;
- supersession, correction, revocation or withdrawal state.

Evidence IDs must never be reused. Corrections and refreshed evidence create new immutable revisions or evidence IDs with explicit predecessor/successor links. Never overwrite original evidence bytes or silently change metadata that affects interpretation.

## 3. Source identity and source authority

For every source, establish separately:
1. source identity: the exact system, record, artifact, endpoint or originating person;
2. source authenticity: evidence that the item originated from the stated source and was not substituted;
3. source authority: why that source is competent to make the particular assertion;
4. source scope: which facts, dates, environments, versions and populations the source can legitimately attest to;
5. source status: current, superseded, corrected, withdrawn, revoked or otherwise limited;
6. source representative authority: if a person attests on behalf of an organization or system owner, verify their identity and decision-specific authority under Stage 31Q.

A source may be authoritative for one fact but not another. For example, a build pipeline may attest a build artifact digest but not approve a production environment; a database administrator may attest observed database version but not accept organizational risk; a repository commit may establish recorded content but not owner approval.

A source's reputation, domain name, job title, repository permissions, API access or self-description does not establish authority. The evidence record must identify the authority basis and its limits. If source identity or competence cannot be established, mark the assertion NOT VERIFIED and do not use it to satisfy a P0 criterion.

## 4. Source authority record

A future source authority record must include:
- source authority record ID;
- source/system identity and accountable source owner reference;
- source type and the specific facts it is permitted to attest;
- governing instrument, policy, appointment or system-of-record designation;
- issuer and evidence of issuer competence;
- authorized representative identity/role, where applicable;
- delegation chain and validity period, if applicable;
- source scope, environment, version and temporal limits;
- integrity/authentication mechanism;
- correction, withdrawal, revocation and supersession channel;
- verification date, reviewer and limitations.

Source authority is not inferred from the fact that an item was successfully downloaded or that a system returned a response. An authenticated source can still provide incomplete, stale, erroneous or out-of-scope content.

## 5. Acquisition authorization and collection controls

Before any future collection, the responsible authority must separately approve a precise collection plan and confirm all applicable gates. The plan must specify:
- exact source, environment, owner and source authority;
- exact record types, fields, date range and evidence IDs sought;
- collection purpose and mapping to P0 criteria;
- collector identity, role and specific authority;
- approved tool, version, query/command, parameters and expected output;
- access path, read-only controls and any unavoidable side effects;
- least-privilege credentials and access duration;
- data minimization, privacy, confidentiality and redaction rules;
- collection time window and trusted-time basis;
- integrity capture and custody transfer method;
- stop conditions, incident handling and rollback/abort contact;
- protected destination and authorized recipients;
- independent review requirements.

A general project approval, documentation approval, repository write permission, test permission or prior activity authorization does not authorize a new collection. The precise activity must be separately authorized under its controlling gates.

No evidence may be acquired while the global 30N FAIL / NO-GO remains in force unless the competent authorities formally reconsider the gate and issue all required exact-scope authorizations. This standard itself provides no exception.

## 6. Capture and preservation of originals

When collection is separately authorized, capture must preserve the source representation and provide a reproducible record of how it was obtained.

Minimum controls:
- capture the original source bytes or an approved faithful export;
- record source-side object/version identifiers and relevant metadata;
- record the collection method, tool/version, parameters and operator;
- compute a cryptographic digest immediately after capture using an approved algorithm;
- record size, format, encoding and capture time;
- preserve source-provided signatures, attestations, headers or metadata relevant to authenticity;
- record any pagination, truncation, filtering, query scope or export limitation;
- capture errors, warnings, omissions and unavailable fields;
- do not modify the original evidence object after digesting it.

If a format requires conversion for review, retain the original and create a derivative with a separate ID, digest, conversion tool/version, parameters and parent reference. The derivative must never replace the original. If the source cannot provide an immutable export, document the limitation and obtain a separately approved alternative assurance method; do not describe a mutable view as immutable evidence.

## 7. Cryptographic integrity and authenticity

Integrity controls must use a separately approved cryptographic policy. This standard does not select an algorithm, key size, signing authority, trust root or hashing implementation.

For each item:
1. compute a digest over the exact captured bytes;
2. record the algorithm, implementation/tool version and time;
3. verify the digest at each controlled transfer and intake;
4. compare against any source-provided digest or signature, validating the source and signature independently;
5. preserve original bytes and validation results;
6. record any mismatch as an integrity incident and stop reliance;
7. create a new evidence revision for corrected or recaptured content.

A matching digest proves only that compared bytes match under the selected digest method. It does not prove source authority, truth, completeness, freshness, lawful collection or approval. A source signature must be verified under Stage 31Q, including signer identity, authority, exact artifact binding, key status and trusted time.

## 8. Chain-of-custody event model

Every custody transition must be recorded as an append-only event. Do not rely on informal email descriptions or an unstructured spreadsheet as the sole custody record.

Each event must contain:
- unique custody-event ID and sequence;
- evidence ID/revision and exact digest;
- event type (created, captured, sealed, transferred, received, accessed, copied, transformed, redacted, reviewed, quarantined, released, returned, retained, destroyed);
- releasing and receiving identities/roles;
- authority for the action and recipient;
- date/time, time source and uncertainty;
- transfer method, destination and receipt reference;
- integrity check before and after transfer;
- storage/object identifier and access-control state;
- purpose and scope of access;
- exceptions, errors, incidents and resolution references;
- acknowledgement/signature binding the event to the exact evidence digest.

The chain must be continuous from authorized capture or trusted source issuance through final disposition. Every gap, unexplained copy, unknown actor, digest mismatch or unrecorded transformation must be disclosed and assessed. A missing custody event cannot be invented retrospectively; any retrospective reconstruction must be labeled as such, supported by independent evidence and reviewed as a limitation.

## 9. Custodian, deputy and separation of duties

A future custodian and deputy must be separately appointed by a competent authority after identity, competence, conflict, availability and scope are verified. Appointment must define:
- evidence classes and repositories covered;
- intake, sealing, access, transfer and release powers;
- prohibited actions and separation from evidence authors/collectors;
- deputy succession and handover;
- access logging and periodic reconciliation;
- incident, loss, compromise and discrepancy escalation;
- retention, legal hold and disposition duties;
- appointment start/end, suspension and revocation.

The custodian must not alter source evidence, approve their own collection, independently validate their own source authority, or close findings arising from their own custody actions. The deputy must not inherit unrestricted authority merely by role title; succession must be explicit and recorded.

No custodian, deputy, repository or storage provider is appointed or approved by this document. B-08 and B-09 remain BLOCKED.

## 10. Protected repository and storage requirements

Before evidence acquisition, a protected destination must be selected and assessed under a separate approval. Its documented controls must cover:
- identity and role-based access, least privilege and separation of duties;
- encryption in transit and at rest under approved key management;
- immutable or tamper-evident storage and version retention;
- append-only access and custody audit logs;
- trusted time and integrity monitoring;
- backup, recovery, availability and periodic restore validation;
- data residency, confidentiality and privacy constraints;
- retention, legal hold, expiry and secure disposition;
- incident response, breach notification and access revocation;
- export controls and controlled reviewer access.

A repository's existence or successful upload does not establish that it is protected or approved. Personal cloud drives, public links, chat attachments, general-purpose repositories or devices must not be assumed acceptable evidence stores. Do not upload or expose evidence until the repository and custody arrangements are approved.

## 11. Intake, receipt and quarantine

Receipt is an administrative event, not evidence acceptance. On future submission, an authorized intake function must:
1. verify submission authorization and sender/recipient authority;
2. assign or validate evidence ID and revision;
3. preserve the received bytes and envelope metadata;
4. recompute digest and compare with the sender's manifest;
5. record receipt time, channel, recipient and transfer reference;
6. validate required source, authority and custody records are present;
7. check for malware or unsafe content using approved isolated procedures, without executing submitted content;
8. quarantine items with integrity mismatch, missing provenance, unexpected format, sensitive data exposure or unclear authority;
9. issue a receipt record with explicit state;
10. route the item for independent review.

Permitted receipt states include RECEIVED-UNVERIFIED, QUARANTINED, INTAKE-CHECK-PASSED, RETURNED, REJECTED and WITHDRAWN. None means the evidence is accepted as true or sufficient.

## 12. Transformation, redaction and derivative lineage

Any transformation must be reproducible and traceable. Record:
- parent evidence ID/revision/digest;
- derivative ID/revision/digest;
- transformation purpose and authority;
- tool, version, configuration and parameters;
- exact fields/pages/records changed, removed, masked or normalized;
- operator identity and time;
- independent verification of the derivative;
- known information loss, formatting changes and interpretive effects.

Redaction must preserve a protected original where lawful and authorized, document the redaction basis, and identify who approved it. Do not treat a redacted derivative as complete evidence for criteria requiring omitted content. A screenshot, excerpt, OCR output, CSV conversion, summary or manually transcribed value is a derivative, not a substitute for the source original.

## 13. Freshness, temporal validity and supersession

Each evidence item must state its relevant observation period, source publication/update time, capture time and any expiry or freshness rule. Freshness is criterion-specific; no universal age threshold is assumed here.

Reviewers must determine whether evidence was current for the decision date and whether later events supersede or invalidate it. Triggers include:
- source correction, withdrawal, revocation or replacement;
- system/build/configuration change;
- new observation or changed environment;
- expiry of source attestation or delegated authority;
- discovered error, omission, compromise or integrity incident;
- conflicting authoritative source;
- revised P0 decision package or changed criterion.

A later item does not silently overwrite an earlier item. Preserve both, record their relationship and assess which item supports which decision interval. If temporal applicability cannot be established, mark NOT VERIFIED or STALE and block the dependent criterion.

## 14. Completeness, accuracy and source limitations

For every item, the reviewer must assess:
- whether the source is authoritative for the asserted fact;
- whether the evidence covers the full required scope and date range;
- whether filters, pagination, sampling or export limitations omit relevant records;
- whether the source's own data may be incomplete or delayed;
- whether assertions are direct observations, derived values, estimates or opinions;
- whether independent corroboration is required;
- whether contradictions exist and how they are resolved;
- whether the evidence supports the exact P0 field without overclaiming.

A source statement must not be promoted beyond its scope. Absence of a record in an incomplete query or inaccessible catalog does not prove absence in the underlying system. An unverified source assertion remains unverified even if repeated in multiple derivative reports.

## 15. Independent review and evidence disposition

Evidence review must be independent of collection and custody where practicable and must follow the 31M handoff protocol. Reviewer competence, authority, independence and conflicts must be recorded.

For each evidence item, record separate outcomes:
- provenance/source identity;
- source authority and scope;
- authenticity/signature;
- integrity/digest;
- custody continuity;
- completeness and freshness;
- relevance to P0 criterion;
- accuracy/corroboration;
- privacy/classification compliance;
- overall disposition and limitations.

Suggested dispositions: ACCEPTED FOR SPECIFIED REVIEW PURPOSE, ACCEPTED WITH LIMITATION, RETURN FOR CORRECTION, QUARANTINED, REJECTED, STALE, SUPERSEDED, NOT VERIFIED or INDETERMINATE. Acceptance is limited to the stated criterion and review purpose; it does not by itself satisfy P0, close a blocker, approve risk or authorize activity.

Findings must be registered under 31O. Closure evidence must be bound to the exact finding, corrective action, evidence revision and verification record. A changed or superseded evidence item triggers 31P change control and reassessment of dependent findings and decisions.

## 16. Evidence manifest and cross-reference requirements

A future manifest must bind:
- decision ID/revision/digest;
- evidence ID/revision/digest;
- source identity and authority record;
- source object/version and observation interval;
- collection authority and collection event;
- custody-event chain and protected storage reference;
- signature/attestation and trusted-time validation references;
- transformation/derivative lineage;
- P0 field, canonical evidence ID, blocker and finding links;
- reviewer, review record and disposition;
- freshness, supersession and retention state.

Manifest updates must create a new immutable manifest revision. The manifest itself must be integrity-protected and signed/approved under the applicable 31Q and 31P controls. A manifest is an index and binding mechanism, not proof that its listed evidence is genuine or sufficient.

## 17. Privacy, minimization and sensitive material

Collect only information necessary for the approved P0 purpose. Before any collection, classify personal, confidential, regulated, security-sensitive and secret material; define redaction and access rules; and ensure the destination and recipients are authorized.

Never include passwords, private keys, bearer tokens, recovery secrets or unrelated personal information in an evidence package. If sensitive material is encountered unexpectedly, stop, restrict access, quarantine and escalate under an approved incident process. Do not copy it into the decision package merely to preserve completeness.

This standard does not establish a legal basis for collection, processing, retention or disclosure. Those approvals must be separately established by competent authorities.

## 18. Loss, compromise, integrity incident and custody gap

A lost item, unauthorized access, digest mismatch, broken custody chain, suspected tampering, source compromise, misdelivery or unapproved disclosure must trigger:
1. immediate stop to further transfer or reliance on the affected item;
2. preservation of available logs and original states;
3. incident registration with unique ID and trusted time;
4. containment and access revocation under separately approved authority;
5. identification of affected evidence, manifests, findings and decisions;
6. independent scope and impact assessment;
7. source re-acquisition only under fresh authorization;
8. notification to competent owner/security/privacy authorities as applicable;
9. 31O finding creation/reopening and 31P revision impact assessment;
10. documented closure only after independent verification.

Do not silently replace a missing or compromised item with a new copy and retain the old acceptance status. The replacement is a new evidence revision requiring new provenance and custody validation.

## 19. Relationship to preceding standards

- **31L:** source-provenance and evidence-binding criteria are expanded into operationally reviewable source authority, capture, custody and manifest controls.
- **31M:** handoff and independent review must receive immutable evidence identities, custody records and limitations.
- **31N:** receipt or item-level acceptance is not owner acceptance of P0.
- **31O:** provenance, integrity, completeness and custody failures become immutable findings with explicit closure evidence.
- **31P:** source corrections, evidence refresh, withdrawal, revocation and supersession require immutable versioning and impact analysis.
- **31Q:** signer, source representative, collector, custodian and reviewer identity/authority; signatures; keys; and trusted timestamps must be validated under the applicable controls.

## 20. Current status reconciliation

| Control | Status |
|---|---|
| Actual P0 decision package | NOT SUBMITTED |
| Supporting evidence collected/received | NONE SUBMITTED |
| Source authority records | NONE SUBMITTED / NOT VERIFIED |
| Collection authority | NOT GRANTED |
| Custodian/deputy | NOT APPOINTED |
| Protected repository | NOT APPROVED / B-08 BLOCKED |
| Custody chain | NONE ESTABLISHED |
| Independent evidence review | NOT PERFORMED |
| P0 | NOT SATISFIED |
| B-01 | OPEN / NOT ESTABLISHED |
| B-02–B-14 | ALL OUTSTANDING |
| 18 canonical evidence IDs | ALL OPEN |
| A-U-01–A-U-07 | OPEN |
| A-U-08/A-U-09 | NOT AUTHORIZED |
| 30L A-01 | NOT PREPARED |
| 30L A-04 | BLOCKED — F02 OPEN |
| B-08/B-09 | BLOCKED |
| P9/B-14 | NOT GRANTED |
| 30N | **FAIL / NO-GO** |

## 21. Non-execution and safety boundary

This stage is limited to documentary repository work. No source system, protected repository, evidence store, identity provider or external person was contacted or accessed. No evidence was collected, received, copied, authenticated, sealed, transferred, reviewed or accepted. No custodian, deputy, collector, reviewer, source authority or recipient was appointed.

No scripts, builds, tests, database queries, disposable database operations, credentials, certificates, evidence generation/acquisition/submission, production access/connections, implementation, CI/database changes, migrations, role/grant changes, merge or deployment were performed or authorized.

The existing `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts` remains unchanged and must not be weakened, bypassed or repurposed.

## 22. Final disposition

**STAGE 2AZ.3.31R COMPLETE — DOCUMENTARY REQUIREMENTS FOR EVIDENCE IDENTITY, SOURCE IDENTITY/AUTHORITY, ACQUISITION AUTHORIZATION, ORIGINAL CAPTURE, CRYPTOGRAPHIC INTEGRITY, APPEND-ONLY CUSTODY, CUSTODIAN SEPARATION, PROTECTED STORAGE, INTAKE/QUARANTINE, DERIVATIVE LINEAGE, FRESHNESS, COMPLETENESS, INDEPENDENT REVIEW, MANIFEST BINDING, PRIVACY AND INCIDENT RESPONSE DEFINED. NO ACTUAL EVIDENCE WAS COLLECTED, RECEIVED, AUTHENTICATED OR ACCEPTED; NO SOURCE AUTHORITY, CUSTODIAN OR REPOSITORY WAS VERIFIED OR APPOINTED. P0 REMAINS NOT SATISFIED; B-01 REMAINS OPEN / NOT ESTABLISHED; B-02–B-14 REMAIN OUTSTANDING; ALL 18 CANONICAL EVIDENCE ITEMS REMAIN OPEN; A-U-01–A-U-07 REMAIN OPEN; A-U-08/A-U-09 REMAIN NOT AUTHORIZED; P9/B-14 REMAINS NOT GRANTED; 30N FAIL / NO-GO REMAINS ACTIVE. NO TEST, EVIDENCE ACQUISITION, PRODUCTION ACCESS OR EXECUTION AUTHORITY IS CREATED.**

Recommended next stage: **31S — P0 Decision-Package Evidence Completeness, Coverage and Contradiction Reconciliation Standard**, documentation-only, to define how future reviewers assess whether the evidence set fully covers every P0 field, identify gaps and contradictions, and prevent absence-of-evidence claims from being mistaken for evidence of absence.
