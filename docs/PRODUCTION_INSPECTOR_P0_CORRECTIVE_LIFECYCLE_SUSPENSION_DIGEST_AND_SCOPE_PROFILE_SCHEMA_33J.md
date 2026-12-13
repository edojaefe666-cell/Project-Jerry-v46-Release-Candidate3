# Stage 2AZ.3.33J — Corrective Lifecycle, Suspension, Digest and Scope-Profile Schema Revision

**Disposition: CORRECTIVE PROPOSAL ISSUED; FIVE STAGE 33I FINDINGS ADDRESSED AT SCHEMA LEVEL; NOT ADOPTED; NOT READY FOR DECISION-RECORD POPULATION PENDING STAGE 33K INDEPENDENT AUDIT. STAGE 32N REMAINS CONTROLLING.**

## 1. Re-fetched baseline and precedence

This proposal was prepared after re-fetching:
- Stage 33H corrected applicability schema, blob `f77095e0bf4960688de7c75da94b2e20f0afc9f6`.
- Stage 33I independent re-audit, blob `d48f1e8585756b5ed34e28cb30a87aecbddf69fe`.
- Stage 33A evidence lifecycle proposal, blob `7de687ed3451efe243673a23206b2586ef6be7b2`.
- Stage 32N controlling matrix, blob `6fad5932663e1608a9304f1f6868f191e3e93225`.

Stage 32N remains the controlling dependency, accountability and closure matrix. Stage 33A remains a proposed artifact/evidence lifecycle model. Stages 33H/33I/33J are schema proposals and audits only. Nothing in this document amends a controlling Stage 32N dependency, makes an applicability decision, accepts evidence, closes a blocker, appoints a person or grants authority.

## 2. Stage 33I finding disposition

| Finding | Corrective provision in this proposal | Status |
|---|---|---|
| 33I-F01 — digest/canonical serialization underspecified | §3 defines algorithm identifier, canonical encoding, field order, null/empty rules, boundaries and a dummy test vector | Addressed at proposal level; requires independent audit and RV-10A policy approval |
| 33I-F02 — suspension absent from applicability vocabulary | §4 adds a separate reliance state machine; underlying applicability decision is preserved | Addressed at proposal level |
| 33I-F03 — evidence lifecycle not bound to applicability references | §5 requires exact lifecycle-record and artifact-version/digest bindings with allowed-state mapping | Addressed at proposal level |
| 33I-F04 — scope profiles/digest insufficiently deterministic | §6 defines versioned dependency-class profiles and canonical scope digest | Addressed at proposal level |
| 33I-F05 — duplicate crosswalk heading | This is a new additive schema; any future consolidated 33H successor must contain one section-4 heading only | Addressed in this successor artifact; 33H is retained unchanged as history |

## 3. Canonical digest and serialization contract

### 3.1 Algorithm identifiers and versioning

For this proposed schema version, all tuple, scope-profile, scope-instance and impact-set digests use the explicit algorithm identifier `sha-256` (SHA-256), producing a 32-byte digest represented as 64 lowercase hexadecimal characters.

The algorithm is a proposal, not an approved runtime cryptographic policy. Before any operational record uses it, RV-10A must approve the digest algorithm, schema, immutable storage and signature/trusted-time controls. If the controlling security policy requires another algorithm, this proposal must be revised through a new schema version and independent review; do not silently substitute algorithms or compare digests from different algorithm identifiers.

Every digest record must carry:
- `digest_algorithm`: exact identifier, initially `sha-256`;
- `canonicalization_id`: exact versioned canonicalization profile;
- `schema_version` and `schema_digest`;
- `payload_kind` and exact payload boundary;
- `digest_value`: lowercase hexadecimal;
- `computed_at` and trusted-time policy reference when an actual record is later authorized.

### 3.2 Canonicalization profile JCS-NFC-1

Proposed canonicalization identifier: `JCS-NFC-1`.

