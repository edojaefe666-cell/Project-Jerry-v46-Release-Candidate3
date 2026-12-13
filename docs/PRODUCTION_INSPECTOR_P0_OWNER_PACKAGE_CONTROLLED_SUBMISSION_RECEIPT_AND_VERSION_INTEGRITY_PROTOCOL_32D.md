# Production Read-Only Inspector — P0 Owner Package Controlled Submission, Receipt and Version-Integrity Protocol

Stage: **2AZ.3.32D — P0 OWNER PACKAGE CONTROLLED SUBMISSION, RECEIPT AND VERSION-INTEGRITY PROTOCOL**
Branch: `work/wp-01-owner-isolation-stage-2ae`
Predecessors: Stage 32A owner-input gap register; Stage 32B blank owner submission template and evidence-binding matrix; Stage 32C fail-closed preflight checklist.
Disposition: **CONTROLLED HANDOFF PROCEDURE DOCUMENTED ONLY. NO PACKAGE WAS SUBMITTED, RECEIVED, FROZEN OR VERIFIED. P0 NOT SATISFIED; B-01 OPEN / NOT ESTABLISHED; 30N FAIL / NO-GO.**

## 1. Purpose and control boundary

This protocol defines the minimum controlled process for a future submission of a P0 owner decision package. It covers authorization of the submission channel, sender and recipient roles, transmission manifest, receipt acknowledgement, preservation of received bytes, version/digest binding, custody records, exception handling and referral for independent review.

This protocol does not create a submission channel, appoint a custodian, identify an owner, authorize external contact, collect evidence, or establish that any package exists. A future submission must use a channel and roles separately approved by the competent authority. If no approved channel or custodian exists, stop; do not improvise email, chat, public repository, shared drive or other transport as an approved route.

**Receipt is not acceptance.** Transport delivery, acknowledgement, custody intake, digest matching and preflight completion are separate events. None by itself satisfies P0, closes B-01, accepts residual risk, lifts 30N NO-GO or authorizes downstream activity.

## 2. Roles and separation

| Role | Responsibility | Cannot do solely by virtue of this role |
|---|---|---|
| Accountable owner / authorized delegate | Authors and approves the P0 decision; submits exact final package | Cannot self-certify independent review or infer downstream activity permission |
| Authorized submitter | Transmits the owner's finalized package using the approved channel | Cannot alter the package or substitute a different decision |
| Authorized receiving custodian | Receives, inventories, timestamps, preserves and acknowledges exact bytes | Cannot approve the decision or change package content |
| Independent reviewer | Verifies authority, integrity, completeness, evidence binding and contradictions | Cannot make owner decisions, accept risk or authorize activity |
| Governance decision authority | Makes the formal governance determination under applicable rules | Cannot treat delivery or technical integrity as substantive approval |
| Security/records authority (if designated) | Defines channel, access, retention, encryption and records controls | Cannot expand the P0 scope by operational convenience |

Each role must be assigned to a verified identity under a valid appointment or delegation before the process begins. Required separation and conflict-of-interest controls must be established by the governing authority. Where separation cannot be demonstrated, mark the handoff **BLOCKED** and escalate; do not waive it.

## 3. Preconditions before any future transmission

All of the following must be evidenced before a future package is sent:

- [ ] Competent authority has approved the submission procedure and exact receiving route.
- [ ] Sender, accountable owner/delegate, receiving custodian and reviewer roles are appointed and their authority is verifiable.
- [ ] Submission channel security, access controls, encryption, audit logging, retention and recovery arrangements are approved.
- [ ] Recipient identity and authorized destination are independently confirmed through a trusted directory or separately authenticated channel.
- [ ] Package format, manifest schema, maximum size, allowed file types and attachment rules are defined.
- [ ] Trusted timestamp source and receipt-time recording method are approved.
- [ ] Digest algorithm(s), signature validation method and trust anchors are approved.
- [ ] Custody record format, unique receipt ID and exception escalation contact are defined.
- [ ] Reviewer independence and conflict assessment process is in place.
- [ ] The submitter has completed the Stage 32B owner template and Stage 32C self-check, without treating self-check as independent acceptance.
- [ ] Exact P0 decision outcome, conditions, effective period, expiry and version are stated in the owner's signed package.
- [ ] The final package and manifest are frozen before transmission; any subsequent change requires a new revision and digest.

If any precondition is missing or unverifiable, the route is **NOT READY**. No transmission should be initiated under this protocol.

