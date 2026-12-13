# Production Read-Only Inspector — P0 State-Transition Evidence and Audit-Event Schema

Stage: **2AZ.3.32G — P0 STATE-TRANSITION EVIDENCE AND AUDIT-EVENT SCHEMA**
Branch: `work/wp-01-owner-isolation-stage-2ae`
Predecessor: Stage 32F — P0 Governance Workflow Gate-Transition and Decision-State Model.
Disposition: **SCHEMA AND VALIDATION RULES DOCUMENTED ONLY. NO REAL EVENT WAS CREATED, SIGNED, STORED, VALIDATED OR PROCESSED. P0 NOT SATISFIED; B-01 OPEN / NOT ESTABLISHED; 30N FAIL / NO-GO.**

## 1. Purpose and boundaries

This specification defines a proposed, versioned event-record contract for documenting future P0 workflow transition attempts. It makes each attempt attributable to a verified actor and authority, bound to an exact package revision, supported by evidence references, protected against undetected alteration, and independently auditable.

It is a schema proposal, not a deployed event service, database design approval, logging configuration, evidence repository, signing implementation or authorization. No event store, key, identity provider, trusted-time source, retention schedule or operational channel is established by this document.

The schema MUST NOT be interpreted as:
- evidence that an event occurred;
- a substitute for source evidence or an actual owner/governance decision;
- an authorization to submit a package, collect evidence, run tests or access production;
- a means to close B-01, any other blocker, any canonical evidence item or any approval;
- permission to change the existing inspector code, database, CI, roles, grants or deployment.

## 2. Normative terms and schema versioning

The terms **MUST**, **MUST NOT**, **SHOULD**, **SHOULD NOT** and **MAY** express requirements within this proposed specification. They do not override governing policy.

- Schema identifier: `jerry.p0.transition-event`
- Initial schema version: `1.0.0`
- Encoding proposal: UTF-8 JSON, with a separately approved canonicalization method before digest/signature use.
- One event record describes exactly one attempted transition or one formally recorded non-transition decision.
- Schema evolution MUST be additive where possible. A breaking change requires a new major version and explicit migration/compatibility policy.
- Unknown critical fields, unsupported schema versions and ambiguous encodings MUST fail closed.
- A schema validator cannot establish the truth, authority or sufficiency of referenced evidence.

## 3. Event envelope — required field catalogue

| Field | Type | Required | Rule |
|---|---|---:|---|
| schema_id | string | Yes | Exact schema identifier above |
| schema_version | string | Yes | Supported semantic version |
| event_id | opaque unique string | Yes | Unique within the governed event namespace; never reused |
| event_type | enum string | Yes | One defined event type from section 4 |
| event_status | enum string | Yes | RECORDED, REJECTED, BLOCKED, VOIDED or SUPERSEDED; never imply approval |
| occurred_at | timestamp object | Yes | Claimed event time plus trusted-time verification status |
| recorded_at | timestamp object | Yes | Time accepted into the authorized record system; distinct from occurred_at |
| actor | object | Yes | Actor identity, role and authentication context |
| authority | object | Yes | Appointment/delegation/mandate binding and verification outcome |
| package | object | Conditional | Required for all package-bound transitions; exact package/revision/manifest/digest |
| transition | object | Yes | Prior state, requested next state, actual result and transition model reference |
| guard_results | array | Yes | Each applicable guard result with evidence reference or explicit failure |
| evidence_refs | array | Yes | Typed references to immutable or versioned evidence objects |
| decision | object | Conditional | Required only for decision/approval/rejection events; decision-maker and scope |
| integrity | object | Yes | Record digest, canonicalization identifier, predecessor link and signature status |
| correlation | object | Yes | Related event, request, case and idempotency references |
| classification | object | Yes | Information classification, minimization and handling labels |
| retention | object | Yes | Applicable schedule reference and hold status; not invented by event author |
| exception | object | Conditional | Required for rejected, blocked, voided, disputed or exceptional events |
| notifications | array | Yes | Authorized recipients and delivery outcomes, or explicit empty list |
| supersession | object | Conditional | Required when this event or its package binding is superseded |