1. Input is a typed schema object validated against the exact schema version before serialization.
2. All string values are Unicode NFC normalized before canonicalization. A normalization collision or a value that changes an identifier/source token is a validation error requiring source correction; do not silently rewrite registered identifiers.
3. Serialize using JSON Canonicalization Scheme (RFC 8785) over UTF-8 bytes.
4. Reject duplicate object keys, invalid Unicode, non-finite numbers, unsupported values, unknown fields and schema-invalid types before serialization.
5. Object property ordering and number/string serialization follow RFC 8785. Arrays retain their schema-defined order.
6. Required strings may not be omitted, null or empty. Optional fields use either explicit JSON `null` or omission only where the schema explicitly permits it; those forms are not interchangeable. Empty arrays are distinct from null and omission.
7. No trailing newline, byte-order mark, surrounding whitespace or transport wrapper is included in the digest input.
8. The digest is SHA-256 over the exact canonical UTF-8 payload bytes. Store the canonical payload and digest together; never hash a digest field into its own payload.

### 3.3 Exact dependency tuple payload

The tuple is serialized as a five-element JSON array, preserving this exact positional order:
1. `from_id`
2. `to_id`
3. `edge_type`
4. `applicability_condition`
5. `source_clause`

All five members are required non-empty strings. For an unconditional edge, use the explicit token `ALWAYS` for applicability_condition; do not use an empty string, null, omission or wildcard. A conditional edge must carry the exact condition text/identifier grounded in its controlling clause. A supplemental proposal must never be represented as a controlling source clause.

The tuple digest input is a canonical envelope with exact fields:
`canonicalization_id`, `schema_version`, `payload_kind` = `DEPENDENCY_TUPLE`, `tuple_members` (the ordered five-element array), and `edge_register_revision` (immutable path/blob/commit reference).
A new tuple ID and digest are required whenever any tuple member, schema version, edge-register revision or controlling clause changes. The decision record binds both the exact tuple payload and its digest.

### 3.4 Non-operational test vector

This dummy vector verifies only byte-level serialization and SHA-256 calculation. It is not a Jerry dependency, a project source, an evidence record or an authority decision.

Canonical UTF-8 payload (exact bytes; no final newline):

`["SRC-DEMO","RV-DEMO","REQUIRES","ALWAYS","EXAMPLE-CLAUSE"]`

Expected SHA-256:

`c14af0ff68819f7833a37a4f2465c3d1490a494a24adcf6e9051fe00456d54a1`

An independent implementation must reproduce this exact digest for this exact byte sequence. Passing this vector does not validate an operational artifact or authorize a decision.

## 4. Separate applicability and reliance state machines

### 4.1 Applicability decision state

The applicability decision axis retains the Stage 33H semantic distinction and uses:
- `PROPOSED`
- `UNRESOLVED`
- `APPLICABLE`
- `NOT_APPLICABLE` (only where the exact controlling Stage 32N condition permits it and positive exclusion evidence is independently verified)
- `REJECTED`
- `SUPERSEDED`
- `REVOKED`
- `EXPIRED`

For `CONTROLLING_UNCONDITIONAL`, `NOT_APPLICABLE` is prohibited. For conditional Stage 32N rows, N/A requires the exact clause, condition, scope, competent authority and independently verified positive exclusion evidence. Stage 32N RV-19 is not blanket-conditional: its row states RV-02–RV-16, complete evidence, authorized access and RV-01/RV-05 authority validation. No blanket exclusion may be inferred. RV-04, RV-11, RV-17 and RV-22 retain only the conditional wording expressly present in Stage 32N.

### 4.2 Independent reliance state

Add a separate required field `reliance_status`, which controls whether a decision may currently be relied upon:
- `NOT_EVALUATED`: no valid applicability decision exists.
- `RELIABLE`: underlying decision is valid, in date, correctly scoped, evidence-bound and all required downstream acknowledgements are verified.
- `SUSPENSION_PENDING`: a suspension trigger has occurred; propagation/acknowledgement is not complete. Reliance is immediately prohibited.
- `SUSPENDED`: affected use is blocked; retain the underlying applicability decision unchanged for audit history.
- `REINSTATEMENT_PENDING`: remediation and revalidation submitted; reliance remains prohibited until all required approvals and acknowledgements complete.
- `TERMINATED`: underlying decision is expired, revoked, rejected or superseded; cannot be reinstated as the same decision.

