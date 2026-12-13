# Production Read-Only Inspector — P0 Decision-Package Authority, Signature and Trusted-Time Verification Standard

Stage: **2AZ.3.31Q — P0 DECISION-PACKAGE AUTHORITY, SIGNATURE AND TRUSTED-TIME VERIFICATION STANDARD**  
Branch: `work/wp-01-owner-isolation-stage-2ae`  
Review basis: Stages 31J–31P; canonical 29U evidence/approval dossier; 30L activity readiness/authorization matrix; 30N consolidated evidence-acquisition exit gate; 30Z prioritized blocker-resolution roadmap.  
Disposition: **DOCUMENTARY STANDARD COMPLETE — NO PERSON, DELEGATION, SIGNATURE, KEY, TIME SOURCE OR OWNER DECISION HAS BEEN VERIFIED; P0 NOT SATISFIED; B-01 OPEN / NOT ESTABLISHED; 30N FAIL / NO-GO ACTIVE.**

## 1. Purpose and non-assumption rule

This standard defines how a future independent reviewer must establish (a) the identity of the person purporting to act, (b) that person's role and decision-specific authority, (c) any delegation and its limits, (d) the validity of a signature over the exact immutable decision artifact, and (e) the time and status at which the signature and authority were valid.

A name, email address, repository account, chat statement, uploaded image of a signature, self-asserted title, commit attribution, certificate subject string or possession of a key is not sufficient by itself to prove identity or authority.

No real-world person, owner, delegate, reviewer, approver, identity provider, trust root, signing key, timestamp authority, custodian or source is identified, selected, contacted or verified by this document. No actual owner decision package has been submitted.

## 2. Verification outcomes and fail-closed states

Use distinct outcomes; never collapse them into a generic “verified” flag.

| Outcome | Meaning | Permitted treatment |
|---|---|---|
| NOT RECEIVED | Required artifact or assertion not supplied | No verification; block dependent decision |
| NOT VERIFIED | Verification not performed or evidence insufficient | Do not rely on assertion |
| VERIFIED | All applicable checks passed for the exact subject and time | May be considered within the verified scope only |
| PARTIALLY VERIFIED | Some attributes passed, but one or more required attributes remain unverified | Treat as NOT VERIFIED for the dependent decision |
| EXPIRED | Credential, delegation, approval or time validity window ended | No current reliance |
| REVOKED | Authority, credential, key or certificate was revoked | Apply revocation scope and effective-time analysis; fail closed where validity is uncertain |
| SUSPENDED | Status is temporarily not reliable or use is prohibited | No reliance until competent reinstatement |
| INDETERMINATE | Conflicting, unavailable, stale or unverifiable status information | Block; escalate to competent authority |
| INVALID | Evidence fails integrity, signature, identity or authority checks | Reject the affected assertion/artifact |

“VERIFIED” must always be qualified by the subject, attribute, evidence, scope and verification time. A verified identity does not establish authority; valid authority does not establish a valid signature; a valid signature does not establish the truth or completeness of its contents.

## 3. Identity proofing requirements

A future verification record must establish:
1. the natural person's identity using an approved, documented identity-proofing process appropriate to the decision risk;
2. the provenance, authenticity and current validity of the identity evidence;
3. a reliable binding between the verified person and the account or credential used to sign;
4. the person's organizational role and accountable relationship, where relevant;
5. independent confirmation through a trusted channel not supplied solely by the claimant;
6. any name change, role transition, account reassignment, compromise or identity dispute relevant to the decision date.

Identity evidence must be minimized. Do not copy unnecessary identity documents, personal identifiers or secrets into a broadly accessible decision package. Record the verification method, authority, result, date, evidence reference and limitations; store protected identity material only under a separately approved access, privacy, retention and custody regime.

A repository username, commit author field, profile display name or email address is an identifier, not identity proof. If identity cannot be independently established, record NOT VERIFIED and stop.

## 4. Role and decision-specific authority

Authority must be established separately from identity. The verification record must identify:
- the governing instrument, policy, appointment or delegation that grants authority;
- the issuing authority and its own competence to grant the authority;
- the exact person and role to which authority was granted;
- the permitted decision type and scope, including whether P0 owner decisions are included;
- limitations, exclusions, conditions, monetary/technical/environmental boundaries if any;
- effective-from and effective-until times;
- revocation, suspension, replacement and succession mechanisms;
- evidence that the grant was valid when the decision was signed.

