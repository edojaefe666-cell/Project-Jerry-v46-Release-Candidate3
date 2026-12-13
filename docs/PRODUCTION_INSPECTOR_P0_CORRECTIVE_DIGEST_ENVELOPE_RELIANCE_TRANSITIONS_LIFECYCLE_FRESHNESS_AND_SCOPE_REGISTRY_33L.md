# Stage 2AZ.3.33L — Corrective Digest-Envelope, Reliance-Transition, Lifecycle-Freshness and Scope-Registry Specification

**Status: PROPOSED CORRECTIVE SCHEMA ONLY — NOT ADOPTED, NOT AN AUTHORITY INSTRUMENT, NOT A DECISION RECORD, AND NOT OPERATIONAL.** This document addresses Stage 33K findings 33K-F01–F06. Stage 32N remains controlling. No actual project dependency tuple, evidence state, applicability decision, scope digest, appointment, access grant or activity authorization is created by this proposal.

## 1. Re-fetched baseline and precedence

This revision was prepared against the following re-fetched artifacts on branch `work/wp-01-owner-isolation-stage-2ae`:

| Artifact | Blob SHA |
|---|---|
| Stage 33J corrective schema | `df4acfe2ee289caa0e6aee7bd3662551fd0eca5a` |
| Stage 33K independent acceptance audit | `ff6567cd72250180f253a343f771469ad066c87b` |
| Stage 33A evidence lifecycle | `7de687ed3451efe243673a23206b2586ef6be7b2` |
| Stage 32N controlling matrix | `6fad5932663e1608a9304f1f6868f191e3e93225` |
| Stage 33E proposed typed graph | `63942c1529d5b9abf9512fbcf5414409fbc5339e` |

Precedence is unchanged: Stage 32N controls RV-01–RV-22 wording, conditions, authority, dependencies and closure criteria. Stage 33A controls the proposed evidence lifecycle vocabulary. Stage 33E and 33J are supporting proposals only. This document cannot add, remove, weaken, reinterpret or close a Stage 32N requirement.

## 2. Stage 33K finding disposition

| Finding | Corrective treatment in this proposal |
|---|---|
| 33K-F01 critical | Full tuple envelope vector, exact canonical bytes and SHA-256 supplied; old array-only vector retained only as a lower-level tuple-members test |
| 33K-F02 high | NFC field-class rules, key collision handling, identifier rejection rules, RFC 8785 boundary and normalization vectors specified |
| 33K-F03 high | Complete reliance transition matrix, transition guards, trigger precedence, event record, authority and acknowledgement rules specified |
| 33K-F04 high | Event sequence, freshness policy, compare-and-swap consistency boundary, pre-issuance and per-use recheck, fail-closed race handling specified |
| 33K-F05 high | Typed profile registry schema and 22-row RV coverage index specified; actual dependency-edge mapping remains explicitly unresolved until sourced from controlling records |
| 33K-F06 high | Complete dummy scope envelope vector and negative validation cases supplied |

These are proposed corrections. They do not constitute independent acceptance; Stage 33M must audit them.

## 3. Digest and canonicalization contract

### 3.1 Fixed digest envelope and algorithm

The proposal retains algorithm identifier `sha-256` and canonicalization identifier `JCS-NFC-1`. A digest record is computed over the **entire canonical envelope**, never a detached tuple array or selected subset.

The tuple envelope has exactly these fields:
- `canonicalization_id`;
- `edge_register_revision`, an object with exactly `path`, `blob_sha`, and `commit_sha`;
- `payload_kind`, exactly `DEPENDENCY_TUPLE`;
- `schema_version`;
- `tuple_members`, an ordered five-element array.

The five tuple members remain in this exact order: `from_id`, `to_id`, `edge_type`, `applicability_condition`, `source_clause`. Each is a required, non-empty string. `ALWAYS` is the explicit unconditional token. A supplemental proposal cannot be represented as a controlling source clause.

The envelope is closed: unknown or additional properties are rejected for this schema version. The edge revision object binds the immutable source path, blob SHA and commit SHA; a mutable branch name alone is not an acceptable revision. A change to any tuple member, edge revision, schema version or controlling clause requires a new tuple digest and new versioned record.

