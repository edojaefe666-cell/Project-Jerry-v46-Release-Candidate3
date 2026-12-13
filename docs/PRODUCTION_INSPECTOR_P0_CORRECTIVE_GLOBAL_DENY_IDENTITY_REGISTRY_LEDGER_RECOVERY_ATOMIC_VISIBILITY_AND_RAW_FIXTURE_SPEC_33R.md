# Stage 2AZ.3.33R — Corrective Global Deny, Exhaustive Identity Registry, Ledger Recovery, Atomic Visibility and Raw Fixture Specification

**Disposition: CORRECTIVE DOCUMENTARY PROPOSAL ONLY — NOT ADOPTED, NOT AN AUTHORITY INSTRUMENT, NOT A DECISION RECORD, NOT IMPLEMENTED AND NOT OPERATIONAL.** This stage responds to Stage 33Q-F01–F05. Stage 32N remains the sole controlling dependency, accountability and closure matrix. Stage 33J remains the source of universal scope dimensions; Stage 33A remains a proposed evidence-lifecycle model. This document creates no tuple mapping, profile registration, evidence state, approval, appointment, access, test authorization or production permission.

## 1. Re-fetched baseline, scope and precedence

Prepared against immutable repository snapshot `8bf16ab0aba0753508a4524ea17b64efba3d7ff1` on `work/wp-01-owner-isolation-stage-2ae`. Re-fetched source identities:

| Source | Blob SHA | Role |
|---|---|---|
| Stage 33Q independent audit | `89ea5dc52674aa9cbfc61e7c75e035ab3944c874` | Controlling audit findings for this correction |
| Stage 33P corrective proposal | `4f41cd48616724c2776dc135e4ad5a862676f2e5` | Corrective lineage |
| Stage 33O independent audit | `04f09889c5d70fab63ebd6f8127b9f89f89a3a99` | Prior finding lineage |
| Stage 33N corrective proposal | `6669956a7c27254e378b14800b311048d0a8c0a7` | Prior proposal lineage |
| Stage 33J universal scope schema | `df4acfe2ee289caa0e6aee7bd3662551fd0eca5a` | Ten universal scope dimensions |
| Stage 33A lifecycle register | `7de687ed3451efe243673a23206b2586ef6be7b2` | Evidence lifecycle vocabulary |
| Stage 32N controlling matrix | `6fad5932663e1608a9304f1f6868f191e3e93225` | Sole controlling RV-01–RV-22 matrix |
| Traceability before Stage 33R | `3e872895d64fdb3d081a0cbee35962290124038c` | Stage history and global status |

Stage 32N controls all 22 RV rows, exact wording, dependencies, conditions, authority and closure criteria. This proposal cannot amend or satisfy it. Stage 33J universal dimensions remain mandatory; Stage 33A lifecycle terms remain proposed until the controlling process adopts them. Any conflict resolves in favor of Stage 32N and the applicable approved authority, not this proposal.

Method boundary: source re-fetch and documentary specification only. No project parser, fixture runner, test suite, script, build, database, query, service, runtime or production system was executed.

## 2. Stage 33Q finding disposition and corrective mapping

| Stage 33Q finding | Corrective provisions | Status |
|---|---|---|
| 33Q-F01 — RAW-11 bytes do not encode duplicate key; parser fixture classes missing | §§3–4 | Corrected as documentary candidate; not parser-tested |
| 33Q-F02 — identity field registry incomplete and schema not frozen | §5 | Exhaustive registry contract specified; actual schema inventory not executed |
| 33Q-F03 — no global durable deny authority independent of ledger | §6 | Global authority/fencing contract specified; no authority exists or is deployed |
| 33Q-F04 — ledger uniqueness, receipt trust and recovery gaps | §7 | Contract specified; no ledger implementation verified |
| 33Q-F05 — partial multi-stream commits and revocation race | §8 | Atomic visibility/serialization contract specified; no implementation verified |

No finding is closed by this proposal. A fresh independent audit is required before adoption, decision-record population or operational reliance.

## 3. Corrected exact parser fixtures and closed result contract