The effective-use rule is fail-closed: only `applicability_status = APPLICABLE` AND `reliance_status = RELIABLE` may be treated as an applicable, currently reliable dependency decision. `NOT_APPLICABLE` can be relied upon as an exclusion only when `reliance_status = RELIABLE` and all conditional-exclusion evidence/authority checks remain valid. Any other combination is non-reliance. Neither state axis changes source closure, target RV status or activity authorization.

### 4.3 Suspension triggers and transitions

Triggers include expiry; revocation or suspension of authority/delegation; artifact or lifecycle-record revocation; trust root, signer, policy or trusted-time invalidation; source/target/edge/schema/scope revision; digest mismatch; scope mismatch; evidence lifecycle state becoming ineligible; incomplete or failed downstream impact propagation; missing acknowledgement; or an independently confirmed integrity/authority incident.

Required sequence:
1. Append an immutable transition event binding the prior decision ID, tuple digest, scope digest, trigger record, trusted time and policy version.
2. Immediately set reliance to `SUSPENSION_PENDING`; no new use is permitted while propagation runs.
3. Enumerate affected dependent records from the versioned dependency graph; bind the exact impact-set digest and graph revision.
4. Issue a suspension notice to every affected downstream record owner/custodian; record signed or otherwise policy-approved acknowledgements, failures and delivery evidence.
5. Set `SUSPENDED` only after the suspension event and impact set are immutable. Missing/failed/unverifiable acknowledgements keep the state at `SUSPENSION_PENDING` and prohibit reliance.
6. Preserve the original applicability decision and all prior events; do not rewrite history or convert an expired/revoked decision into a fresh valid one.
7. Reinstatement requires a new decision record or formally linked successor decision, new evidence/lifecycle checks, current tuple/scope/schema baselines, independent verification, competent authority approval and complete downstream reinstatement acknowledgements. The old decision remains suspended/terminated in history.

### 4.4 Status-axis non-interference

The schema must retain separate fields for `applicability_status`, `reliance_status`, `dependency_closure_status`, `target_rv_status` and `activity_authorization_status`. No value may be inferred from another axis. A suspended applicability record does not close or reopen the source blocker or target RV; an accepted source artifact does not grant activity authority.

## 5. Explicit binding to Stage 33A evidence lifecycle

### 5.1 Mandatory lifecycle binding per evidence reference

Every evidence reference used to support an applicability or exclusion decision must include:
- `canonical_evidence_id` where the reference maps to one of the 18 canonical U-* IDs; decomposition labels such as U-ALL-02A/B must not create extra canonical IDs;
- `evidence_lifecycle_record_id` and immutable lifecycle-record locator/revision;
- `artifact_version_id`, exact artifact digest algorithm/value, byte size where applicable, source identity, origin and custody reference;
- `evidence_lifecycle_state` copied from the controlling Stage 33A record, never locally invented;
- `scope_verification_record_ref`, provenance-verification record ref, acceptance decision ref and trusted-time policy ref as applicable;
- `lifecycle_snapshot_digest` or immutable snapshot reference binding the state observed at decision time;
- `evidence_use_role` (supporting applicability, supporting exclusion, source closure, authority, or independent verification);
- `evidence_validity_window`, supersession/revocation links and known limitations.

### 5.2 Allowed evidence states by use

| Stage 33A lifecycle state | Permitted use in an applicability decision |
|---|---|
| SPECIFIED | Schema/expected-inventory reference only; never proof |
| SUBMITTED | Intake visibility only; never proof |
| PROVENANCE-VERIFIED | May support provenance facts only; not accepted evidence |
| SCOPE-VERIFIED | May support exact-scope matching only; not accepted evidence |
| REVIEW-PENDING | Pending context only; cannot support ACCEPTED applicability or N/A exclusion |
| ACCEPTED | May support only the exact criteria/scope/version accepted by the competent authority, while unexpired and unrevoked |
| REJECTED | Cannot support acceptance or exclusion; retained as negative/contradictory history |
| INDETERMINATE | Cannot support acceptance or exclusion; decision remains UNRESOLVED |
| SUPERSEDED | Historical lineage only; cannot support current reliance unless a controlling rule expressly accepts a retained historical fact and the decision states that limited purpose |
| REVOKED | Cannot support current reliance; triggers impact propagation and suspension |