### 3.2 JCS-NFC-1 precise interoperability profile

JCS-NFC-1 is a named composite profile: NFC preprocessing followed by RFC 8785 JSON Canonicalization Scheme serialization. It must not be described as plain RFC 8785.

1. Validate the object against its closed, versioned schema before canonicalization.
2. Property names must be ASCII schema-defined names. Reject unknown keys, duplicate raw keys and duplicate keys after normalization. Since property names are ASCII in these schemas, non-ASCII property names are invalid.
3. For values, normalize free-text fields to Unicode NFC before serialization. For identity-bearing fields (node IDs, RV IDs, evidence IDs, tuple IDs, edge types, clause identifiers, schema/profile IDs, paths, commit/blob identifiers, enum tokens and revision identifiers), require the input already to be NFC; reject rather than rewrite an identity-bearing value.
4. Reject invalid Unicode, unpaired surrogates, duplicate object keys, non-finite numbers, unsupported types, unknown fields, schema-invalid values and normalization collisions.
5. Serialize using RFC 8785 ordering and primitive serialization, then encode as UTF-8. Arrays retain schema-defined order.
6. Required strings cannot be omitted, null or empty. Optional omission, explicit null and empty arrays are distinct and are permitted only as explicitly defined by that exact schema.
7. No BOM, trailing newline, leading/trailing whitespace or transport wrapper is included.
8. Hash the exact canonical UTF-8 envelope bytes with SHA-256. The digest field itself is outside the object being hashed; no self-hashing.
9. Implementations must identify the exact RFC 8785-conforming library/version and pass the vectors in this document plus a full conformance suite before any later operational proposal can rely on them.

**Normalization safety:** free-text normalization must never silently rewrite an identity-bearing token. If two input keys normalize to the same key, reject the object. The schemas here use ASCII property names, so such a collision is always invalid.

### 3.3 Complete dummy tuple-envelope vector

This vector is wholly synthetic. The path and all-zero/all-one hashes are illustrative dummy strings, not actual repository references.

Exact logical envelope:

```json
{
  "canonicalization_id": "JCS-NFC-1",
  "edge_register_revision": {
    "path": "docs/EXAMPLE-EDGE-REGISTER.md",
    "blob_sha": "0000000000000000000000000000000000000000",
    "commit_sha": "1111111111111111111111111111111111111111"
  },
  "payload_kind": "DEPENDENCY_TUPLE",
  "schema_version": "DEPENDENCY-TUPLE-ENVELOPE-1",
  "tuple_members": [
    "SRC-DEMO",
    "RV-DEMO",
    "REQUIRES",
    "ALWAYS",
    "EXAMPLE-CLAUSE"
  ]
}
```

Exact canonical UTF-8 bytes, shown as one line with no final newline:

```text
{"canonicalization_id":"JCS-NFC-1","edge_register_revision":{"blob_sha":"0000000000000000000000000000000000000000","commit_sha":"1111111111111111111111111111111111111111","path":"docs/EXAMPLE-EDGE-REGISTER.md"},"payload_kind":"DEPENDENCY_TUPLE","schema_version":"DEPENDENCY-TUPLE-ENVELOPE-1","tuple_members":["SRC-DEMO","RV-DEMO","REQUIRES","ALWAYS","EXAMPLE-CLAUSE"]}
```

- Canonical byte length: `368`.
- Expected SHA-256: `74d141d221cf8269674308bd4c97003337d07edcc6ccd8bc0b7850fb1ba5b34f`.

The earlier Stage 33J five-member array vector remains a valid lower-level test of the array serialization only; it is not an end-to-end envelope test and cannot validate the tuple digest contract.

### 3.4 Canonicalization-specific vectors

- Free-text NFC equivalence: the descriptive string `café` supplied once as U+00E9 and once as U+0065 U+0301 must canonicalize to the same NFC value and therefore the same canonical bytes when all other fields are identical.
- Identity rejection: an identity-bearing token supplied in decomposed form must be rejected, not normalized into a different identity.
- Key collision: an object containing two distinct raw keys that become equal after NFC normalization must be rejected before serialization.
- Invalid Unicode, unpaired surrogate, duplicate raw key, non-finite number, unknown property and wrong member count must each fail validation; none may produce a digest.