### 3.1 RAW-11 correction

Stage 33Q proved the prior vector wrong: `\\u00696d` decodes as the key `i6d`, not `id`. The corrected candidate JSON text is:

```json
{"id":"a","\\u0069d":"b"}
```

Exact complete UTF-8 input hex (no BOM, no whitespace, no trailing newline):

`7b226964223a2261222c225c753030363964223a2262227d`

The second member name decodes to `id`; duplicate detection must reject the input before ordinary object construction or digest generation. Expected typed result: `REJECT_DUPLICATE_KEY`. This is a byte-level documentary candidate, not a parser execution result.

### 3.2 Required fixture manifest envelope

The future fixture package must be a separately versioned, machine-readable artifact. Each fixture record must contain exactly these required top-level members, with no unrecognized members:

- `manifest_schema_id`: fixed registered schema identifier.
- `manifest_schema_version`: immutable version token.
- `fixture_id`: unique immutable fixture identifier.
- `fixture_class`: one closed enum from §3.3.
- `input_encoding`: `UTF8_BYTES_HEX` or `RAW_BYTES_HEX`.
- `input_hex`: lowercase even-length hexadecimal string; exact bytes, no implicit newline.
- `schema_id` and `schema_version`: exact target schema binding.
- `expected_result`: one closed enum from §3.3.
- `expected_error_code`: exact closed error code or explicit `NONE`.
- `digest_permitted`: boolean; false for every rejection.
- `reliance_permitted`: boolean; false for every rejection.
- `pre_state_ref`: immutable fixture-state reference.
- `event_sequence`: ordered array of deterministic events (empty only for parser-only fixtures).
- `fault_injection`: exact named fault point or `NONE`.
- `expected_post_state_ref`: immutable expected-state reference.
- `assertions`: non-empty ordered array of closed assertion identifiers.

The schema must reject missing required members, unknown members, duplicate JSON object keys, invalid hex, uppercase hex where lowercase is required, odd-length hex, invalid UTF-8 where UTF-8 is required, unknown enums, unbound schema versions and contradictory outcome flags. The schema itself must be versioned and its exact digest recorded. This paragraph defines a proposed contract, not a supplied or registered manifest schema.

### 3.3 Closed fixture classes and outcomes

Fixture classes: `VALID_CONTROL`, `MALFORMED_JSON`, `TRAILING_DATA`, `INVALID_ESCAPE`, `INVALID_UTF8`, `BOM_PREFIX`, `DUPLICATE_KEY_LITERAL`, `DUPLICATE_KEY_ESCAPED_EQUIVALENT`, `DUPLICATE_KEY_NESTED`, `VALID_SURROGATE_PAIR`, `LONE_HIGH_SURROGATE`, `LONE_LOW_SURROGATE`, `NON_NFC_IDENTITY`, `NESTING_LIMIT`, `RESOURCE_LIMIT`, `UNKNOWN_FIELD`, `VALID_KNOWN_FIELD`.

Expected results: `ACCEPT_TYPED_OBJECT`, `REJECT_MALFORMED_JSON`, `REJECT_TRAILING_DATA`, `REJECT_INVALID_ESCAPE`, `REJECT_INVALID_UTF8`, `REJECT_BOM`, `REJECT_DUPLICATE_KEY`, `ACCEPT_VALID_SURROGATE_PAIR`, `REJECT_INVALID_SURROGATE`, `REJECT_NON_NFC_IDENTITY`, `REJECT_NESTING_LIMIT`, `REJECT_RESOURCE_LIMIT`, `REJECT_UNKNOWN_FIELD`.

Error codes must be a separate closed enum and must map one-to-one to the expected result where the schema requires a specific error. No implementation may collapse distinct input classes into a success result. A rejected input emits no canonical payload, no digest, no receipt and no reliance permit.

### 3.4 Minimum required exact byte vectors

The fixture author must publish exact bytes, not prose-only descriptions, for each of these classes. Candidate byte vectors below are examples for the explicitly shown cases; every remaining case must be frozen as exact hex in the future manifest before any conformance claim.