Conditional fields MUST be present when their trigger applies. An absent value MUST NOT be silently replaced with an inferred identity, authority, timestamp, digest or approval.

## 4. Event type vocabulary

Allowed event types in this proposal:

- `PACKAGE_DRAFT_CREATED`
- `OWNER_SIGNATURE_RECORDED`
- `DELEGATION_VERIFICATION_RECORDED`
- `SUBMISSION_AUTHORIZATION_RECORDED`
- `PACKAGE_DISPATCH_RECORDED`
- `PACKAGE_RECEIPT_RECORDED`
- `PACKAGE_QUARANTINED`
- `INTEGRITY_VERIFICATION_RECORDED`
- `REVIEW_READINESS_RECORDED`
- `REVIEW_REFERRAL_RECORDED`
- `REVIEW_STARTED`
- `REVIEW_FINDINGS_ISSUED`
- `REMEDIATION_REQUESTED`
- `REVISION_CREATED`
- `OWNER_DECISION_RECORDED`
- `GOVERNANCE_DISPOSITION_RECORDED`
- `RISK_ACCEPTANCE_RECORDED`
- `PACKAGE_EXPIRED`
- `PACKAGE_WITHDRAWN`
- `PACKAGE_SUPERSEDED`
- `PACKAGE_REJECTED`
- `TRANSITION_BLOCKED`
- `TRANSITION_REJECTED`
- `RECORD_CORRECTION_LINKED`
- `RECORD_CLOSED_FOR_RETENTION`

Event types are descriptive labels, not permissions. An event type cannot cause a transition or create the authority it names. A rejected/blocked event is still an audit event, but it records that the requested transition did not occur.

## 5. Nested object requirements

### 5.1 Actor object

Required attributes:
- `actor_ref`: stable opaque identity reference from an approved identity authority;
- `display_name`: optional display label only when policy permits; not an identity proof;
- `role_id`: role identifier from the Stage 32E role catalogue;
- `authentication_method_ref`: approved authentication evidence reference;
- `authentication_result`: VERIFIED, FAILED or NOT_AVAILABLE;
- `session_or_transaction_ref`: protected correlation reference;
- `actor_type`: HUMAN or SYSTEM;
- `on_behalf_of`: explicit principal reference only where valid delegation exists.

Do not put passwords, tokens, private keys, recovery secrets, full identity documents or unnecessary personal data in an event. A system actor cannot impersonate an owner or reviewer. An on-behalf-of relationship requires a separately verified delegation object.

### 5.2 Authority object

Required attributes:
- `authority_ref`: appointment, mandate or delegation record reference;
- `authority_type`: OWNER_MANDATE, ROLE_APPOINTMENT, DELEGATION, GOVERNANCE_INSTRUMENT or other approved enumerated basis;
- `issuer_ref` and `issuer_authority_ref`;
- `scope`: exact permitted decision/action, package, environment and limitations;
- `valid_from`, `valid_until` and `revocation_check_at`;
- `verification_status`: VERIFIED, FAILED, EXPIRED, REVOKED or NOT_VERIFIED;
- `verified_by`: independent verifier identity/role reference where required;
- `verification_evidence_refs`.

An authority record must be valid at the event's effective time and cover the exact action. Missing, expired, revoked, ambiguous or out-of-scope authority yields BLOCKED or REJECTED. A signature alone does not establish signer authority.

### 5.3 Package object

For package-bound events, include:
- `package_id`, `revision_id`, `parent_revision_id`;
- `manifest_ref`, `manifest_digest`, `package_digest`;
- `digest_algorithm` and `canonicalization_profile_ref`;
- `artifact_count` and `artifact_refs` with per-artifact digest and media type;
- `owner_decision_ref` where applicable;
- `supersedes_revision_id` where applicable.