## 4. Reliance state machine: transition and authority controls

### 4.1 State meanings and effective-use rule

The reliance axis remains distinct from applicability. Only `RELIABLE` permits current reliance, and only when the underlying applicability decision is `APPLICABLE` or a properly evidenced conditional `NOT_APPLICABLE` exclusion, all required records are current, and downstream acknowledgements are complete. Every pending, suspended, terminated or unevaluated state prohibits reliance.

### 4.2 Exhaustive proposed transition table

| Current state | Permitted next state | Required guard/event | Fail-closed result |
|---|---|---|---|
| NOT_EVALUATED | RELIABLE | Valid current applicability decision, full evidence/scope checks, competent approval and required downstream acknowledgements | Otherwise remain NOT_EVALUATED |
| NOT_EVALUATED | SUSPENSION_PENDING | Credible trigger received before initial reliance | Reliance prohibited |
| RELIABLE | SUSPENSION_PENDING | Any §4.3 trigger; event durably appended before further use | Immediate prohibition |
| SUSPENSION_PENDING | SUSPENDED | Immutable impact set and all required downstream suspension acknowledgements verified | Missing/failed acknowledgement remains SUSPENSION_PENDING |
| SUSPENSION_PENDING | TERMINATED | Underlying applicability decision becomes terminal (REVOKED, EXPIRED, REJECTED or SUPERSEDED) | No reinstatement of same decision |
| SUSPENDED | REINSTATEMENT_PENDING | Remediation submitted; new successor decision and fresh validation initiated | Reliance remains prohibited |
| SUSPENDED | TERMINATED | Underlying decision becomes terminal or competent authority withdraws it | No reinstatement |
| REINSTATEMENT_PENDING | RELIABLE | New successor decision accepted by competent authority, independent verification passed, all evidence/scope/time checks current, all downstream reinstatement acknowledgements verified | Any missing condition keeps REINSTATEMENT_PENDING |
| REINSTATEMENT_PENDING | SUSPENDED | New trigger or failed revalidation before reinstatement | Reliance prohibited |
| REINSTATEMENT_PENDING | TERMINATED | Underlying decision becomes terminal or successor application rejected/withdrawn by competent authority | Reliance prohibited |
| TERMINATED | — | Terminal | No outgoing transition; any future consideration starts as a new decision with a new identity and full initial evaluation |

All unlisted transitions are prohibited. In particular, no direct SUSPENDED-to-RELIABLE transition is allowed. A new successor decision does not erase, overwrite or revive the old decision.

### 4.3 Trigger precedence and immediate block

Triggers include expiry, revocation, suspension/expiry of authority or delegation, evidence lifecycle ineligibility, artifact digest or scope mismatch, source/target/tuple/schema/profile revision, trust root/signer/policy/trusted-time invalidation, graph-impact uncertainty, missing acknowledgement, and confirmed integrity or authority incident.

Precedence is monotonic and fail-closed:
1. Any terminal underlying applicability state forces reliance to TERMINATED.
2. Otherwise, any active suspension trigger forces SUSPENSION_PENDING immediately.
3. A pending trigger cannot be cleared by a later-arriving lower-sequence “healthy” snapshot.
4. Multiple triggers are accumulated; clearing one trigger does not clear another.
5. Unknown, conflicting, missing or out-of-order trigger information blocks reliance.
6. Only a newly approved successor decision can enter RELIABLE after all trigger causes are resolved and all required acknowledgements are complete.

### 4.4 Immutable transition-event schema

Every transition event must bind:
- event ID and strictly increasing per-decision event sequence;
- prior and requested next reliance state;
- decision ID and successor/predecessor linkage where applicable;
- exact applicability-decision revision;
- tuple, scope, schema and profile digests;
- trigger type, trigger source record ID, source revision and event time;
- trusted-time evidence and policy revision;
- actor identity, role, authority instrument and delegation revision;
- independent verifier identity/role/decision where required;
- affected graph revision and impact-set digest;
- downstream recipient set, delivery evidence and acknowledgement status;
- event canonicalization/digest metadata and immutable event locator.