General employment, system administration, repository write access, technical expertise, project participation or authority to prepare documents does not imply authority to approve P0 governance decisions.

If an authority instrument is ambiguous, incomplete, expired, unsigned, revoked, unverifiable or issued by an authority whose competence is not established, classify the decision-maker's authority as NOT VERIFIED and block acceptance.

## 5. Delegation validation

Where a delegate acts for the accountable owner, verify the complete delegation chain, not merely the final person's assertion.

Minimum delegation checks:
1. identity of delegator and delegate independently established;
2. delegator's authority to delegate the specific decision established;
3. delegation instrument authentic, complete, signed and integrity-protected;
4. P0 decision-making power expressly included, not inferred from broad operational language;
5. scope, constraints, conditions and prohibited sub-delegation explicit;
6. start, end, suspension and revocation times established;
7. delegation effective at the decision's trusted signing time;
8. no conflicting delegation, revocation, supersession or authority dispute;
9. any required acceptance or acknowledgement by the delegate recorded;
10. each link in a multi-level delegation chain validated to the root authority.

Delegation cannot exceed the delegator's authority or outlive it. If any link fails, the final delegate's authority is NOT VERIFIED. Do not cure a defective delegation by relying on the delegate's signature, repository access or later informal confirmation.

## 6. Signature and artifact-integrity requirements

A future signed decision must bind to the exact final artifact and its complete manifest. At minimum:
- use a cryptographic signature method and algorithm from a separately approved, current cryptographic policy;
- identify the signature format, algorithm, key identifier and validation profile;
- compute a cryptographic digest over the exact artifact bytes, with unambiguous encoding and canonicalization rules where structured formats require them;
- include or securely bind the decision ID, revision ID, manifest ID, scope, signer identity reference and effective-time claims;
- verify the signature mathematically against the exact digest and the validated public key;
- verify the signed bytes are identical to the artifact presented for review and owner acceptance;
- detect truncation, substitution, encoding changes, duplicate fields, ambiguous parsing and manifest mismatch;
- preserve the original signed bytes, signature object, certificate/credential chain, validation output and verification time.

A signature over a summary, link, mutable web page, repository branch name, unsigned manifest or different revision does not authenticate the final decision package. Recomputing a digest after signing does not prove the signer approved the recomputed artifact.

Do not invent or hard-code an algorithm, key length, certificate authority, trust root or signature provider here. Those choices require a separately approved cryptographic and trust policy. Unsupported, deprecated, weak, ambiguous or unapproved algorithms must fail closed.

## 7. Key and credential lifecycle

For each signing key or credential, verify the approved issuer/trust path and the applicable lifecycle state at signing time and at review time:
- issuance and binding to the verified signer;
- permitted purpose and key usage;
- algorithm and parameter acceptability under the approved policy;
- validity interval;
- secure control and evidence of authorized use;
- rotation, renewal and replacement history;
- suspension, revocation, compromise and incident notices;
- certificate-chain and policy constraints, where certificates are used;
- archived validation material needed to reproduce historical validation.

Key possession alone does not establish that the key belongs to the claimed person or is authorized for P0 decisions. A key's current status does not by itself establish its historical status at the signing time. Conversely, a later compromise or revocation may require retrospective assessment of signatures made during an affected interval.

If compromise time, revocation effective time or historical status cannot be reliably established, classify affected signatures INDETERMINATE and block reliance pending competent determination.

## 8. Trusted-time standard

A timestamp written in a document, filesystem metadata, Git commit, email header, device clock or chat transcript is not, by itself, trusted proof of signing time.

A future package must define and approve:
- an authoritative time source or timestamping service;
- the source's identity, trust basis, accuracy and availability expectations;
- timestamp format and cryptographic binding to the signed artifact or signature;
- validation of timestamp token signature, issuer chain, policy and nonce/request binding where applicable;
- accepted clock tolerance and uncertainty bounds;
- time-zone representation (use unambiguous UTC or offset-aware timestamps);
- source synchronization, monitoring, outage and rollback handling;
- archival retention of timestamp tokens and validation material;
- treatment of leap seconds, clock drift, conflicting timestamps and unavailable historical status.

A timestamp is useful only if its token is cryptographically and contextually bound to the exact signature or artifact and its issuer is trusted under an approved policy. A timestamp does not prove the substantive truth of a decision or the signer's authority.