| Fixture | Exact input hex | Expected result |
|---|---|---|
| RAW-11 corrected escaped-equivalent duplicate | `7b226964223a2261222c225c753030363964223a2262227d` | `REJECT_DUPLICATE_KEY` |
| Malformed JSON (missing value) | `7b226964223a7d` | `REJECT_MALFORMED_JSON` |
| Valid object plus trailing byte | `7b226964223a2261227d78` | `REJECT_TRAILING_DATA` |
| Invalid escape | `7b226964223a225c71227d` | `REJECT_INVALID_ESCAPE` |
| Valid surrogate pair | `7b2278223a225c75443833445c7544453030227d` | `ACCEPT_VALID_SURROGATE_PAIR` |
| Lone low surrogate | `7b2278223a225c7544453030227d` | `REJECT_INVALID_SURROGATE` |
| Nested literal duplicate | `7b226e223a7b226964223a2261222c226964223a2262227d7d` | `REJECT_DUPLICATE_KEY` |
| Nested escaped-equivalent duplicate | `7b226e223a7b226964223a2261222c225c753030363964223a2262227d7d` | `REJECT_DUPLICATE_KEY` |

The complete package must additionally contain exact fixtures for invalid UTF-8, BOM, lone high surrogate, decomposed non-NFC identity, unknown key, maximum accepted nesting boundary, one-over-limit nesting, maximum accepted byte/resource boundary, one-over-limit resource case, valid known-field control, and every duplicate-key permutation required by the schema (same-level literal, escaped-equivalent, nested, and collisions after escape decoding). The maximum and one-over-limit values must be tied to a separately frozen policy/schema; no numeric limits are invented here.

### 3.5 Deterministic state-transition scenarios

Every stateful fixture must bind complete pre-state, ordered event sequence, fault point and complete post-state. Minimum scenarios:

1. Deny trigger while ledger unavailable.
2. Crash after trigger receipt but before local durable latch.
3. Crash after local latch but before ledger append.
4. Append committed but acknowledgement lost.
5. Same idempotency key/same payload retry.
6. Same idempotency key/different payload conflict.
7. Duplicate trigger under a different transport delivery ID.
8. Authority generation advances while a consumer holds a cached permit.
9. Consumer restarts with missing/corrupt local latch.
10. New/unregistered consumer attempts permit use.
11. Coordinator fails after durable COMMIT decision but before all participant acknowledgements.
12. Participant crashes after PREPARE, before COMMIT.
13. Revocation wins serialization before COMMIT.
14. COMMIT wins serialization before later revocation.
15. Participant receives stale fencing epoch after recovery.
16. Irreversible downstream target cannot enforce fencing.

Each scenario must assert all durable records, authoritative generation, participant visibility, consumer permit state, receipt state and whether a side effect is externally observable. Any uncertainty yields `INDETERMINATE` and no reliance.

## 4. Canonicalization and parser boundary

The typed-object parser must preserve raw member-name tokens until escape decoding and duplicate comparison are complete. Duplicate detection occurs at every object depth, after JSON escape decoding but before ordinary object construction. No “last key wins” behavior is acceptable.

The parser must reject malformed syntax, trailing non-whitespace data, invalid escape syntax, invalid UTF-8, BOM where forbidden, unpaired high/low surrogates, forbidden non-NFC identity values, unknown fields, excessive nesting and resource exhaustion. A valid surrogate pair is accepted only if the schema permits the resulting scalar. Resource boundaries are versioned policy inputs and must have exact boundary and one-over-boundary fixtures.

Identity values must be validated, not silently rewritten. Free text normalization and identity token validation are separate operations. A normalization collision or changed registered identity rejects the input. No digest may be emitted until parsing, duplicate detection, schema validation, identity classification and canonicalization all succeed.

## 5. Frozen schema and exhaustive recursive identity registry contract

### 5.1 Schema freeze prerequisite

Before claiming field-path exhaustiveness, freeze the exact schema identifier, semantic version, immutable schema digest, canonicalization profile and referenced sub-schema versions. The schema must be closed at every object level unless an extension point is explicitly declared with its own closed schema/version. An open-ended `additionalProperties` region cannot be treated as exhaustive.