No event may be edited in place. Corrections are appended as new linked events.

### 4.5 Actor and approval separation

The event producer, decision authority, evidence producer, custodian and independent verifier must be separately identified. Their required separation and eligibility must come from controlling Stage 32N authority and approved role instruments; this schema does not appoint anyone. The person or process reporting a trigger may immediately cause the fail-closed pending state under the pre-approved policy, but may not independently approve reinstatement. Reinstatement requires the competent authority and independent verification required by the controlling governance instruments.

## 5. Evidence lifecycle freshness, consistency and race handling

### 5.1 Authoritative event sequence

Every Stage 33A lifecycle record and lifecycle event must be bound to:
- immutable lifecycle record ID and revision;
- monotonically increasing event sequence within its authoritative lifecycle stream;
- event ID, event type, prior state, new state and trusted event time;
- artifact ID, exact version and digest;
- authority/actor identity and authority instrument reference;
- predecessor event digest and current event digest;
- source register revision and immutable locator.

A snapshot must identify the exact highest contiguous event sequence included. Gaps, duplicate sequence numbers, forked histories, missing predecessor links, unverifiable signatures or an unavailable authoritative stream make current state UNPROVEN and block reliance.

### 5.2 Freshness policy

Freshness must be governed by an approved, versioned trusted-time policy that defines:
- maximum snapshot age for each evidence/lifecycle use class;
- clock trust source, allowed skew and time validity;
- event-stream completeness and consistency requirements;
- revalidation frequency and required recheck points;
- behavior when time source or policy is unavailable.

No numeric freshness interval is invented here. Until a competent authority approves the policy and exact values, a snapshot cannot establish current operational validity; status remains UNRESOLVED or reliance is suspended.

### 5.3 Atomic consistency boundary

Decision issuance must use a consistent read boundary:
1. Read the authoritative lifecycle stream and record the highest contiguous sequence for every referenced evidence item.
2. Verify the artifact version/digest, scope, provenance, Stage 33A lifecycle state, acceptance decision, expiry and revocation/supersession history at that boundary.
3. Bind all stream sequence values and snapshot digests into the proposed decision.
4. Immediately before commit, compare-and-swap/revalidate that no relevant lifecycle event or authority/policy revision has advanced.
5. If any relevant sequence/revision changed, abort issuance; recompute against the new boundary and require fresh review as appropriate.
6. Commit the decision record only if the bound boundary remains current under the approved consistency protocol.

The schema does not prescribe or authorize a database implementation. This is a required semantic property for any future authorized implementation.

### 5.4 Every-use revalidation and concurrent events

Before each reliance use, re-check:
- decision and successor status;
- evidence lifecycle state and latest contiguous event sequence;
- artifact version/digest and validity;
- scope/profile/schema and tuple/source revisions;
- authority/delegation and trusted-time policy;
- active trigger ledger and required downstream acknowledgements.

If a lifecycle event is committed concurrently with the check, the consumer must establish an ordering against the authoritative event sequence. If it cannot prove whether the revocation/supersession event precedes or follows the use, the use is blocked and a suspension event is raised. A previously captured snapshot is not proof of current state after its approved freshness bound or after any newer relevant event.

### 5.5 State-specific evidence effect

Stage 33A's ten states retain their original meaning. ACCEPTED is usable only for the exact accepted criterion/scope/version while current and unrevoked. REVOKED immediately makes the affected evidence ineligible and triggers suspension propagation. SUPERSEDED is historical only unless a controlling rule expressly permits a bounded historical fact. INDETERMINATE, REVIEW-PENDING, SUBMITTED, SPECIFIED, PROVENANCE-VERIFIED and SCOPE-VERIFIED do not become accepted proof through this schema. No lifecycle state itself decides dependency applicability.

## 6. Typed scope-profile registry

### 6.1 Closed registry-record schema