If trusted time cannot be established within the approved tolerance, do not infer that the signature preceded expiry or revocation. Mark time as INDETERMINATE and block the dependent authority determination.

## 9. Temporal authority and revocation evaluation

For a decision signed at time T, evaluate the identity credential, role, delegation, signing key/certificate, trust chain and timestamp authority as of T, using trustworthy historical status evidence.

The reviewer must distinguish:
- signing time asserted by the signer;
- time attested by a trusted timestamp;
- time the artifact was received;
- time verification was performed;
- effective-from/effective-until time of the decision;
- effective time of any suspension, expiry, revocation or supersession.

The record must show which time governs each determination. Do not substitute receipt time or repository commit time for signing time.

For revocation or compromise:
1. identify the affected credential, authority instrument, key or trust service;
2. establish the revocation/compromise event and effective time from an authoritative source;
3. determine whether the event is prospective, retrospective or time-uncertain under the governing policy;
4. identify all signatures and decisions within the potentially affected interval;
5. assess trusted timestamps and archived status evidence;
6. classify each affected decision VERIFIED, INDETERMINATE or INVALID with rationale;
7. trigger 31P change-control and 31O finding reassessment;
8. prevent reliance until the competent authority resolves uncertainty.

Do not assume that a later revocation automatically invalidates every earlier signature, or that a previously valid signature remains reliable after evidence of key compromise. The applicable policy and facts must determine scope and effective time.

## 10. Independent verification procedure

A future independent reviewer must perform and record these steps in order:

**A0 — Pin the subject.** Obtain the exact decision ID, revision, artifact bytes, digest, manifest and claimed signing event. Reject mutable or ambiguous references.

**A1 — Validate integrity.** Recompute the artifact and manifest digests; compare with signed claims and preserved originals. Record algorithms and tools/versions under an approved procedure.

**A2 — Verify identity.** Validate identity proofing and account/key binding through approved independent evidence.

**A3 — Verify role and authority.** Validate the governing authority instrument, issuer competence, role, decision type, scope and effective period.

**A4 — Verify delegation.** Validate every link, including delegator authority, scope, time, constraints and revocation status.

**A5 — Verify signature.** Validate signature mathematics, key binding, certificate/credential chain, algorithm policy and exact artifact binding.

**A6 — Verify trusted time.** Validate timestamp token/source, artifact/signature binding, issuer trust, accuracy and uncertainty.

**A7 — Verify lifecycle status.** Check expiry, suspension, revocation, compromise, rotation and supersession at relevant times, including historical status.

**A8 — Reconcile claims.** Compare signer, authority, decision scope, conditions, effective dates and manifest against P0-01–P0-12, 31K and 31L requirements.

**A9 — Record disposition.** Provide attribute-level results, evidence references, limitations, unresolved conflicts and an overall fail-closed outcome. A reviewer recommendation is not owner acceptance.

Any failed mandatory step blocks the authority/signature determination. No step may be skipped because another step passed.

## 11. Minimum verification record schema

A future verification record should include:
- verification record ID, reviewer identity/authority and review timestamp;
- decision ID, revision ID, exact artifact digest and manifest digest;
- claimed signer and independently verified identity reference;
- account/credential/key identifiers (non-secret identifiers only);
- role and authority instrument reference, issuer and scope;
- complete delegation chain and validity intervals;
- signature format, algorithm, key/certificate chain and validation result;
- trusted timestamp token/source reference and validation result;
- relevant status/revocation evidence and historical validity conclusion;
- per-step A0–A9 results;
- discrepancies, uncertainty bounds, conflicts and limitations;
- outcome for identity, authority, delegation, signature, time and overall reliance;
- reviewer independence/conflict declaration;
- immutable evidence references and record digest;
- escalation, re-review and retention/custody references.

Do not place private keys, passwords, authentication tokens, recovery secrets or unnecessary identity-document copies in the record.

## 12. Separation of duties and reviewer independence

The person whose authority is being verified must not be the sole verifier of their own identity, authority, delegation, signature or timestamp. The signer must not approve their own verification record. The reviewer must be competent, authorized for the review, independent of the decision and free of unmanaged conflicts.

Where organizational constraints prevent full separation, the exception must be explicitly disclosed and assessed by a competent authority under a pre-approved policy. This standard grants no exception. No reviewer has been appointed.

## 13. Failure handling and escalation