The registry must be generated from the entire frozen schema, recursively traversing every object, array item, union branch, discriminator and extension schema. It must record every JSON Pointer path, including array wildcard positions, exact schema type, required/optional/nullability status, identity classification, identity type, grammar, namespace, uniqueness scope, lifecycle and source-of-truth registry.

### 5.2 Required identity classifications and type grammar

Each field must be classified exactly once as one of: `IDENTITY`, `FREE_TEXT`, `ENUM`, `DIGEST`, `TIMESTAMP`, `NUMERIC`, `BOOLEAN`, `STRUCTURAL`, or `EXPLICITLY_NON_IDENTITY`. Unclassified and multiply classified fields fail validation.

Identity types must be explicitly enumerated, including at minimum: `EVENT_ID`, `IDEMPOTENCY_KEY`, `STREAM_ID`, `DECISION_ID`, `CONSUMER_ID`, `TRIGGER_ID`, `SOURCE_NODE_ID`, `RV_ID`, `TUPLE_ID`, `PROFILE_ID`, `PROFILE_VERSION`, `POLICY_ID`, `AUTHORITY_ID`, `DELEGATION_ID`, `EVIDENCE_ID`, `LIFECYCLE_RECORD_ID`, `ARTIFACT_VERSION_ID`, `SCHEMA_ID`, `SCHEMA_VERSION`, `SCHEMA_DIGEST`, `SOURCE_REGISTER_REVISION`, `STAGE_32N_REVISION`, `CLAUSE_LOCATOR`, `DEPENDENCY_TUPLE_DIGEST`, `PROFILE_DIGEST`, `SCOPE_DIGEST`, `LIFECYCLE_SCHEMA_VERSION`, `COORDINATOR_DECISION_ID`, `TRANSACTION_ID`, `LEDGER_TRANSACTION_ID`, `SIGNER_ID`, `KEY_VERSION_ID`, `TRUST_ROOT_ID`, `PARTICIPANT_ID`, `PARTICIPANT_SET_MANIFEST_ID`, `READ_SET_MANIFEST_ID`, `FENCING_AUTHORITY_ID`, `FENCING_EPOCH`, `RECEIPT_ID`, and `REGISTRY_REVISION`.

For each type, the frozen registry must define a closed lexical grammar, encoding, maximum length, case rules, namespace, uniqueness scope, source registry, reserved values, immutability, retirement/tombstone behavior and whether reuse is prohibited. Digests require algorithm identifier and exact lowercase encoding; version/revision tokens must bind immutable source references; timestamps must use a specified offset-aware representation and trusted-time policy. This proposal deliberately does not invent actual identifier values, signer keys, trust roots or policy limits.

### 5.3 Minimum field-path coverage obligations

The recursive inventory must explicitly inspect and classify all paths in these semantic groups, including nested and repeated array positions:

- Event envelope: event ID, idempotency key, stream ID, decision ID, consumer ID, trigger ID, actor/service identity, schema ID/version and event sequence/revision.
- Scope/dependency: source node ID, target RV ID, tuple ID/digest, source-register revision, Stage 32N revision, controlling clause locator, dependency edge type/condition, candidate/system identity and version, environment/domain/protocol identifiers, profile ID/version/digest, scope digest and exclusions.
- Evidence/lifecycle: canonical U-* evidence ID, lifecycle record ID/schema/version/revision, artifact ID/version/digest, provenance/custody record IDs, lifecycle snapshot digest, source/origin identity, signer/key/trust-root references, supersession/revocation event IDs.
- Decision/authority: applicability decision ID, coordinator decision ID, authority/delegation IDs and revisions, policy ID/version, validity window, trusted-time policy, approval record ID and signature reference.
- Transaction/ledger: transaction ID, ledger transaction ID, participant ID, participant-set/read-set manifest ID and revision, request digest, idempotency namespace, receipt ID, stream sequence, predecessor digest, coordinator log revision and recovery record ID.
- Deny/fencing: fencing authority ID, scope key, generation/epoch, trigger ID, consumer registry revision, target/adapter ID, permit ID, acknowledgement ID and global coverage snapshot.
- Schema/profile: schema ID/version/digest, extension schema IDs/versions, canonicalization profile ID/version, fixture manifest schema ID/version, fixture ID and assertion ID.