All digest values bind exact bytes under an approved canonicalization method. The schema does not select an algorithm or establish a trusted implementation. No digest may be fabricated or copied from a prior revision.

### 5.4 Transition object

Required attributes:
- `model_id` and `model_version` referencing Stage 32F or its formally approved successor;
- `from_state` and `requested_to_state`;
- `actual_state_after`, which MUST equal `from_state` for a rejected/blocked attempt;
- `transition_outcome`: ACCEPTED, REJECTED or BLOCKED;
- `guard_set_ref`;
- `reason_code` and concise reason;
- `effective_scope`;
- `prior_valid_event_ref`.

An accepted event must identify the actual state reached and the evidence satisfying every required guard. A rejected/blocked event must not advance state.

### 5.5 Guard result object

Each guard entry contains:
- `guard_id` and guard specification version;
- `result`: PASS, FAIL, NOT_EVALUATED or NOT_APPLICABLE;
- `evidence_refs`;
- `evaluated_by` and role;
- `evaluated_at`;
- `rationale`;
- `exception_ref` if failed or waived under an explicitly approved policy.

A required guard marked NOT_EVALUATED, NOT_APPLICABLE without rationale, or lacking evidence cannot support an accepted transition. A waiver is not valid unless the governing policy expressly permits it and the waiver authority/evidence is bound.

### 5.6 Evidence reference object

Each evidence reference includes:
- `evidence_id` and `evidence_type`;
- `repository_ref` and immutable object/version reference;
- `content_digest` and digest algorithm;
- `source_owner` or provenance authority reference;
- `created_at`, `captured_at` and trusted-time status where relevant;
- `custody_record_ref`;
- `classification` and access constraints;
- `verification_status` and verifier reference.

References MUST resolve to the exact object/version reviewed. A filename, mutable URL, screenshot of a filename or narrative assertion alone is insufficient evidence binding. Missing, inaccessible, changed or mismatched evidence blocks the transition.

### 5.7 Decision object

Where a decision is recorded:
- `decision_id`;
- `decision_type` (OWNER_P0, GOVERNANCE, RISK_ACCEPTANCE, REJECTION or WITHDRAWAL);
- `decision` (ACCEPT, ACCEPT_WITH_CONDITIONS, DEFER, REJECT, WITHDRAW or NOT_ACCEPTED);
- `decision_maker_ref`, `decision_role_id`, `authority_ref`;
- `exact_scope`, `package_revision_id`, `package_digest`;
- `conditions`, `limitations`, `open_findings`, `risk_refs`;
- `rationale`, `effective_at`, `expiry_at`;
- `signature_ref` and trusted-time verification reference.

An ACCEPT decision is meaningful only within the stated decision type and scope. Owner P0 acceptance is not governance acceptance, risk acceptance, test authorization or production authorization.

## 6. Integrity and event-chain protection

Proposed minimum integrity fields:
- `record_digest`: digest of the canonical event representation;
- `canonicalization_profile_ref`: approved profile and version;
- `digest_algorithm`: approved algorithm identifier;
- `previous_event_digest`: predecessor link within the event stream, or an explicit genesis marker;
- `stream_id` and monotonic `stream_sequence`;
- `signature_ref`, `signer_ref`, `signer_authority_ref`;
- `signature_verification_status`;
- `trusted_timestamp_ref` and verification outcome;
- `integrity_verification_event_ref`, when independently checked.

Controls:
1. Canonicalization must be deterministic, documented and approved before production use.
2. Event records are append-only; corrections create linked correction events, never silent edits.
3. A hash chain detects some alteration but does not by itself prove truth, signer identity, completeness, trusted time or non-repudiation.
4. Signing keys, trust roots, rotation, revocation, timestamp authority and recovery controls require separate approved policy and implementation evidence.
5. Independent verification must validate both the event and its predecessor chain; gaps or duplicate sequence values block reliance.
6. No actual cryptographic digest, signature, key or timestamp authority is created or selected by this specification.