Every proposed profile record must contain:
- `profile_id`, immutable `profile_version`, `profile_schema_version`;
- `profile_family` and exact supported dependency/edge classes;
- immutable profile source revision and profile digest;
- dimension definitions: name, type, requiredness, allowed enum/value grammar, validation rule and ordering;
- conditional activation predicate, exact controlling Stage 32N row/clause locator and predicate evidence requirement;
- typed N/A code registry, required reason, competent authority reference and evidence requirements;
- effective version interval, supersession/revocation links and independent review status.

Unknown fields, wildcard profiles, implicit inheritance and unversioned profiles are invalid. A profile cannot override Stage 32N or declare a condition that is not present in the controlling row.

### 6.2 Proposed base profile and extensions

The only generic profile family proposed here is `RV-ROW-BASE`, version `1.0.0`. It carries all universal dimensions defined in Stage 33J §6.2 plus exact Stage 32N row identity, source revision, criterion/condition reference, validity, evidence lifecycle bindings, exclusions and authority provenance.

A row-specific extension may add dimensions only where its exact Stage 32N clause requires them. Extension IDs and versions must be registered separately. The base profile does not determine whether a row is conditional, does not authorize N/A and does not replace any row-specific requirement.

Typed N/A values must be structured objects containing:
- status `NOT_APPLICABLE`;
- registered reason code;
- exact controlling clause/condition reference;
- competent authority reference;
- positive exclusion evidence reference, or an explicit unresolved marker that prohibits a final N/A decision.

A missing dimension, unknown reason code, unsupported condition or absence of positive exclusion evidence leaves the decision UNRESOLVED.

### 6.3 RV-row coverage index

This index proves only that every canonical RV row has a required profile-review slot. It does **not** assert an exact dependency tuple or edge mapping. The same base profile family is proposed for each row; row-specific conditional requirements remain governed by Stage 32N.

| Canonical row | Required profile slot | Conditional treatment |
|---|---|---|
| RV-01 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-02 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-03 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-04 | RV-ROW-BASE/1.0.0 + row extension | Only exact Stage 32N conditional language |
| RV-05 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-06 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-07 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-08 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-09 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-10 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-11 | RV-ROW-BASE/1.0.0 + row extension | Only exact Stage 32N conditional language |
| RV-12 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-13 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-14 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-15 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-16 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-17 | RV-ROW-BASE/1.0.0 + row extension | Only exact Stage 32N conditional language |
| RV-18 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-19 | RV-ROW-BASE/1.0.0 + row extension | Full RV-02–RV-16 dependency; no blanket conditional exclusion |
| RV-20 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-21 | RV-ROW-BASE/1.0.0 + row extension if controlling clause requires | Exact Stage 32N wording only |
| RV-22 | RV-ROW-BASE/1.0.0 + row extension | Only exact Stage 32N conditional language; all P0–P10 and B-01–B-14 references retained |

### 6.4 Controlling-edge coverage and unresolved mapping

Each actual controlling dependency tuple must additionally have a unique registry mapping record:
`tuple_digest → Stage 32N row/clause → profile ID/version/digest → required dimensions → conditional predicate`.

No mapping is supplied or inferred by this proposal because a profile must not create a controlling edge or rewrite Stage 32N. Until an exact source tuple and row/clause mapping are independently reconciled, its mapping status is `UNMAPPED_UNRESOLVED`; no applicability decision may rely on it. Supplemental P0–P8 proposal edges cannot be used to fill missing controlling mappings.

### 6.5 Scope-envelope schema

The scope envelope has exactly:
- `canonicalization_id`;
- `scope_schema_version`;
- `scope_profile_id`;
- `scope_profile_version`;
- `profile_digest`;
- `dependency_tuple_digest`;
- `target_rv_id`;
- `scope`, the complete typed scope object.

The scope object contains source node and immutable source revision; candidate status/reason; environment status and any typed N/A reason; criteria status/reason; validity interval and time policy; evidence bindings; exclusions array; and activity-scope status/reason. Production schema versions must add any further profile-required fields and reject unknown/missing fields. Dummy fields below do not create real evidence or authority.

### 6.6 Complete dummy scope-envelope vector