| Condition | Required disposition |
|---|---|
| Identity or account/key binding absent | NOT VERIFIED; block |
| Authority instrument absent or scope ambiguous | NOT VERIFIED; block |
| Delegation chain incomplete | NOT VERIFIED; block |
| Signature mismatch or artifact digest mismatch | INVALID; reject affected artifact |
| Unapproved/weak/unsupported algorithm | INVALID for acceptance under policy; block |
| Timestamp missing or not trusted | Time INDETERMINATE; block time-dependent authority |
| Revocation or compromise status uncertain | INDETERMINATE; suspend reliance and escalate |
| Conflicting identity/authority evidence | INDETERMINATE; independent resolution required |
| Expired or suspended authority | No current reliance |
| Superseded revision presented as current | Reject current-status claim; resolve against 31P register |

Preserve failed verification records and relevant evidence under approved custody rules. Do not silently repair, overwrite or discard failed artifacts. Register material defects under 31O; use 31P to control any proposed correction or replacement.

## 14. Relationship to 31N, 31O and 31P

- **31N:** authority/signature verification is a prerequisite to any ACCEPTED BY AUTHORIZED OWNER disposition; a reviewer cannot substitute for the owner.
- **31O:** failures, contradictions and unresolved uncertainty become review findings with immutable IDs and closure evidence; closure remains review-purpose-only.
- **31P:** any corrected signer, authority, delegation, key, signature, time claim or decision revision must follow immutable versioning, materiality assessment, impact analysis and supersession controls.
- **31L:** all sources must be provenance-checked and bound to exact decision fields and revisions.
- **31M:** handoff and independent review must preserve role separation and immutable package identity.

A successful cryptographic signature does not establish owner authority, and verified authority does not establish that the signed decision is complete, accurate, safe or acceptable.

## 15. Current status reconciliation

| Control | Status |
|---|---|
| Actual P0 owner decision package | NOT SUBMITTED |
| Owner identity | NOT VERIFIED |
| Owner role/decision authority | NOT VERIFIED / NOT ESTABLISHED |
| Delegate/delegation chain | NONE SUBMITTED; NOT VERIFIED |
| Signing key/certificate/trust root | NONE SUBMITTED; NOT VERIFIED |
| Signature over exact P0 artifact | NONE SUBMITTED; NOT VERIFIED |
| Trusted timestamp/time source | NONE SUBMITTED; NOT VERIFIED |
| Independent reviewer | NOT APPOINTED |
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

## 16. Non-execution and safety boundary

This stage is limited to documentary repository work. No person or authority was contacted or verified; no identity evidence, credential, certificate, key, signature or timestamp was received or validated; no owner decision was submitted or accepted.

No scripts, builds, tests, database queries, disposable database operations, credentials, certificates, evidence generation/acquisition/submission, production access/connections, implementation, CI/database changes, migrations, role/grant changes, merge or deployment were performed or authorized.

The existing `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts` remains unchanged and must not be weakened, bypassed or repurposed.

## 17. Final disposition

**STAGE 2AZ.3.31Q COMPLETE — DOCUMENTARY REQUIREMENTS FOR IDENTITY, ROLE, DECISION-SPECIFIC AUTHORITY, DELEGATION, SIGNATURE, ARTIFACT INTEGRITY, KEY LIFECYCLE, TRUSTED TIME, HISTORICAL REVOCATION STATUS, INDEPENDENT VERIFICATION AND FAIL-CLOSED DISPOSITION DEFINED. NO REAL-WORLD IDENTITY, AUTHORITY, SIGNATURE, KEY OR TIME SOURCE WAS VERIFIED. P0 REMAINS NOT SATISFIED; B-01 REMAINS OPEN / NOT ESTABLISHED; B-02–B-14 REMAIN OUTSTANDING; ALL 18 CANONICAL EVIDENCE ITEMS REMAIN OPEN; A-U-01–A-U-07 REMAIN OPEN; A-U-08/A-U-09 REMAIN NOT AUTHORIZED; P9/B-14 REMAINS NOT GRANTED; 30N FAIL / NO-GO REMAINS ACTIVE. NO TEST, EVIDENCE ACQUISITION, PRODUCTION ACCESS OR EXECUTION AUTHORITY IS CREATED.**

Recommended next stage: **31R — P0 Decision-Package Evidence Provenance, Source Authority and Chain-of-Custody Verification Standard**, documentation-only, to specify how each future supporting source is authenticated, attributed, captured, integrity-protected, version-bound and traced without collecting or accepting actual evidence.