## 7. Rejection, blocked-attempt and exception records

Every rejected or blocked attempt MUST preserve:
- requested transition and unchanged actual state;
- actor and verified/unverified authority outcome;
- exact package/revision/digest if known;
- failed, missing or unevaluated guard identifiers;
- machine-readable reason code and human-readable explanation;
- exception/case reference, severity and containment action;
- reviewer/escalation destination if authorized;
- timestamp and integrity-protection fields;
- notification outcome, where permitted.

Suggested reason codes:
- `AUTHORITY_MISSING`
- `AUTHORITY_EXPIRED`
- `AUTHORITY_REVOKED`
- `AUTHORITY_SCOPE_MISMATCH`
- `IDENTITY_UNVERIFIED`
- `PACKAGE_DIGEST_MISMATCH`
- `MANIFEST_INCOMPLETE`
- `SIGNATURE_INVALID`
- `CUSTODY_GAP`
- `CHANNEL_NOT_APPROVED`
- `REQUIRED_EVIDENCE_MISSING`
- `REVIEWER_NOT_INDEPENDENT`
- `REQUIRED_GUARD_FAILED`
- `INVALID_STATE_TRANSITION`
- `REVISION_SUPERSEDED`
- `APPROVAL_EXPIRED`
- `CONFLICTING_DECISION`
- `DOWNSTREAM_AUTHORIZATION_ABSENT`

Rejection must not delete the request or allow a retry to overwrite the original attempt. A corrected retry receives a new event ID and links to the prior attempt.

## 8. Correlation, idempotency and duplicate handling

- Each request carries a unique `request_id` and caller-provided idempotency key scoped to the authorized workflow.
- A repeated request with the same key and identical content returns the prior recorded outcome; it does not create a second accepted transition.
- Reuse of an idempotency key with different content is a conflict and must be rejected and logged.
- Events reference their causal predecessor and related request/case identifiers.
- Duplicate event IDs, duplicate stream sequence values, broken predecessor links or conflicting accepted outcomes for the same package/state version are integrity exceptions.
- Event ordering must use the approved trusted-time and sequence model; wall-clock timestamps alone cannot establish ordering.

## 9. Consistency and validation invariants

A future validator MUST enforce at least:

1. Schema ID/version and event type are supported.
2. All required fields and conditional objects are present.
3. Event ID is unique; stream sequence is monotonic and predecessor link valid.
4. Actor identity and authentication status are appropriate to actor type.
5. Actor role is valid for the event and the authority record covers the exact action/time/scope.
6. A delegated action has a valid delegation, verified issuer and non-revoked scope.
7. Package ID, revision, manifest and digest are consistent across all referenced objects.
8. Evidence references resolve to immutable/versioned objects and their digests match.
9. Every mandatory guard is PASS for an accepted transition.
10. Accepted transition is allowed by the approved 32F state model and has no forbidden shortcut.
11. Rejected/blocked transition leaves actual state unchanged.
12. Owner, governance and risk decisions are separate decision types with their own authority.
13. Reviewer independence and conflict checks are evidenced before review events.
14. Receipt events do not imply integrity verification or substantive acceptance.
15. Superseded/withdrawn/expired versions cannot be revived by replay or re-upload.
16. Corrections are append-only and preserve the original record.
17. Notifications do not disclose protected data to unauthorized recipients.
18. No event can modify blocker, approval, evidence or 30N status without the distinct formal gate decision and its evidence.
19. No event schema field or event type can grant test, implementation or production authorization.
20. Unknown critical values, missing trust evidence or validator uncertainty fail closed.

Validation failure MUST produce a BLOCKED or REJECTED result, not a partially accepted transition.

## 10. Classification, privacy, retention and access