Evidence state eligibility does not itself decide dependency applicability. An ACCEPTED artifact is only one input and cannot substitute for the competent applicability decision or source closure decision.

### 5.3 Continuous validity and propagation

At decision creation and every subsequent reliance check, verify lifecycle state, exact artifact version/digest, scope, acceptance criteria, validity interval, revocation/supersession events and trust/time policy. Any state change that makes a referenced artifact ineligible triggers §4 suspension. The decision record must bind the lifecycle snapshot and the later event history; a stale snapshot cannot prove current validity.

For a NOT_APPLICABLE decision, absence or lack of an artifact is never sufficient. A bounded, independently verified absence/coverage attestation must define universe, query/method, coverage, time, limitations and source lifecycle record. If completeness cannot be demonstrated, remain UNRESOLVED.

## 6. Versioned exact-scope profiles and deterministic scope digest

### 6.1 Profile registry

Every decision must identify `scope_profile_id`, `scope_profile_version`, `scope_schema_version` and immutable profile digest. Profiles are versioned by dependency class and registered edge type. A profile cannot weaken Stage 32N or convert supplemental proposal edges into controlling dependencies.

### 6.2 Universal mandatory dimensions

For every controlling dependency decision, the following dimensions are mandatory and must be populated with exact values or a typed, source-grounded `NOT_APPLICABLE` value:
- source node ID and immutable source-register revision;
- target RV ID and immutable Stage 32N revision;
- controlling clause/row locator and dependency tuple ID/digest;
- candidate/system identity and version, or an explicit reason that no candidate has yet been selected;
- environment class, or an explicit reason the decision is pre-environment governance only;
- domain and exact criteria/protocol version, or a controlling basis for pre-criteria unresolved status;
- exact decision validity interval and trusted-time policy reference;
- evidence inventory IDs, exact versions/digests and lifecycle snapshot references, or explicit `NONE_WITH_BOUNDED_REASON` where no evidence is being relied upon;
- exclusions list (which may be empty but cannot be omitted);
- schema/profile version and scope digest.

A typed `NOT_APPLICABLE` dimension is not a free-form null: it contains a code, reason, controlling clause/authority reference and evidence reference or a statement that the record remains UNRESOLVED pending such support. Empty, null, omitted, wildcard or inherited values cannot satisfy a mandatory dimension.

### 6.3 Conditional profile dimensions

Profiles may add mandatory dimensions where the dependency involves:
- reviewer identity, appointment, competence, conflict and role separation;
- repository, custody, data classification and access class;
- activity type, exact action, environment, permitted methods and stop conditions;
- F01/F02/F03 evidence domain, artifact IDs, runtime/build/query/role/fixture scope;
- trusted-time, signer, trust root and revocation policy;
- expiry, revocation, downstream impact set and acknowledgement set.

A dimension may be omitted only when the registered profile explicitly marks it OPTIONAL and the controlling clause does not require it. Conditional dimensions must be resolved from the exact Stage 32N condition and cannot be assumed irrelevant. Unknown relevance forces `UNRESOLVED`.

### 6.4 Scope serialization and digest

Serialize a versioned envelope containing `canonicalization_id`, `scope_schema_version`, `scope_profile_id`, `scope_profile_version`, `profile_digest`, `dependency_tuple_digest`, `target_rv_id`, and the complete typed scope object. Use §3.2 JCS-NFC-1 and §3.1 SHA-256. The scope digest binds every required dimension, typed N/A rationale, exclusions, time interval and exact evidence/lifecycle bindings. Profile/schema changes require a new scope digest and new decision record.

### 6.5 Profile validation outcomes