All values and digest placeholders are synthetic. This is a serialization vector only.

```json
{
  "canonicalization_id": "JCS-NFC-1",
  "scope_schema_version": "SCOPE-ENVELOPE-1",
  "scope_profile_id": "PROFILE-DEMO-BASE",
  "scope_profile_version": "1.0.0",
  "profile_digest": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "dependency_tuple_digest": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "target_rv_id": "RV-DEMO",
  "scope": {
    "source_node_id": "SRC-DEMO",
    "source_register_revision": {
      "path": "docs/EXAMPLE-SOURCE-REGISTER.md",
      "blob_sha": "2222222222222222222222222222222222222222",
      "commit_sha": "3333333333333333333333333333333333333333"
    },
    "candidate": {
      "status": "NOT_SELECTED_PRE_DECISION",
      "reason": "DUMMY_VECTOR_ONLY"
    },
    "environment": {
      "status": "NOT_APPLICABLE",
      "code": "PRE_ENV_GOVERNANCE",
      "reason": "DUMMY_VECTOR_ONLY",
      "authority_ref": "DUMMY-AUTH",
      "evidence_ref": "DUMMY-EVIDENCE"
    },
    "criteria": {
      "status": "UNRESOLVED_PRE_CRITERIA",
      "reason": "DUMMY_VECTOR_ONLY"
    },
    "validity": {
      "not_before": "2030-01-01T00:00:00Z",
      "not_after": "2030-01-02T00:00:00Z",
      "time_policy_ref": "DUMMY-TIME-POLICY"
    },
    "evidence_bindings": [],
    "exclusions": [],
    "activity_scope": {
      "status": "NOT_APPLICABLE",
      "code": "NO_ACTIVITY_AUTHORIZED",
      "reason": "DUMMY_VECTOR_ONLY",
      "authority_ref": "DUMMY-AUTH",
      "evidence_ref": "DUMMY-EVIDENCE"
    }
  }
}
```

Exact canonical UTF-8 bytes, one line, no final newline:

```text
{"canonicalization_id":"JCS-NFC-1","dependency_tuple_digest":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","profile_digest":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","scope":{"activity_scope":{"authority_ref":"DUMMY-AUTH","code":"NO_ACTIVITY_AUTHORIZED","evidence_ref":"DUMMY-EVIDENCE","reason":"DUMMY_VECTOR_ONLY","status":"NOT_APPLICABLE"},"candidate":{"reason":"DUMMY_VECTOR_ONLY","status":"NOT_SELECTED_PRE_DECISION"},"criteria":{"reason":"DUMMY_VECTOR_ONLY","status":"UNRESOLVED_PRE_CRITERIA"},"environment":{"authority_ref":"DUMMY-AUTH","code":"PRE_ENV_GOVERNANCE","evidence_ref":"DUMMY-EVIDENCE","reason":"DUMMY_VECTOR_ONLY","status":"NOT_APPLICABLE"},"evidence_bindings":[],"exclusions":[],"source_node_id":"SRC-DEMO","source_register_revision":{"blob_sha":"2222222222222222222222222222222222222222","commit_sha":"3333333333333333333333333333333333333333","path":"docs/EXAMPLE-SOURCE-REGISTER.md"},"validity":{"not_after":"2030-01-02T00:00:00Z","not_before":"2030-01-01T00:00:00Z","time_policy_ref":"DUMMY-TIME-POLICY"}},"scope_profile_id":"PROFILE-DEMO-BASE","scope_profile_version":"1.0.0","scope_schema_version":"SCOPE-ENVELOPE-1","target_rv_id":"RV-DEMO"}
```

- Canonical byte length: `1213`.
- Expected SHA-256: `b9314d0aeeb207ea5ebb49d111320d2f5273e11ea5432d8a67a75712597f6876`.

### 6.7 Negative scope validation cases