The minimum list is a coverage obligation, not a substitute for generating the complete inventory from the frozen schema.

### 5.4 Bidirectional exhaustive proof

An independent schema auditor must produce two machine-checkable sets: (A) every field path recursively extracted from the frozen schema, and (B) every field path in the identity/type registry. Acceptance requires exact set equality after only the documented array-wildcard normalization. For every path, the schema type, nullability, required status and classification must match. Every identity path must have exactly one identity type and complete grammar. Every non-identity path must have an explicit reason and compatible type. Unknown extension paths fail closed until their own schema and registry are frozen.

No such exhaustive proof is claimed in this stage; it requires a later independent audit.

## 6. Durable global deny and fencing authority independent of event ledger

### 6.1 Required authority boundary

A single scope-level fencing authority must own a durable, monotonically increasing generation for each protected scope. It must be logically and durably independent of the event ledger append path: ledger unavailability cannot prevent the deny generation from advancing. The authority is a separate trust/consistency boundary, not a local process cache or best-effort notification bus.

The authority must provide a linearizable compare-and-swap transition with a unique trigger identity, scope identity, prior generation, next generation, durable commit index and authenticated result. Generation is strictly monotonic; rollback, reuse, wraparound, split brain, lost acknowledged writes or uncertain durability are integrity faults and cause DENY. The storage/consensus technology, trust roots, key policy and deployment topology are not selected or authorized here.

### 6.2 Deny transition ordering

For a blocking trigger:

1. Consumer synchronously invalidates local permits and stops new work for the scope.
2. Consumer submits the trigger to the independent fencing authority using a stable trigger ID and idempotency binding.
3. Authority durably advances the scope generation atomically and records the trigger before returning an acknowledgement.
4. Only after the authoritative advance is durable may the trigger be declared globally effective.
5. Consumer and commit targets reconcile the new generation; any target that has not acknowledged or cannot prove current generation remains isolated from irreversible commits.
6. Event-ledger append is attempted independently and may remain pending; ledger failure never rolls back the deny generation.
7. Global coverage is not reported complete until every registered consumer and irreversible commit target is accounted for and fenced or provably isolated.

If the fencing authority is unavailable, cannot establish linearizable durability, or returns an unknown acknowledgement, the scope is DENIED/INDETERMINATE; no new permit is issued and all commit targets must fail closed. No old permit may be accepted merely because a consumer has not received a notification.

### 6.3 Commit-boundary enforcement and permit issuance

Every irreversible commit target must compare the permit's generation against the current authoritative generation as part of the same atomic operation that commits the side effect, or be disabled for that operation class. A prior read followed by an unprotected write is insufficient. A cached generation, local latch or asynchronous event is insufficient.

Permit issuance and deny advancement must serialize through the same scope authority. A permit binds scope key, generation, decision/tuple/scope digests, consumer ID, policy version and validity bounds. A permit cannot outlive its generation. Any inability to perform the authoritative final compare-and-commit yields DENY. The exact set of irreversible targets must be inventoried and versioned; an incomplete inventory is a global coverage failure.

### 6.4 Consumer coverage, outages and recovery

The registry must include every process, worker, scheduled task, queue, callback, browser/tool/API adapter and downstream service that can rely on a protected decision or produce an irreversible effect. Every entry binds immutable workload identity, executable/config revision, environment, scope/operation classes, fencing client, local durable latch, downstream targets, owner role, registration revision and activation/retirement history.

On restart, every consumer starts DENIED and reconciles the authoritative generation and registry before accepting permits. Missing/corrupt latch, registry unavailability, stale generation, unknown target, outage, incomplete acknowledgement or uncertain trigger state means remain DENIED. Consumers cannot self-remove or self-mark fenced. A target is considered fenced only with authenticated acknowledgement bound to the exact generation, target identity and registry revision, or independently verified isolation that prevents commits.