- Store only the minimum identity and decision metadata required for accountability.
- Use opaque references to protected identity and evidence stores; do not duplicate sensitive source documents in event payloads.
- Apply approved classification, encryption, least-privilege access, access logging, backup and recovery controls.
- Retention, legal hold, deletion and archival periods must come from an approved records schedule; this document sets no period.
- Any access to event records must itself be auditable and authorized.
- Event immutability requirements must be reconciled with privacy, correction and lawful retention obligations by competent records/security authority.
- A schema record is not a protected evidence repository or custody control.

## 11. Illustrative structure — non-operational template

The following is a field-shape illustration only. Bracketed values are placeholders, not valid event data. It MUST NOT be submitted, parsed as an actual event, signed, hashed or stored as evidence.

```json
{
  "schema_id": "jerry.p0.transition-event",
  "schema_version": "1.0.0",
  "event_id": "[UNASSIGNED]",
  "event_type": "[ENUM_VALUE]",
  "event_status": "[RECORDED|REJECTED|BLOCKED]",
  "occurred_at": {
    "value": "[NOT PROVIDED]",
    "time_source_ref": "[NOT ESTABLISHED]",
    "verification_status": "NOT_VERIFIED"
  },
  "recorded_at": {
    "value": "[NOT PROVIDED]",
    "time_source_ref": "[NOT ESTABLISHED]",
    "verification_status": "NOT_VERIFIED"
  },
  "actor": {
    "actor_ref": "[NOT APPOINTED]",
    "role_id": "[ROLE_ID]",
    "actor_type": "HUMAN",
    "authentication_method_ref": "[NOT PROVIDED]",
    "authentication_result": "NOT_AVAILABLE"
  },
  "authority": {
    "authority_ref": "[NOT PROVIDED]",
    "authority_type": "[NOT ESTABLISHED]",
    "scope": "[NOT ESTABLISHED]",
    "verification_status": "NOT_VERIFIED"
  },
  "package": {
    "package_id": "[NOT CREATED]",
    "revision_id": "[NOT CREATED]",
    "manifest_ref": "[NOT PROVIDED]",
    "package_digest": "[NOT COMPUTED]"
  },
  "transition": {
    "model_id": "[32F MODEL REFERENCE]",
    "from_state": "[CURRENT STATE]",
    "requested_to_state": "[REQUESTED STATE]",
    "actual_state_after": "[UNCHANGED UNTIL VALIDATED]",
    "transition_outcome": "BLOCKED"
  },
  "guard_results": [],
  "evidence_refs": [],
  "integrity": {
    "record_digest": "[NOT COMPUTED]",
    "previous_event_digest": "[NOT ESTABLISHED]",
    "signature_verification_status": "NOT_VERIFIED"
  },
  "exception": {
    "reason_code": "REQUIRED_EVIDENCE_MISSING",
    "details": "[PLACEHOLDER ONLY]"
  },
  "notifications": [],
  "retention": {
    "schedule_ref": "[NOT ESTABLISHED]",
    "hold_status": "UNKNOWN"
  }
}
```

This illustration deliberately represents an unverified blocked placeholder, not a real event or a sample of a successful transition.

## 12. Adoption prerequisites and acceptance checklist

Before any operational use, a separate authorized design and implementation process must establish and independently review:
- [ ] Governing schema owner, approver and version-control authority.
- [ ] Approved identity and role/authority reference sources.
- [ ] Delegation validation and revocation checking mechanism.
- [ ] Approved package manifest, digest and canonicalization specification.
- [ ] Evidence repository, immutable object/version identifiers and custody integration.
- [ ] Trusted-time source, timestamp verification and clock-failure policy.
- [ ] Cryptographic trust, key custody, signing, rotation and revocation policies.
- [ ] Append-only storage, event-chain verification and recovery controls.
- [ ] State-model implementation conformance to Stage 32F.
- [ ] Duplicate/idempotency, replay, sequence-gap and conflict handling.
- [ ] Rejection/exception escalation and notification controls.
- [ ] Classification, privacy, access, retention and legal-hold policy.
- [ ] Independent security, records, governance and technical review.
- [ ] Exact implementation proposal and separate approvals, including A-U-08 where applicable.

