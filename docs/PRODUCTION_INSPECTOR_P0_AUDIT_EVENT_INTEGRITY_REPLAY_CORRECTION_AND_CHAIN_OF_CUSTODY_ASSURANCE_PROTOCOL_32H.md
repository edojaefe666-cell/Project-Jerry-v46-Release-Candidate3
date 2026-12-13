# P0 Audit-Event Integrity, Replay, Correction and Chain-of-Custody Assurance Protocol — Stage 32H

Status: documentation-only assurance protocol; no operational control implemented or authorized.  
Roadmap stage: 2AZ.3.32H  
Predecessor: Stage 32G, State-Transition Evidence and Audit-Event Schema.  
Branch: `work/wp-01-owner-isolation-stage-2ae`

## 1. Purpose and scope

This protocol defines the future independent assurance review for governance audit events and their custody records. It specifies verification objectives, evidence inputs, replay and duplicate detection, append-only correction, trusted-time handling, chain continuity, custody handoffs, exception handling and reviewer disposition.

It is a documentary control specification. It does not deploy an event store, cryptographic service, timestamp service, identity integration, evidence repository, validator or workflow engine. It does not create or verify any real event, digest, signature, timestamp, custody transfer or approval.

The Stage 32G schema and Stage 32F state model remain the reference specifications. Any approved successor must be version-bound and assessed for compatibility before use.

## 2. Assurance principles

1. **Independent reproduction:** the reviewer obtains the exact authorized event and evidence versions through approved read-only access and independently recomputes the required checks.
2. **Append-only history:** original events and failed attempts are preserved. Corrections, disputes, revocations and supersession are separate linked records.
3. **Fail closed:** missing, inaccessible, ambiguous, altered or unverifiable inputs produce BLOCKED or INDETERMINATE; they never produce a positive assurance conclusion.
4. **No authority by record:** an event, digest, signature, timestamp or successful integrity check does not itself grant decision, test, implementation or production authority.
5. **Separation of duties:** event producer, custodian, integrity verifier, independent reviewer, owner decision-maker and governance authority remain distinct where the approved RACI requires separation.
6. **Scope binding:** every conclusion is limited to the exact stream, event range, package revision, manifest, evidence versions, schema/model versions and review window examined.
7. **No silent repair:** detected defects are reported and preserved; reviewers do not rewrite source records or repair a chain.

## 3. Required review inputs

Before assurance begins, the review coordinator must establish and record that each input is available, authorized, immutable/version-pinned and in scope:

- Approved Stage 32G schema version and Stage 32F transition-model version.
- Approved event-stream identifier, stream scope, expected sequence range and genesis/checkpoint reference.
- Event inventory and immutable event object/version references.
- Event manifest, canonicalization profile, digest algorithm identifier and applicable signature policy.
- Predecessor links, stream sequence values and any approved checkpoint or external anchoring records.
- Identity, role appointment, delegation and revocation evidence applicable at each event's effective time.
- Trusted-time source policy, timestamp tokens/attestations and verification material, where required.
- Package/revision manifests and artifact-level digests referenced by the events.
- Custody register, transfer receipts, access logs, repository audit logs and exception records.
- Prior assurance reports, open findings, correction links, dispute notices and supersession records.
- Approved review scope, reviewer appointment, independence/conflict assessment and authorized evidence access.

Any absent mandatory input is recorded as a gap. The reviewer must not infer missing evidence from filenames, event descriptions, repository timestamps, branch names, screenshots or a prior report.

## 4. Event-chain integrity verification

The reviewer performs and records the following independent checks against the exact versions supplied:

1. Validate schema identifier/version and supported event type.
2. Validate required and conditional fields, including actor, authority, transition, guard, package, evidence and integrity objects.
3. Reproduce canonicalization using the specifically approved profile and version.
4. Recompute each event record digest using the declared approved algorithm and compare with the recorded digest.
5. Verify predecessor digest links, stream identifier and sequence continuity from the approved genesis/checkpoint.
6. Verify signatures against the approved trust policy, signer identity, signer authority, key validity and revocation state at the relevant time.
7. Verify any external checkpoint or trusted anchor independently, including its own provenance and authority.
8. Compare the event inventory with the authoritative repository inventory and identify omissions, additions, duplicate identifiers and inaccessible records.
9. Verify that the referenced package, manifest and evidence object versions resolve to the exact bytes whose digests are recorded.
10. Reconcile event order, causal references and transition outcomes with the Stage 32F model.

A matching hash chain only demonstrates consistency of the examined bytes under the selected procedure. It does not prove that the recorded facts are true, that all events were captured, that a signer was authorized, or that the source system was uncompromised. Those conclusions require their own evidence.

## 5. Replay, duplicate and sequence-anomaly assurance

The reviewer checks at minimum:

- Duplicate event IDs within and across the in-scope stream.
- Duplicate stream sequence values and missing sequence values.
- Repeated predecessor links, forks, cycles and disconnected segments.
- Repeated request IDs or idempotency keys.
- Reuse of an idempotency key with different request content.
- Replayed accepted transitions against an already advanced or superseded state.
- Reappearance of expired, withdrawn, revoked or superseded authority/package revisions.
- Conflicting accepted outcomes for the same package revision and transition.
- Event timestamps inconsistent with causal order or trusted-time evidence.
- Re-uploaded records whose content matches an earlier event but whose identifiers or claimed sequence differ.