The global deny status must distinguish `DENY_REQUESTED`, `GENERATION_ADVANCED`, `PROPAGATION_PENDING`, `ALL_TARGETS_FENCED`, `LEDGER_EVENT_PENDING`, `DENY_EFFECTIVE`, and `INDETERMINATE`. Only `DENY_EFFECTIVE` may be reported as globally effective, and only when the authority's generation is durable and every required consumer/target is fenced or isolated. Even before that point, the scope is not permitted to rely or commit.

## 7. Ledger uniqueness, authenticated receipts and crash recovery

### 7.1 Atomic append contract

One authoritative transaction must atomically enforce uniqueness in the declared ledger/tenant/stream namespace, bind idempotency key to exact request digest and immutable event ID, compare expected stream revision, allocate exactly the next sequence, append event plus predecessor/event digests, and commit the idempotency mapping together. The transaction returns a durable receipt bound to event ID, idempotency key, request digest, stream ID, sequence, predecessor digest, event digest, transaction ID, commit index, schema version and ledger identity.

No split write, last-write-wins, guessed sequence repair, payload replacement or non-transactional uniqueness check is acceptable. Isolation must prevent two concurrent writers from successfully claiming the same namespace/key or sequence. The exact isolation mechanism is an implementation decision requiring later review, not selected here.

### 7.2 Retry and retention rules

- Same key + same request digest: return/reconcile the original immutable result; never create a second logical event.
- Same key + different digest: `IDEMPOTENCY_PAYLOAD_CONFLICT`; quarantine and retain DENY.
- Different key for same logical trigger: reject or quarantine through stable trigger identity.
- Sequence/predecessor mismatch, duplicate sequence, gap, rollback or chain mismatch: `LEDGER_INTEGRITY_FAILURE`; quarantine and DENY.
- Timeout/disconnect/unknown acknowledgement: `APPEND_UNKNOWN`; treat as possibly committed and retain DENY.
- Idempotency records must be retained for at least the entire period in which a retry, replay, restore or duplicate trigger could occur; deletion/compaction requires an immutable tombstone or equivalent replay barrier. No retention duration is invented here; it requires approved policy.
- Namespace definition, uniqueness constraints and tombstone semantics must be frozen before implementation.

### 7.3 Receipt trust and key lifecycle

A receipt is trusted only if authenticated under a separately approved trust policy and bound to the ledger service identity, signer identity, key version, trust-root version, transaction and trusted-time evidence as required. Key rotation, revocation, compromise, retirement, historical verification and trust-root rollover must be defined. No algorithm, signer, key, trust root or freshness threshold is approved by this document.

An unauthenticated, unverifiable, stale, revoked-key or mismatched receipt is not evidence of commit. It produces `INDETERMINATE` and DENY. A receipt cannot independently clear a consumer deny latch.

### 7.4 Restore, rollback and crash recovery

Ledger restore must prove the restored sequence and chain are not older than the last externally anchored durable commit index/receipt state. A backup that can roll sequence or idempotency state backwards is not safe for authoritative recovery. Any rollback ambiguity quarantines the ledger and denies affected scopes.

After unknown acknowledgement, query the authoritative ledger using the original event ID and idempotency key, verify the complete authenticated receipt and predecessor chain, and bind the result to the original request digest. Outcomes:

- exact receipt and matching chain: `RECONCILED_COMMITTED`;
- authoritative proof no commit occurred and key remains unused: `RECONCILED_NOT_COMMITTED`, retry only same key/same digest;
- key bound to another digest: `INTEGRITY_CONFLICT`;
- service unavailable or incomplete evidence: `RECONCILIATION_PENDING`;
- sequence/chain/receipt mismatch or rollback: `LEDGER_INTEGRITY_FAILURE`.