An unchecked item blocks operational adoption. This checklist does not authorize implementation, testing, deployment or production use.

## 13. Relationship to roadmap and status

The schema supports documentary traceability for Stage 32F only. It does not close or satisfy:
- P0 / B-01 owner purpose, scope, environment, boundaries, exclusions and risk governance;
- B-02–B-14;
- any of the 18 canonical evidence items;
- A-U-01–A-U-07;
- A-U-08 implementation proposal authorization;
- A-U-09 production inspection authorization;
- P9/B-14 disposable-test authorization;
- 30N FAIL / NO-GO.

Current status remains:
- P0 **NOT SATISFIED**; B-01 **OPEN / NOT ESTABLISHED**.
- B-02 OPEN; B-03 OPEN / TEST NOT AUTHORIZED; B-04 OPEN; B-05 OPEN / A-04 BLOCKED — F02 OPEN; B-06 OPEN; B-07 OPEN / TEST NOT AUTHORIZED.
- B-08/B-09 BLOCKED; B-10/B-11/B-12 NOT PREPARED; B-13 NOT PREPARED / NOT AUTHORIZED; B-14 NOT GRANTED.
- All 18 canonical evidence IDs OPEN.
- A-U-01–A-U-07 OPEN; A-U-08/A-U-09 NOT AUTHORIZED.
- 30L A-01 NOT PREPARED; A-04 BLOCKED — F02 OPEN.
- 30N **FAIL / NO-GO**.

## 14. Non-execution boundary

Documentation-only. No real event was created, signed, hashed, stored, validated, processed or transmitted. No schema was deployed, no database/table/endpoint was created, and no event service or cryptographic control was implemented. No owner, custodian, reviewer or authority was contacted or appointed.

No tests, scripts, builds, queries, credentials, evidence acquisition, production access, implementation, CI/database changes, migrations, role/grant changes, merge or deployment were performed or authorized.

The existing `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts` remains unchanged and must not be weakened, bypassed or repurposed.

## 15. Final disposition

**STAGE 2AZ.3.32G COMPLETE — VERSIONED EVENT ENVELOPE, ACTOR/AUTHORITY BINDING, PACKAGE/TRANSITION/GUARD/EVIDENCE/DECISION OBJECTS, INTEGRITY CHAIN, REJECTION RECORDS, IDEMPOTENCY, CONSISTENCY INVARIANTS, PRIVACY/RETENTION CONTROLS AND ADOPTION CHECKLIST DOCUMENTED. NO REAL EVENT OR OPERATIONAL SCHEMA WAS CREATED OR PROCESSED. P0 REMAINS NOT SATISFIED; B-01 REMAINS OPEN / NOT ESTABLISHED; B-02–B-14 RETAIN THEIR INDIVIDUAL STATES; ALL 18 CANONICAL EVIDENCE ITEMS REMAIN OPEN; A-U-01–A-U-07 REMAIN OPEN; A-U-08/A-U-09 REMAIN NOT AUTHORIZED; P9/B-14 REMAINS NOT GRANTED; 30N FAIL / NO-GO REMAINS ACTIVE. NO TEST, EVIDENCE ACQUISITION, PRODUCTION ACCESS OR EXECUTION AUTHORITY IS CREATED.**

Recommended next stage: **32H — P0 Audit-Event Integrity, Replay, Correction and Chain-of-Custody Assurance Protocol**, documentation-only, to specify independent event-chain verification, replay/duplicate detection, append-only correction, trusted-time failure handling, custody handoffs and tamper-evidence review without deploying or executing any control.