Each case must be rejected or remain UNRESOLVED; none can produce a reliable scope decision:
1. Missing mandatory source, target, tuple, profile, validity, exclusions or lifecycle binding.
2. Unknown profile ID/version, stale profile digest or profile superseded/revoked.
3. Wildcard, implicit inheritance, empty string or untyped null in a mandatory field.
4. N/A with no exact controlling clause, registered reason code, competent authority and positive exclusion evidence.
5. N/A on a controlling unconditional dependency.
6. Any attempt to blanket-exclude RV-19 or broaden conditional treatment beyond Stage 32N.
7. Missing or stale evidence lifecycle sequence/snapshot, revoked artifact, mismatched artifact digest or scope.
8. Expired or inverted validity interval, missing trusted-time policy or unverifiable clock.
9. Supplemental-only edge mapped as a controlling Stage 32N dependency.
10. Two controlling tuples mapped to conflicting profiles, or one tuple mapped to multiple active profiles without an explicit versioned resolution rule.

## 7. Stage 32N and canonical inventory preservation

The following boundaries are mandatory:
- Exactly 22 canonical RV rows; no row is added, removed or renumbered.
- 14 blockers B-01–B-14.
- 18 canonical U evidence IDs; U-ALL-02 remains one canonical ID. U-ALL-02A/B remain decomposition/lifecycle nodes, not additional canonical evidence IDs.
- 9 A-U nodes.
- 11 P gates P0–P10.
- 4 proposed ACT nodes.
- P0–P8 proposed links to RV-17/RV-19 remain supplemental only.
- RV-19 retains the full Stage 32N RV-02–RV-16 dependency, complete evidence and authorized access, with RV-01/RV-05 authority validation. No blanket exclusion.
- RV-04, RV-11, RV-17 and RV-22 retain only the exact conditional language in Stage 32N.
- RV-22 retains all Stage 32N references to P0–P10 and B-01–B-14.

## 8. Validation plan for Stage 33M

Independent audit must:
1. Re-fetch this document and exact source baselines.
2. Recompute both complete dummy vectors from the exact canonical bytes and verify byte lengths and SHA-256 values using an independent implementation.
3. Confirm JCS-NFC-1 behavior against RFC 8785 and all normalization/collision/invalid-Unicode cases.
4. Test every allowed and prohibited reliance transition, including concurrent terminal and suspension triggers.
5. Verify event ordering, immutable event fields, authority separation and no same-decision reinstatement.
6. Audit Stage 33A lifecycle sequence/freshness/atomicity requirements, including unavailable or forked streams.
7. Verify all 22 RV coverage slots and ensure no profile mapping creates, weakens or excludes a Stage 32N requirement.
8. Confirm RV-19 full dependency and exact conditional boundaries.
9. Confirm the scope negative cases all fail closed.
10. Confirm no governance status, appointment, access, test or execution authority changed.

A vector passing is not equivalent to cryptographic policy approval, evidence acceptance, applicability approval, or production readiness. A Stage 33M PASS would only support a recommendation for separate governance consideration.

## 9. Governance and non-execution boundary

All statuses remain unchanged: B-01–B-14 outstanding; all 18 canonical U-* items OPEN; A-U-01–A-U-07 OPEN; A-U-08/A-U-09 NOT AUTHORIZED; P0 NOT SATISFIED; P9/B-14 disposable-test authorization NOT GRANTED; 30L A-01 NOT PREPARED; 30L A-04 BLOCKED — F02 OPEN; 30N FAIL / NO-GO; T-01–T-10 blank.

No actual applicability decision, project tuple digest, project scope digest, evidence acquisition/acceptance/rejection/revocation, appointment, delegation, access grant, blocker closure, RV closure, gate closure, test or execution is created or performed. No tests, scripts, builds, queries, credentials, production access, implementation, CI/database changes, migrations, merge or deployment are authorized or performed.

Preserve `NODE_ENV=test` and the disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`; never weaken or bypass.

## 10. Next recommendation

**Stage 2AZ.3.33M — Independent Corrective Specification Acceptance Audit.** Independently recompute the complete tuple and scope vectors, audit canonicalization and normalization, challenge every reliance transition and lifecycle race rule, verify the 22-row profile coverage index against Stage 32N, and report PASS/PARTIAL/FAIL without changing any controlling status. Stage 32N remains controlling pending separate governance action.