## 4. Package structure and manifest

A future package should be transmitted as one clearly identified package or a controlled manifest of individually identified artifacts. The manifest must define the complete package boundary and bind every attachment.

Minimum manifest fields:

| Manifest field | Required content |
|---|---|
| Package ID | Unique owner-assigned decision package identifier |
| Revision | Monotonic or otherwise controlled revision identifier |
| Status | Draft / submitted / withdrawn / superseded |
| Accountable owner | Verified identity and role reference |
| Authorized submitter | Verified identity and delegation/appointment reference |
| Intended recipient | Approved recipient identity and destination reference |
| Submission purpose | P0 owner decision package submission |
| Artifact inventory | Exact filename, media type, byte length and artifact ID for every file |
| Artifact digest | Approved algorithm and digest for each artifact |
| Package digest | Approved algorithm and digest over a precisely specified canonical manifest/package representation |
| Signature | Signature reference binding the exact manifest/package revision |
| Trusted time | Signing timestamp and source reference |
| Related revisions | Supersedes, corrects or withdraws references |
| Confidentiality/handling | Approved classification and handling instructions |
| Conditions/expiry | Decision conditions, effective time, expiry and review triggers |
| Evidence crosswalk | P0 field-to-evidence references, exact source revisions and evidence IDs |

Do not assume that hashing a ZIP file, a directory listing or an arbitrary concatenation produces a canonical package digest. The approved procedure must define deterministic byte-level serialization, path normalization, ordering, metadata treatment and attachment inclusion before any digest is computed. If no canonicalization specification exists, record package-level integrity as **NOT ESTABLISHED**; individual file hashes do not substitute for a complete package-boundary definition.

## 5. Controlled transmission sequence

1. **Finalize:** owner completes and approves the exact decision package and all annexes.
2. **Freeze:** submitter creates a read-only snapshot of the complete artifact set. No edits are permitted after signing.
3. **Inventory:** create the manifest listing every artifact, size, format, revision and digest.
4. **Bind:** compute package digest under the approved deterministic manifest specification; bind signature and trusted timestamp to the exact manifest and package revision.
5. **Validate before send:** submitter checks artifact count, filenames, sizes, digests, signatures, recipient and authorization to transmit.
6. **Transmit:** send only through the approved secure channel to the verified destination.
7. **Retain sender record:** preserve the exact transmitted bytes, manifest, digest, signature, timestamp and transport receipt under approved records controls.
8. **Await receipt:** do not infer receipt from a sent-folder entry, delivery indicator or transport status unless the approved protocol defines it as sufficient.
9. **Resolve discrepancies:** any missing file, digest mismatch, unexpected artifact, wrong recipient or interrupted transfer triggers a hold and exception process.
10. **Refer:** only after receipt integrity and inventory are established may the package be referred for independent preflight review. Referral does not mean approval.

No package may be altered in transit or silently repaired at receipt. A correction must be resubmitted as a new, explicitly related revision.

## 6. Receiving and acknowledgement sequence

The receiving custodian, if duly appointed, performs only the following receipt functions:

1. Authenticate the approved submission route and sender identity using the designated controls.
2. Assign a unique receipt event ID; record trusted receipt time and time zone.
3. Preserve the exact received bytes in the approved protected repository, subject to its approved intake procedure.
4. Inventory actual received files and compare them to the sender's manifest.
5. Recompute each artifact digest and the package/manifest digest using the approved method.
6. Validate that the signature binds the exact received manifest/package revision and check the signer identity/authority evidence reference.
7. Record any missing, extra, renamed, truncated, corrupted, duplicated or unreadable artifact.
8. Place the receipt in **QUARANTINED / INTEGRITY UNVERIFIED** state if any material check fails or is indeterminate.
9. If checks pass, record **RECEIVED — INTEGRITY CHECKS RECORDED; SUBSTANTIVE REVIEW PENDING**.
10. Issue an acknowledgement that reports only the receipt facts and current intake status.

The custodian must not edit, normalize, reformat, rename or replace received artifacts. If storage tooling requires internal identifiers or wrappers, preserve original bytes and record the mapping without changing the submitted artifact. Access to the receipt copy must be controlled and logged.

### 6.1 Acknowledgement language

Permitted acknowledgement, after the relevant checks have actually been performed:

> Receipt acknowledged for package [ID], revision [revision], receipt event [ID], at [trusted timestamp]. The received inventory and integrity checks are recorded as [status]. This acknowledgement confirms receipt only. It does not constitute substantive review, owner-decision acceptance, risk acceptance, P0 satisfaction, technical approval, test authorization or production authorization.