Crash before latch persistence: startup DENIED; reconcile durable trigger source and fencing authority before any permit. Crash after latch but before append: preserve deny and append/reconcile same trigger identity. Crash during append or before receipt delivery: treat as unknown and reconcile. Restore availability never restores a permit. Reinstatement requires the separate lifecycle and authority process; it is not a ledger recovery action.

## 8. Atomic multi-stream visibility and revocation/commit serialization

### 8.1 Visibility invariant

No participant's prepared or partially committed state may be visible as a successful decision, permit, accepted record or externally observable irreversible effect. A global decision is `COMMITTED` only when every required participant has committed the same transaction ID, immutable read-set digest, participant-set digest, coordinator decision and fencing epoch. Until then, it is `PREPARED`, `COMMIT_PENDING`, `ABORTED` or `INDETERMINATE`; no participant-local acknowledgement can be promoted to global success.

### 8.2 Eligible consistency architecture

The design must use either (A) one true atomic resource boundary covering every participating stream and the deny generation, or (B) a durable transaction coordinator with recoverable two-phase commit, invisible durable prepare state, participant fencing and one shared serialization authority for revocation and commit. If neither architecture can be proven for every participant, multi-stream acceptance and reliance are disabled.

For option B:

1. Begin with globally unique transaction ID, stable idempotency key, exact participant inventory and request digest.
2. Each participant durably prepares its exact revision/read-set member and makes prepared changes invisible to all ordinary readers and side-effect paths.
3. Prepare tokens bind transaction ID, participant ID, exact revision, read-set digest, participant-set digest, coordinator identity, fencing epoch and authenticated token identity.
4. Coordinator verifies complete participant set and atomically records one immutable COMMIT or ABORT decision in a durable, serializable decision log. Conflicting decisions for the same transaction ID are impossible.
5. Participants expose committed state only after validating the authenticated coordinator decision, exact prepare token, current fencing epoch and shared scope generation.
6. Global COMMITTED is emitted only after all required participant commits are acknowledged and independently reconcilable. Partial acknowledgements remain COMMIT_PENDING and invisible.
7. Coordinator/participant recovery queries the same transaction ID and immutable decision. No new transaction ID may be invented for uncertain retries.
8. Prepared locks/fences are released only after durable decision reconciliation. Lease expiry alone never permits stale prepared state to commit.

The proposal does not claim all databases/streams support this protocol. Unsupported participants must remain outside the accepted transaction scope; if they are required, the transaction fails closed.

### 8.3 Shared revocation serialization authority

Revocation and commit must serialize through the same scope-level fencing authority described in §6, not separate local checks.

- If deny generation advances before the coordinator COMMIT linearization point, COMMIT must be rejected and participants abort or remain invisible.
- If COMMIT linearizes first, it may complete only for the exact prepared read set and generation; a subsequent revocation advances generation and blocks every later use and downstream commit.
- If order, authority, generation or participant state is split-brain or unknown, outcome is `INDETERMINATE`; no permit or side effect is released.
- A participant that cannot confirm current generation and exact durable decision remains DENIED.
- Irreversible external effects are withheld until global commit is complete and final generation compare-and-commit succeeds at the target. If an external effect cannot be delayed or fenced, it cannot participate in this protocol.

### 8.4 Failover and recovery

Coordinator failover requires monotonically increasing coordinator fencing epoch and proof that the prior coordinator cannot commit. A stale coordinator or participant token is rejected at the durable commit boundary. Participants recover by querying the authoritative decision log and generation authority; they never infer COMMIT from timeout, local memory or another participant's acknowledgement.

Unknown commit acknowledgement is `COMMIT_UNKNOWN`; partial visibility is prohibited while reconciliation runs. If any participant cannot prove prepared/committed/aborted state, the global transaction remains `INDETERMINATE` and affected scope remains denied. Compensation is not equivalent to atomicity; for irreversible side effects, the only safe rule is withhold until coherent commit or disable the operation.

## 9. Preserved universal dimensions and Stage 32N boundaries