- Missing required dimension, unsupported N/A, wildcard, inherited value, ambiguous condition, unknown profile, stale profile digest or mismatch → `UNRESOLVED`.
- A supplemental-only edge cannot use a controlling-dependency scope profile to create a new obligation.
- A controlling unconditional edge cannot be excluded by a scope profile.
- RV-19 remains subject to its full Stage 32N dependency wording; no profile may turn its RV-02–RV-16 dependency into a blanket conditional exclusion.
- RV-04, RV-11, RV-17 and RV-22 conditional treatment must quote the exact controlling Stage 32N clause and independently verify any exclusion.

## 7. Crosswalk and inventory preservation

The Stage 33H 22-row crosswalk is not rewritten in this proposal. A future consolidated successor must reproduce exactly one section-4 heading and exactly one row for each RV-01–RV-22. No row may be added, deleted, reordered in a way that changes meaning, or made controlling from a supplemental source without a formally approved Stage 32N amendment.

Canonical inventory remains 22 RV rows, 14 B nodes, 18 U evidence IDs, 9 A-U nodes, 11 P gates and 4 proposed ACT nodes. U-ALL-02 remains one canonical evidence ID; U-ALL-02A/B are decomposition/lifecycle nodes only. P0–P8 proposed links to RV-17/RV-19 remain supplemental. RV-22 retains its Stage 32N references to all P0–P10 and B-01–B-14.

## 8. Validation checklist for Stage 33K

An independent auditor must verify:
1. Exact SHA-256 output for the dummy tuple test vector.
2. Canonicalization rejects duplicate keys, invalid Unicode, invalid types and forbidden null/empty substitutions.
3. Tuple envelope binds all five members and immutable edge-register revision.
4. Scope digest binds profile/schema version, required dimensions, typed N/A reasons and lifecycle references.
5. Applicability and reliance are distinct; SUSPENSION_PENDING blocks use immediately.
6. Incomplete downstream acknowledgement prevents SUSPENDED closure and keeps reliance blocked.
7. Reinstatement requires a new valid decision and complete revalidation/acknowledgements.
8. Every evidence reference binds the Stage 33A lifecycle record, exact artifact version/digest and lifecycle snapshot.
9. REJECTED, INDETERMINATE, SUPERSEDED and REVOKED evidence cannot silently support current acceptance.
10. The unconditional N/A prohibition and exact Stage 32N conditional limits are preserved, especially RV-19.
11. Exactly 22 RV rows and the canonical inventories remain unchanged.
12. One section-4 heading only in any consolidated successor; Stage 33H remains immutable history.
13. Stage 32N remains controlling and unchanged.
14. No actual decision, authority, evidence acceptance, access or activity is created by this proposal.

## 9. Current status and non-execution boundary

This is a documentary schema proposal only. No actual applicability decision has been populated. No tuple or scope digest has been generated for a real project dependency. No real evidence has been acquired, accepted, rejected or revoked. No person has been appointed, no delegation verified, no access granted and no blocker or RV row closed.

All existing controlling statuses remain unchanged: B-01–B-14 outstanding; all 18 canonical U-* items OPEN; A-U-01–A-U-07 OPEN; A-U-08/A-U-09 NOT AUTHORIZED; P0 NOT SATISFIED; P9/B-14 disposable-test authorization NOT GRANTED; 30L A-01 NOT PREPARED; 30L A-04 BLOCKED — F02 OPEN; 30N FAIL / NO-GO; T-01–T-10 blank. RV-01–RV-22 remain as recorded by Stage 32N.

No tests, scripts, builds, queries, credentials, production access, implementation, CI/database changes, migrations, merge, deployment or execution were performed or authorized. Preserve `NODE_ENV=test` and the disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`; never weaken or bypass them.

## 10. Next recommendation

**Stage 2AZ.3.33K — Independent Corrective Schema Acceptance Audit.**

Re-fetch this proposal, Stage 33I, Stage 33A and Stage 32N; independently verify all five findings, the test vector, the two state machines, lifecycle binding, scope profiles, exact inventories and non-execution boundary. Do not populate applicability decisions until that audit passes and all required governance authorities separately approve the schema and relevant records.
