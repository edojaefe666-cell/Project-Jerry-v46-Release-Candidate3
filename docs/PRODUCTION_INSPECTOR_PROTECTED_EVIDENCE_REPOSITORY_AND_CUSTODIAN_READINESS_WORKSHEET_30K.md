# Production Read-Only Inspector — Protected Evidence Repository and Custodian Readiness Worksheet

Stage: **2AZ.3.30K — DOCUMENTATION-ONLY READINESS WORKSHEET**
Disposition: **BLANK SELECTION CRITERIA PREPARED — NO REPOSITORY OR CUSTODIAN SELECTED; F01/F02/F03 OPEN**

## 1. Purpose and authority boundary

This worksheet defines the criteria and records required before an evidence repository or custodian can be selected for future F01/F02/F03 evidence. It does not select or recommend a provider, create a repository, appoint a custodian, grant access, establish retention, transfer data, collect evidence, or authorize production activity.

Repository selection requires the accountable owner and applicable evidence-governance/security/records authorities. Custodian appointment requires a separately recorded appointment with verified identity, authority, scope, term and separation-of-duties controls. A storage product's advertised features are not proof that the configured service meets these requirements.

All selections and approvals remain **NOT SELECTED / NOT APPROVED**. Keep credentials, private keys, access tokens, production connection strings, personal identity documents and protected evidence out of Git and ordinary project artifacts.

## 2. Repository capability requirements

For each candidate repository, record evidence that the exact service, plan, configuration and operating model provide:

1. **Identity and provenance:** legal/service owner, service identity, deployment/region, tenant/account boundary, service version and authoritative configuration export or attestation.
2. **Strong access control:** named identities, least privilege, MFA or equivalent strong authentication, scoped roles, separation of administrator/custodian/reviewer, periodic access review and prompt revocation.
3. **Encryption:** transport encryption and at-rest encryption, key ownership/control, key rotation, recovery and revocation processes; no claim is accepted without configuration-level proof.
4. **Integrity and tamper evidence:** immutable or retention-locked object versions, cryptographic digest verification, append-only audit events, administrative-change logging, and detection of deletion, overwrite, rollback or unauthorized retention changes.
5. **Versioning and preservation:** stable object/version IDs, retention of original bytes, no silent overwrite, explicit supersession and controlled legal hold where applicable.
6. **Availability and recovery:** documented durability/availability commitments, backup and restore design, recovery owner, tested restore evidence and outage/continuity procedure appropriate to the approved scope.
7. **Auditability:** exportable access, mutation, policy, key, retention and administrative audit logs with trustworthy timestamps, protected retention and independent review.
8. **Data location and governance:** approved region/jurisdiction, data classification, privacy/records obligations, subprocessors, cross-border transfer constraints and contractual terms.
9. **Retention and disposal:** approved retention schedule, hold/suspension behavior, deletion authorization, deletion verification and audit evidence; retention must not be shortened by routine lifecycle rules.
10. **Exportability and exit:** complete export of original objects, metadata, versions, digests, signatures and custody events in a usable form, with verified migration/exit procedure and no vendor lock-in assumption.
11. **Operational security:** incident notification, vulnerability/patch management, support lifecycle, service-account controls, break-glass access and independent assurance reports relevant to the exact service configuration.
12. **Scope fit:** capacity and object-size limits, deterministic retrieval, pagination/completeness, supported cryptographic algorithms, signed receipts and integration boundaries needed by the approved evidence protocol.

A feature is **UNVERIFIED** until configuration-specific, current evidence is reviewed. Marketing statements, generic compliance badges or a provider name alone do not establish control effectiveness.

## 3. Candidate repository comparison record

Complete one row per candidate only after authorized identification. Do not place secret endpoints, account IDs, access tokens or protected evidence links in this table.

| Field | Candidate A | Candidate B | Candidate C |
|---|---|---|---|
| Provider / service / exact plan | NOT IDENTIFIED | NOT IDENTIFIED | NOT IDENTIFIED |
| Tenant / deployment boundary reference (non-secret) | NOT IDENTIFIED | NOT IDENTIFIED | NOT IDENTIFIED |
| Region / jurisdiction | NOT IDENTIFIED | NOT IDENTIFIED | NOT IDENTIFIED |
| Exact configuration revision / digest | NOT IDENTIFIED | NOT IDENTIFIED | NOT IDENTIFIED |
| Access-control evidence | NOT REVIEWED | NOT REVIEWED | NOT REVIEWED |
| Encryption and key-control evidence | NOT REVIEWED | NOT REVIEWED | NOT REVIEWED |
| Immutable version / retention-lock evidence | NOT REVIEWED | NOT REVIEWED | NOT REVIEWED |
| Audit-log integrity / trusted-time evidence | NOT REVIEWED | NOT REVIEWED | NOT REVIEWED |
| Backup / restore evidence | NOT REVIEWED | NOT REVIEWED | NOT REVIEWED |
| Retention / legal hold / deletion evidence | NOT REVIEWED | NOT REVIEWED | NOT REVIEWED |
| Export / exit evidence | NOT REVIEWED | NOT REVIEWED | NOT REVIEWED |
| Contract / privacy / data-location review | NOT REVIEWED | NOT REVIEWED | NOT REVIEWED |
| Residual risks / limitations | NOT RECORDED | NOT RECORDED | NOT RECORDED |
| Independent reviewer | NOT APPOINTED | NOT APPOINTED | NOT APPOINTED |
| Decision authority / signed decision reference | NOT RECORDED | NOT RECORDED | NOT RECORDED |
| Current state | NOT SELECTED | NOT SELECTED | NOT SELECTED |