Do not issue this acknowledgement as a completed statement until the bracketed facts are verified. If only transport delivery is known, acknowledge transport delivery only and explicitly state that content receipt and integrity are not yet verified.

## 7. Receipt state machine

| State | Entry criteria | Exit criteria | Meaning |
|---|---|---|---|
| NOT SUBMITTED | No controlled transmission initiated | Authorized transmission begins | No receipt exists |
| IN TRANSIT | Approved channel reports transfer in progress | Exact bytes arrive or transfer fails | Transport status only |
| RECEIVED — UNVERIFIED | Bytes arrive; receipt event is logged | Inventory and integrity checks complete or exception raised | Receipt is recorded; no integrity conclusion |
| QUARANTINED — EXCEPTION | Missing/extra file, digest/signature mismatch, wrong destination, provenance gap or other material exception | Authorized resolution/new revision and complete re-intake | No referral as a verified package |
| RECEIVED — INTEGRITY CHECKS RECORDED | Exact inventory/digests/signature/time checks recorded as passing under approved rules | Formal referral to independent reviewer | Receipt integrity recorded only |
| REFERRED — REVIEW PENDING | Reviewer receives controlled reference to exact receipt/revision | Reviewer records a disposition | No substantive acceptance implied |
| RETURNED / WITHDRAWN / SUPERSEDED | Package returned, withdrawn by competent owner or replaced by newer revision | New controlled submission if required | Old receipt remains preserved with status history |

No state transition is implied by elapsed time, informal acknowledgement, branch commit, chat approval or lack of objection.

## 8. Version integrity, corrections and supersession

- Every package revision must have a unique ID/revision and a new digest.
- The manifest must identify the exact artifacts included in that revision.
- A changed byte, annex, signature, decision condition or material metadata field requires a new controlled revision and appropriate re-signing.
- Never overwrite a previously received revision. Preserve it as a historical record with its original receipt and status.
- A corrected submission must explicitly identify the revision it corrects or supersedes and describe the changes.
- Withdrawal, revocation, expiry or supersession must be separately authenticated, timestamped and linked to the affected package.
- Review findings must reference the exact package revision and digest they concern.
- Reviewer notes or findings must not be inserted into the owner's signed artifact. Store them as separate linked records.
- Any discrepancy between sender and receiver digests requires quarantine and investigation; do not choose one digest as authoritative without resolution.
- A new revision does not erase unresolved findings or retroactively authorize activity.

## 9. Custody and access record

For each transfer or custody event, record:

| Field | Required record |
|---|---|
| Package ID / revision / digest | Exact identifiers |
| Receipt/event ID | Unique event reference |
| From / to identities | Verified identities and roles |
| Authority reference | Appointment/delegation/role evidence |
| Event type | Send, receive, verify, quarantine, access, refer, return, withdraw or supersede |
| Event time | Trusted timestamp and timezone |
| Channel / repository | Approved route and controlled location reference |
| Artifact inventory | Exact files and digests affected |
| Integrity result | Method, tool/version if approved, result and exceptions |
| Access reason | Approved purpose and scope |
| Exception/finding reference | Exact linked record |
| Record author and verification | Identity, signature and timestamp as required |

Custody records must be append-only or equivalently protected against silent alteration, with access logging, retention, backup and trusted-time controls defined by the competent records/security authority. This protocol does not designate a repository or custodian.

## 10. Exception and incident handling

Immediately suspend processing and preserve the available receipt/transmission records when any of the following occurs:
- wrong or unverified recipient or sender;
- unapproved channel or unauthorized access;
- missing, extra, renamed, corrupted, truncated or unreadable artifact;
- artifact or package digest mismatch;
- invalid, detached or mismatched signature;
- signer identity, authority, delegation or trusted time cannot be verified;
- inconsistent package ID, revision, manifest or annex reference;
- evidence of post-signature modification;
- custody gap, unexplained access or suspected disclosure;
- conflicting withdrawal, revocation or supersession notices.

The custodian records the exception and escalates through the approved incident/records route. Do not delete, replace or “repair” the affected original. Do not continue referral as if integrity were established. Resolution requires competent authority, documented root cause and, where necessary, a new owner-controlled package revision and full re-intake.

## 11. Referral to independent review