Expected idempotent repetition must resolve to the original recorded outcome and must not create a second state transition. A conflict or replay attempt is preserved as a distinct rejected/blocked event linked to the original request. The reviewer must not delete, merge or normalize duplicate records.

## 6. Correction, dispute and supersession assurance

Corrections are append-only and must preserve the original record unchanged. A correction record must include:

- Unique correction event identifier and schema version.
- Exact original event identifier, immutable version reference and original digest.
- Corrected assertion or field reference, with minimum necessary replacement content.
- Reason, source authority and supporting evidence references.
- Initiator identity, role and authority verification.
- Independent approval where required by policy.
- Trusted-time evidence and correction event integrity fields.
- Explicit effect on prior decisions and downstream transitions.
- Notification and acknowledgement outcomes where required.
- Link to any dispute, finding, withdrawal or supersession event.

The reviewer verifies that the correction does not rewrite history, retroactively fabricate authority or silently convert a rejected transition into an accepted one. If the original event's truth is disputed, the record remains disputed until a separately authorized disposition is recorded. A corrected event does not automatically cure downstream decisions; each affected decision must be independently reconsidered under its own authority and scope.

## 7. Trusted-time assurance

For each time-sensitive event, the reviewer evaluates:

- The time-source identity and its approved status.
- The timestamp token or attestation's integrity and signature.
- The timestamp authority's trust chain, validity and revocation status.
- The relationship between event effective time, recording time and timestamp issuance time.
- Clock synchronization policy, maximum permitted uncertainty and drift evidence, where defined by approved policy.
- Time-source outages, stale status, rollback, leap handling or conflicting time assertions.
- Whether the authority, delegation, certificate, approval and review appointment were valid at the relevant time.

A repository commit time, file modification time, local device clock or unverified event field is not a trusted timestamp by itself. If trusted time is required but unavailable or unverifiable, the affected ordering or validity conclusion is INDETERMINATE and any dependent transition remains blocked. This protocol does not select a timestamp authority or define numeric freshness/drift thresholds.

## 8. Custody handoff assurance

For each custody transfer, verify the presence and consistency of:

- Identified releasing and receiving custodians, with verified role appointments.
- Exact object, package, revision and manifest identifiers.
- Artifact count and per-object digest at release and receipt.
- Transfer purpose, approved channel, date/time and trusted-time evidence.
- Sender and receiver acknowledgements, each bound to the exact inventory.
- Access, storage, encryption and location references under the approved evidence policy.
- Quarantine status and any integrity check performed on receipt.
- Exceptions, missing items, access failures, damage or suspected tampering.
- Subsequent custody transfers and the continuity of the custody log.

Receipt acknowledgement proves receipt only; it does not prove integrity, completeness, admissibility, substantive acceptance or authorization. If a handoff has a gap, unexplained access, digest mismatch or unverified custodian, quarantine the affected material under the approved process and record the assurance result as BLOCKED/INDETERMINATE. Do not infer that an unrecorded transfer did not occur.

## 9. Findings and disposition model

Each check receives one of these documentary outcomes:

- **PASS:** all applicable criteria are evidenced and independently reproduced for the exact review scope.
- **FAIL:** affirmative evidence demonstrates a defined integrity, authority, sequence, custody or policy violation.
- **INDETERMINATE:** evidence is missing, inaccessible, ambiguous, incomplete or cannot be independently reproduced.
- **NOT APPLICABLE:** permitted only with rationale and reviewer approval under the governing criteria.
- **NOT REVIEWED:** outside the authorized review scope; must not be represented as passed.

Overall assurance cannot be PASS if any mandatory check is FAIL, INDETERMINATE or NOT REVIEWED. The report must disclose scope exclusions and residual uncertainty adjacent to its overall disposition. A PASS is limited to the examined records and does not certify source-system truth or completeness beyond the evidence available.

Findings must include unique ID, severity under an approved taxonomy, affected event/object references, evidence references, criterion, impact, containment recommendation, owner, due date if assigned by an authorized authority, and closure evidence requirements. Finding closure requires independent re-performance and an authorized disposition; a correction record alone does not close a finding.

## 10. Independence and reviewer controls

The reviewer must be appointed under a valid authority record, have read-only access limited to the approved scope, and complete a documented conflict/independence assessment. The event producer, source custodian or person whose decision is under review must not independently attest to their own work where Stage 32E segregation rules prohibit it.

The reviewer must disclose prior involvement, reporting relationships, financial or operational conflicts, access limitations and any inability to reproduce checks. A substitute reviewer requires a new valid appointment and scope check; no informal role substitution is permitted. If independence cannot be established, review status is BLOCKED and no assurance conclusion is issued.

## 11. Assurance report minimum fields

A future report must contain:

- Report ID, schema/version and creation/effective time with trusted-time status.
- Reviewer identity, role appointment, authority scope and independence assessment reference.
- Exact stream, event range, event inventory and checkpoint references.
- Schema/model versions and canonicalization/digest/signature policy references.
- Inputs and immutable object/version references.
- Per-check procedure, result, reviewer, time, evidence and reproducibility outcome.
- Replay/duplicate/sequence anomaly inventory.
- Correction/dispute/supersession cross-reference table.
- Trusted-time assessment and limitations.
- Custody handoff coverage and exceptions.
- Findings, severity, status, closure evidence and unresolved items.
- Overall disposition, scope limitations and explicit non-authorization statement.
- Reviewer signature/attestation fields left unset until an actual authorized review occurs.

## 12. Stop conditions

Stop the affected review path and record an exception when any of the following occurs:

- Required authority, reviewer independence or evidence access cannot be verified.
- Event bytes, manifest, digest, signature or predecessor link mismatch.
- Sequence gap, fork, duplicate conflict or replay cannot be resolved from approved evidence.
- Required trusted time is unavailable, stale, invalid or contradictory.
- Custody chain is broken or a handoff digest differs.
- Source inventory completeness cannot be established.
- The requested scope exceeds the written authorization.
- A request is made to alter, delete, backdate, re-sign, re-hash or suppress an original record.
- A review would require credentials, production access, a query, test, script or other activity not separately authorized.

Preserve the original inputs and exception record under the approved custody process. Do not repair, retry against another source, widen access or resume without fresh review and exact authorization.

## 13. Relationship to governance gates

This protocol does not close or satisfy P0/B-01 or B-02–B-14; does not close any of the 18 canonical evidence items; does not satisfy A-U-01–A-U-07; does not authorize A-U-08 implementation proposal or A-U-09 production inspection; and does not grant P9/B-14 disposable-test authorization.

Current status remains:
- P0 **NOT SATISFIED**; B-01 **OPEN / NOT ESTABLISHED**.
- B-02 OPEN; B-03 OPEN / TEST NOT AUTHORIZED; B-04 OPEN; B-05 OPEN / A-04 BLOCKED — F02 OPEN; B-06 OPEN; B-07 OPEN / TEST NOT AUTHORIZED.
- B-08/B-09 BLOCKED; B-10/B-11/B-12 NOT PREPARED; B-13 NOT PREPARED / NOT AUTHORIZED; B-14 NOT GRANTED.
- All 18 canonical evidence IDs OPEN.
- A-U-01–A-U-07 OPEN; A-U-08/A-U-09 NOT AUTHORIZED.
- 30L A-01 NOT PREPARED; A-04 BLOCKED — F02 OPEN.
- 30N **FAIL / NO-GO**.

## 14. Adoption checklist

Before operational adoption, a separately authorized process must establish and independently review:
- [ ] Approved event schema, state model and canonicalization profile.
- [ ] Approved digest, signature, key custody, rotation and revocation policies.
- [ ] Approved trusted-time authority and failure/freshness thresholds.
- [ ] Authoritative event inventory, immutable evidence repository and custody process.
- [ ] Identity, appointment, delegation and revocation verification sources.
- [ ] Independent reviewer appointment and conflict assessment.
- [ ] Reproducible chain, replay, duplicate, correction and custody test evidence from authorized disposable infrastructure.
- [ ] Finding taxonomy, closure authority, retention and privacy requirements.
- [ ] Exact operational design and any required separate approvals, including A-U-08 where applicable.

Unchecked items block adoption. This checklist does not authorize implementation, testing, deployment, evidence acquisition or production use.

## 15. Non-execution boundary and disposition

Documentation-only. No event, digest, signature, timestamp, chain, correction or custody handoff was created, verified or processed. No event store, validator, cryptographic service, timestamp service, repository or workflow was implemented or deployed. No tests, scripts, builds, queries, credentials, evidence acquisition, production access, database/CI changes, migrations, role/grant changes, merge or deployment were performed or authorized.

The existing `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts` must remain unchanged and must not be weakened, bypassed or repurposed.

**STAGE 2AZ.3.32H COMPLETE — DOCUMENTARY ASSURANCE REQUIREMENTS FOR EVENT-CHAIN INTEGRITY, REPLAY/DUPLICATE DETECTION, APPEND-ONLY CORRECTION, TRUSTED-TIME VALIDATION, CUSTODY HANDOFFS, INDEPENDENT REVIEW, FINDINGS AND STOP CONDITIONS DEFINED. NO OPERATIONAL CONTROL OR REAL EVENT WAS CREATED OR PROCESSED. P0 REMAINS NOT SATISFIED; B-01 REMAINS OPEN / NOT ESTABLISHED; B-02–B-14 RETAIN THEIR INDIVIDUAL STATES; ALL 18 CANONICAL EVIDENCE ITEMS REMAIN OPEN; A-U-01–A-U-07 REMAIN OPEN; A-U-08/A-U-09 REMAIN NOT AUTHORIZED; P9/B-14 REMAINS NOT GRANTED; 30N FAIL / NO-GO REMAINS ACTIVE.**

Recommended next stage: **32I — P0 Audit-Event Assurance Findings Taxonomy, Severity, Escalation and Closure Evidence Matrix**, documentation-only.