The ten Stage 33J universal dimensions remain mandatory and unchanged: (1) source node and source-register revision; (2) target RV and Stage 32N revision; (3) controlling clause and dependency tuple identity/digest; (4) candidate/system identity and version or explicit pre-candidate reason; (5) environment class or explicit pre-environment reason; (6) domain/criteria/protocol version or explicit unresolved pre-criteria basis; (7) validity interval and trusted-time policy; (8) evidence IDs, exact versions/digests and lifecycle snapshot references or explicit bounded no-evidence reason; (9) exclusions list; (10) schema/profile version and scope digest.

Preserve all Stage 32N exact wording and conditional treatment, including RV-19's full RV-02–RV-16 dependency, RV-04/RV-11/RV-17/RV-22 exact conditional handling, and RV-22 P0–P10/B-01–B-14 references. Keep canonical inventories at 22 RV rows, 14 B nodes, 18 U evidence IDs, nine A-U nodes, 11 P gates and four proposed ACT nodes. U-ALL-02A/B remain sub-records, not additional canonical U IDs. No actual tuple mapping, profile registration, evidence record, approval or authority is created.

## 10. Acceptance criteria for a future independent audit

A later independent auditor must verify, without treating this proposal as evidence:

1. Corrected RAW-11 bytes decode to two identical member names after escape decoding.
2. Every required parser class has exact frozen bytes, closed outcome/error enums and no-digest/no-reliance assertions.
3. Fixture manifest schema is closed, versioned and bound to exact schema digest.
4. Recursive schema-path set and registry-path set are exactly equal, with matching types, required/nullability and exactly one classification per path.
5. Every identity type has complete grammar, namespace, uniqueness and lifecycle constraints.
6. Deny generation advances durably and linearly independently of event ledger availability.
7. Every registered consumer and irreversible target validates the current generation at the final commit boundary; missing target or acknowledgement fails closed.
8. Ledger uniqueness, sequence append and idempotency binding are one atomic transaction; receipt authentication and key lifecycle are approved.
9. Restore/rollback cannot reduce authoritative sequence or idempotency protection; unknown acknowledgements reconcile by original identity.
10. Multi-stream prepared state is invisible; one serialization authority orders revocation and commit; no partial participant state is exposed as success.
11. Coordinator failover and participant recovery reject stale epochs and uncertain state.
12. All Stage 32N inventories, conditions, blockers, approvals, gates and non-authorization boundaries remain unchanged.

No criterion is claimed tested or accepted here.

## 11. Status, non-execution and next stage

**Decision: CORRECTIVE CONTRACT SPECIFIED; NO FINDING CLOSED; NO GOVERNANCE STATUS CHANGED.**

- Stage 33Q-F01–F05 remain OPEN pending independent audit.
- Stage 32N remains controlling and unchanged.
- B-01–B-14 remain outstanding.
- All 18 canonical U-* evidence IDs remain OPEN.
- A-U-01–A-U-07 remain OPEN; A-U-08/A-U-09 remain NOT AUTHORIZED.
- P0 remains NOT SATISFIED; P9/B-14 disposable-test authorization remains NOT GRANTED.
- 30L A-01 remains NOT PREPARED; 30L A-04 remains BLOCKED — F02 OPEN.
- 30N remains FAIL / NO-GO.
- T-01–T-10 remain blank.
- No tests, scripts, builds, queries, credentials, production access, evidence acquisition, reviewer appointment, approval, implementation, CI/database changes, migrations, merge or deployment occurred or was authorized.
- Preserve `NODE_ENV=test` and the disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`; do not weaken, bypass or repurpose it.

Recommended next stage: **Stage 2AZ.3.33S — Independent Stage 33R Corrective Specification Acceptance Audit**, documentary-only, with explicit byte-level fixture decoding, schema/registry completeness audit, deny/ledger/atomic-visibility adversarial review, and exact Stage 32N preservation check. No tests or implementation authorized.

**STAGE 2AZ.3.33R COMPLETE — CORRECTIVE DOCUMENTARY CONTRACT PUBLISHED; NO FINDING CLOSED; NO AUTHORITY CREATED; STAGE 32N CONTROLS; ALL GOVERNANCE STATUSES AND 30N FAIL / NO-GO PRESERVED.**