## 4. Custodian appointment and separation of duties

The accountable owner must record a distinct custodian appointment before any protected evidence is accepted into custody. The appointment record must include:

- Verified natural-person or controlled service identity and identity-proofing reference.
- Employer/organizational role and evidence-custody authority.
- Exact repository, evidence classes, permitted actions and explicit exclusions.
- Appointment start, expiry/review date, revocation method and handover procedure.
- Required training and acknowledgement of evidence-handling rules.
- MFA/device/security requirements and permitted access channels.
- Conflict-of-interest and separation-of-duties assessment.
- Backup/deputy custodian, if permitted, with separately verified appointment.
- Incident reporting and escalation contacts maintained in the approved protected system.
- Signed appointment payload, exact digest, trusted timestamp and protected approval reference.

The custodian must not unilaterally approve their own custody events, accept their own technical evidence, approve a finding they produced, or alter historical custody records. Repository administrator, evidence custodian, evidence producer/operator and independent reviewer should be distinct where required by the approved control model. Any unavoidable exception requires explicit, time-limited owner approval, documented risk and compensating independent review before the activity.

## 5. Access and custody control matrix

| Role | Permitted actions (subject to approved policy) | Prohibited / restricted actions |
|---|---|---|
| Evidence producer / operator | Submit a sealed artifact and its manifest through approved intake | Change prior versions; approve own artifact; broaden scope |
| Custodian | Receive, assign immutable ID, preserve, verify receipt metadata, record transfer/access events | Alter payload silently; erase history; decide technical acceptance |
| Independent technical reviewer | Read exact version; verify digest, provenance, scope and content; record disposition | Modify source artifact; act as its sole producer/custodian; close findings alone |
| Owner / evidence-governance authority | Approve repository, retention, custodian appointment and policy | Bypass domain-specific DBA/PKI approvals |
| Repository administrator | Maintain approved service configuration and availability | Unlogged access, unapproved retention changes, silent deletion/overwrite |
| Auditor | Read audit trail and verify control operation within approved scope | Modify evidence or custody history |

Enforce least privilege, named accounts, strong authentication, just-in-time or time-bounded elevated access where available, periodic recertification, immediate revocation on role change, and auditable break-glass use. Service identities must be non-interactive where feasible, narrowly scoped and independently rotated.

## 6. Intake, integrity and chain-of-custody requirements

Before an artifact is marked **EVIDENCE SUBMITTED**:

1. Confirm the exact evidence ID, open finding, approved scope and activity-specific authorization.
2. Receive through an approved authenticated channel into a restricted intake area.
3. Preserve original bytes; calculate SHA-256 at intake and verify against the producer's independently supplied digest where available.
4. Record immutable object/version identifier, media type, byte size, source/producer identity, collection method, UTC timestamp and trusted-time basis.
5. Verify signature/attestation and signer authority using an approved trust process; record uncertainty or failure.
6. Create an append-only custody event with from/to identities, purpose, authorization reference, timestamp, location reference, digest before/after and signed audit receipt.
7. Restrict access to named authorized roles and log all read, copy, export, transformation and administrative actions.
8. If redaction or transformation is necessary, preserve the original, create a separately identified derivative, record method/tool/version and link both digests.
9. Any mismatch, missing page/object, incomplete pagination, unknown source, unverifiable time, signature failure, unexplained transformation or custody gap results in quarantine and **INDETERMINATE/REJECTED** disposition pending authorized review; never silently repair or infer completeness.
10. **EVIDENCE SUBMITTED** means receipt into protected custody only. It does not mean artifact ACCEPTED or finding CLOSED.

## 7. Trusted time, signatures and audit integrity

The repository and custody process must identify the authoritative time source, synchronization method, maximum permitted uncertainty, monitoring and failure response. Record UTC timestamps and the basis/uncertainty for each material custody event. If trusted time is unavailable or uncertainty exceeds the approved bound, suspend the affected event and mark its timing **INDETERMINATE**.

Where signed receipts or attestations are used, document the signing authority, algorithm, key/certificate identity reference, validation procedure, validity period, revocation checks, rotation and compromise response. Never store private key material in the project repository or the evidence manifest. A signature proves only what the validated signer and signed payload actually establish; it does not prove technical correctness or completeness by itself.