Referral may occur only after:
- submission channel and receipt route are authorized;
- sender and owner authority references are recorded;
- exact receipt ID, package revision and digest are stable;
- inventory and integrity checks have recorded their outcomes;
- all exceptions are disclosed;
- the reviewer is separately appointed and independence/conflict checks are recorded.

The referral packet should include the exact package reference, manifest, receipt acknowledgement, digest/signature verification records, custody history, known exceptions and Stage 32C preflight checklist. The reviewer must access the exact preserved revision and record the digest actually reviewed.

Referral does not mean that the reviewer accepts the package. The reviewer follows the Stage 32C dispositions: RETURN — INCOMPLETE; REJECT — INVALID / CONTRADICTORY; INDETERMINATE — UNVERIFIABLE; or PRELIMINARY CHECKS COMPLETE — REFER FOR AUTHORIZED REVIEW.

## 12. Explicitly prohibited interpretations

- A successful upload or delivery receipt is not proof of owner authority or approval.
- A custodian's acknowledgement is not substantive acceptance.
- A matching digest proves byte equality only under the compared method; it does not prove truth, source authority or completeness.
- A valid signature is not proof of decision competence unless signer authority is separately verified.
- A protected repository does not authorize evidence collection or access to any external system.
- Referral to a reviewer does not mean P0 is satisfied.
- P0 acceptance, if later validly granted, does not itself close B-02–B-14 or authorize testing, disposable-database operations, credentials, evidence acquisition or production inspection.
- A-08/A-09, B-14/P9 and 30N NO-GO retain their independent controls.

## 13. Current status and non-execution boundary

Preserved status:
- P0 **NOT SATISFIED**; B-01 **OPEN / NOT ESTABLISHED**.
- B-02 OPEN; B-03 OPEN / TEST NOT AUTHORIZED; B-04 OPEN; B-05 OPEN / A-04 BLOCKED — F02 OPEN; B-06 OPEN; B-07 OPEN / TEST NOT AUTHORIZED.
- B-08/B-09 BLOCKED; B-10/B-11/B-12 NOT PREPARED; B-13 NOT PREPARED / NOT AUTHORIZED; B-14 NOT GRANTED.
- All 18 canonical evidence IDs OPEN.
- A-U-01–A-U-07 OPEN; A-U-08/A-U-09 NOT AUTHORIZED.
- 30L A-01 NOT PREPARED; A-04 BLOCKED — F02 OPEN.
- 30N **FAIL / NO-GO**.

Documentation-only. No owner or submitter was contacted; no receiving channel or repository was created or designated; no custodian or reviewer was appointed; no package was transmitted, received, stored, hashed, signed, verified or referred; no evidence was collected.

No tests, scripts, builds, queries, credentials, production access, implementation, CI/database changes, migrations, role/grant changes, merge or deployment were performed or authorized.

The existing `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts` remains unchanged and must not be weakened, bypassed or repurposed.

## 14. Final disposition

**STAGE 2AZ.3.32D COMPLETE — CONTROLLED SUBMISSION PRECONDITIONS, ROLE SEPARATION, PACKAGE MANIFEST, TRANSMISSION AND RECEIPT SEQUENCES, RECEIPT STATE MACHINE, VERSION/DIGEST INTEGRITY, CUSTODY RECORDS, EXCEPTION HANDLING AND INDEPENDENT-REVIEW REFERRAL DOCUMENTED. NO PACKAGE WAS SUBMITTED, RECEIVED, FROZEN, HASHED, SIGNED, VERIFIED OR REFERRED. P0 REMAINS NOT SATISFIED; B-01 REMAINS OPEN / NOT ESTABLISHED; B-02–B-14 RETAIN THEIR INDIVIDUAL STATES; ALL 18 CANONICAL EVIDENCE ITEMS REMAIN OPEN; A-U-01–A-U-07 REMAIN OPEN; A-U-08/A-U-09 REMAIN NOT AUTHORIZED; P9/B-14 REMAINS NOT GRANTED; 30N FAIL / NO-GO REMAINS ACTIVE. NO TEST, EVIDENCE ACQUISITION, PRODUCTION ACCESS OR EXECUTION AUTHORITY IS CREATED.**

Recommended next stage: **32E — P0 Owner Package Intake-to-Review Responsibility and Segregation-of-Duties RACI Matrix**, documentation-only, to map accountable, responsible, consulted and informed roles across submission, receipt, integrity verification, independent review, owner decision, risk acceptance and change/withdrawal—without appointing people or implying that the required roles currently exist.