Audit logs must be protected against alteration by the same identities whose actions they record. Record and alert on policy changes, role changes, retention changes, key events, object deletion/overwrite attempts, break-glass access, export and audit-log gaps. Preserve log integrity and trusted time independently of the evidence object where practicable.

## 8. Retention, legal hold, deletion and exit

Before selection, the owner and applicable records/privacy/legal authority must approve:

- Evidence-class retention periods and the event from which each period runs.
- Legal/regulatory hold process and precedence over routine deletion.
- Who may authorize retention changes, deletion and release from hold.
- Immutable retention-lock configuration and safeguards against premature expiry.
- Deletion scope across versions, replicas, exports, caches and backups, including limitations.
- Verifiable deletion receipt and independent audit.
- Preservation of superseded/rejected artifacts and historical custody events as required.
- Export format, metadata, signatures, digests, version history and custody-chain continuity.
- Exit/migration test and secure provider termination process.

Do not delete or overwrite an artifact to correct it. Create a new version and link supersession. No deletion or retention-policy change is authorized by this worksheet.

## 9. Readiness evidence required before repository selection

For each candidate, the review package must include current, configuration-specific proof for:

- [ ] Service identity, tenant boundary and deployment/region.
- [ ] Access-control model, role definitions, MFA and access-review process.
- [ ] Encryption in transit/at rest and key-control evidence.
- [ ] Immutability/versioning/retention-lock behavior, including administrator threat model.
- [ ] Audit-log completeness, integrity, export and trusted-time basis.
- [ ] Backup, restore and continuity controls.
- [ ] Retention, legal hold, deletion and disposal behavior.
- [ ] Data classification, jurisdiction, privacy/records and contractual review.
- [ ] Export/exit procedure and preservation of custody metadata.
- [ ] Incident response, support lifecycle and relevant independent assurance.
- [ ] Exact configuration digest/revision and independent reviewer report.
- [ ] Owner/evidence-governance approval binding to exact candidate and scope.

A missing, stale, contradictory or unverifiable item blocks selection. Do not infer a PASS from provider reputation, generic certification or an empty audit log.

## 10. Custodian readiness and appointment checklist

- [ ] Owner has approved repository-selection criteria and scope.
- [ ] Repository candidate passed configuration-specific independent review.
- [ ] Evidence classification and permitted data location are approved.
- [ ] Retention, hold, deletion and exit rules are approved.
- [ ] Custodian identity and authority are verified through the approved process.
- [ ] Appointment scope, term, access, deputy and revocation are documented.
- [ ] Producer/custodian/reviewer/admin separation is assessed and enforced.
- [ ] Trusted-time and signed custody-receipt process is validated.
- [ ] Append-only/tamper-evident audit controls are independently reviewed.
- [ ] Incident, handover, recovery and audit procedures are documented.
- [ ] Owner and applicable security/records authorities have signed the exact appointment and repository decision.

No evidence intake may begin until the relevant activity-specific authorization is separately granted and all required gates pass.

## 11. Stop conditions

Stop selection or intake and preserve the unresolved state if any of the following occurs:

- Repository identity, tenant, region or configuration cannot be verified.
- Access is shared, anonymous, over-privileged or not independently auditable.
- An administrator can silently alter/delete evidence or its audit trail without detection.
- Retention can expire or be shortened without authorized, logged controls.
- Trusted time, digest validation, signatures or custody receipts are missing or unreliable.
- Data location, privacy, legal hold or contractual requirements are unresolved.
- Backup/restore, export or exit behavior cannot preserve evidence and custody metadata.
- Custodian authority, identity, appointment term or separation of duties is unclear.
- Audit events are missing, mutable, incomplete or have unexplained gaps.
- Any approval is expired, unsigned, scope-mismatched or not bound to the exact candidate revision/digest.

Unknown or unverifiable state remains **INDETERMINATE**. Do not proceed using a weaker storage option by default.

## 12. Current snapshot

- Repository candidates: **NOT IDENTIFIED**.
- Repository provider/configuration: **NOT SELECTED / NOT APPROVED**.
- Evidence custodian/deputy: **NOT APPOINTED**.
- Access policy, retention schedule, legal hold and deletion policy: **NOT APPROVED**.
- Trusted-time source and signed custody receipt configuration: **NOT SELECTED / NOT VERIFIED**.
- Protected evidence: **NONE SUBMITTED OR ACCEPTED**.
- F01/F02/F03: **OPEN**.
- Evidence acquisition, implementation, test execution, credentials, production access, merge and deployment: **NOT AUTHORIZED**.
- Existing disposable-test guard: **MUST REMAIN UNCHANGED**.

## 13. Stage disposition

**Stage 2AZ.3.30K complete — protected evidence repository and custodian readiness criteria documented. No provider selected, custodian appointed, access granted, retention policy approved, evidence collected, or execution authorized.**
