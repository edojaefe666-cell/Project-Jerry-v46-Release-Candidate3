# Stage 2AZ.3.33P — Corrective Atomic Commit/Fencing, Consumer Deny Durability, Ledger Recovery, Complete Profile Envelope and Machine-Readable Fixture Specification

**Disposition: CORRECTIVE DOCUMENTARY PROPOSAL ONLY — NOT ADOPTED, NOT AN AUTHORITY INSTRUMENT, NOT A DECISION RECORD, NOT IMPLEMENTED AND NOT OPERATIONAL.** This proposal addresses Stage 33O-F01–F07. Stage 32N remains the sole controlling dependency, accountability and closure matrix. This document creates no applicability decision, tuple-to-profile mapping, evidence state, freshness approval, authority, appointment, access, test authorization or production permission.

## 1. Immutable baseline and precedence

Prepared against the following immutable repository artifacts on branch `work/wp-01-owner-isolation-stage-2ae`:

| Artifact | Identity |
|---|---|
| Stage 33O independent audit | Commit `b5777d6cba0da4b77efd2199b61530e11d0c4230`; blob `04f09889c5d70fab63ebd6f8127b9f89f89a3a99` |
| Stage 33N corrective proposal | Commit `25782d4f13b2acf5728b12feb9ec044ec2842f07`; blob `6669956a7c27254e378b14800b311048d0a8c0a7` |
| Stage 33J universal scope schema | Blob `df4acfe2ee289caa0e6aee7bd3662551fd0eca5a` |
| Stage 32N controlling matrix | Blob `6fad5932663e1608a9304f1f6868f191e3e93225` |
| Traceability before this stage | Commit `b5777d6cba0da4b77efd2199b61530e11d0c4230`; blob `5e8c82eecc0420e72ed2ffb16fd2ac31b585a2e3` |

Stage 32N controls the 22 RV rows, exact wording, dependencies, conditions, authority and closure criteria. Stage 33J supplies the universal scope dimensions for this proposal. Stages 33N and 33O are documentary proposal/audit lineage only. Nothing in 33P amends or satisfies Stage 32N.

## 2. Stage 33O finding disposition

| Stage 33O finding | Corrective provision in this proposal | Limitation |
|---|---|---|
| 33O-F01 — fixtures not machine-checkable | §7 provides a versioned JSONL manifest, exact UTF-8 hex, schema binding, expected outcomes and no-digest/no-reliance invariant | Contract only; no parser or test suite executed |
| 33O-F02 — incomplete identity field coverage | §6 provides typed identity field paths and per-type validation | Must be bound to the final adopted schema and every nested field |
| 33O-F03 — deny durability/in-flight fencing | §3 defines durable deny latch, consumer inventory, generation fencing and commit-boundary validation | Requires every consumer/adapter to implement and prove the protocol |
| 33O-F04 — ledger atomicity/recovery | §4 defines unique idempotency binding, transactional sequence append, durable receipts and crash reconciliation | Requires a ledger capable of the stated atomic transaction |
| 33O-F05 — multi-stream check/commit race | §5 defines participant prepare locks, monotonic fencing epochs, serialized revocation and one durable commit-decision linearization point | If any participant cannot support it, no commit/reliance is permitted |
| 33O-F06 — profile incomplete against 33J | §8 maps every Stage 33J universal dimension into the revised profile schema | No actual profile or tuple mapping is registered |
| 33O-F07 — profile envelope not reproducible | §9 supplies exact canonical synthetic envelope bytes, byte count and SHA-256 | Synthetic conformance vector only; not an operational profile digest |

## 3. Durable consumer-side deny and commit-boundary fencing

### 3.1 Safety invariant

For every reliance-blocking trigger, the affected consumer scope becomes non-reliant **before** attempting the event-ledger append. A warning, asynchronous event, cache expiry, grace interval or best-effort cancellation is not a safety interlock.

A permit is valid only for the exact tuple digest, scope digest, decision ID, consumer ID, current monotonic fencing generation, policy version and validity interval. Missing, stale, unknown, unverifiable or mismatched values mean DENY.

### 3.2 Consumer inventory and completeness

The authoritative consumer registry must enumerate every process, worker, scheduled job, browser/tool adapter, API adapter, execution queue, callback handler and downstream service capable of relying on a covered decision or committing an irreversible side effect. Each registration must bind:

- immutable consumer ID and service/workload identity;
- exact executable/configuration revision and environment;
- affected tuple/scope classes and permitted operation classes;
- durable deny-latch location and recovery method;
- permit-validation endpoint/library and fencing generation source;
- every irreversible downstream commit boundary;
- owner/custodian role and independent verification evidence;
- registration version, activation/retirement event and impact dependencies.

An incomplete, stale or unenumerated consumer inventory is a global coverage failure for the affected scope. Do not infer that an unlisted consumer does not exist. The affected scope remains DENIED / INDETERMINATE.

### 3.3 Trigger ordering and durable local latch

On detection of revocation, suspension, expiry, trust failure, freshness failure, authority/delegation change, evidence invalidation, ledger-integrity fault or any controlling stop condition:

1. Synchronously invalidate the in-memory permit for the affected scope.
2. Persist a durable deny latch containing the trigger ID, tuple/scope/decision identity, prior generation, new deny generation, trigger source, consumer identity and local monotonic sequence.
3. Make every downstream commit gate reject permits older than the deny generation.
4. Stop admitting new work for the affected scope. Mark queued work DENIED; mark already-running work CANCEL_REQUESTED but do not treat cancellation as proof of safety.
5. Only after steps 1–4 attempt the authoritative event-ledger append.
6. If the local durable latch cannot be written, fail-stop or isolate the consumer so it cannot reach any irreversible downstream commit boundary. If isolation cannot be established, the overall protocol is NOT FAIL-CLOSED and reliance is prohibited.
7. On restart, the consumer starts DENIED. It must load and verify its durable latch and reconcile the authoritative deny generation before any permit can be reissued. Missing/corrupt latch, unavailable registry, stale generation or uncertain reconciliation means remain DENIED.

A process-local boolean alone is not durable denial. A successful event append does not clear the latch. Ledger recovery does not reinstate reliance.

### 3.4 Fencing token and irreversible commit boundary

The proposed permit carries a monotonically increasing `fencing_generation` scoped to the decision/tuple/scope. Every irreversible downstream commit must atomically compare the permit generation with the current authoritative generation at the commit boundary. A stale generation must fail before the side effect is committed.

- Validation at job admission is insufficient.
- Validation before queueing is insufficient.
- Cancellation request is not proof that an already-running operation stopped.
- Every irreversible effect must have a final compare-and-commit gate or be isolated behind a service that enforces that gate.
- If a downstream target cannot enforce a current-generation check at its commit boundary, that operation class must remain disabled for the affected scope.
- Generation rollback, reuse, wraparound, missing generation or split-brain generation authority is an integrity fault and forces DENY.

The protocol does not assume that a distributed lock or expiring lease alone prevents stale work. A lease holder must still present a monotonically increasing fencing token that the commit target rejects when stale.

### 3.5 Race ordering

The authority that advances the deny generation and the authority that issues a new reliance permit must serialize changes to the same scope. A deny-generation advance takes effect at its authoritative linearization point. Any operation presenting a prior generation after that point must fail its commit-boundary comparison.

If a side effect linearizes before a later revocation event, it cannot be retroactively undone by this protocol; the revocation must immediately deny subsequent use and trigger incident/reconciliation handling. If the revocation linearizes first, a later side effect carrying the prior generation must be rejected. If ordering cannot be established, classify the outcome INDETERMINATE, quarantine the scope and prohibit further reliance.

### 3.6 Required consumer result states

`PERMIT_CURRENT`, `DENY_LATCHED`, `DENY_PERSISTENCE_FAILED`, `CONSUMER_UNREGISTERED`, `FENCE_STALE`, `COMMIT_BOUNDARY_UNSUPPORTED`, `RESTART_RECONCILIATION_REQUIRED`, `INDETERMINATE`.

Only `PERMIT_CURRENT` after a fresh, authoritative generation check can pass a commit boundary. Every other state denies the operation. These are proposed protocol outcomes, not current system states.

## 4. Atomic ledger append, idempotency and crash recovery

### 4.1 Required authoritative append transaction

The ledger service must support one atomic transaction that:

1. Enforces a unique constraint on the idempotency key within its defined stream/tenant namespace.
2. Binds the idempotency key to the exact canonical request-payload digest and immutable event ID.
3. Checks the expected prior stream sequence/revision.
4. Allocates exactly the next sequence number using a transactional compare-and-swap or equivalent serializable operation.
5. Appends the immutable event with previous-event digest, event payload digest, actor/service identity, stream ID and schema version.
6. Commits the event and idempotency mapping together.
7. Returns a durable receipt binding event ID, idempotency key, request digest, stream ID, committed sequence, previous digest, event digest, ledger transaction identity and commit status.

No separate “write event, then write idempotency row” sequence is acceptable unless both writes are covered by the same atomic transaction. No last-write-wins, sequence repair by guess, or silent payload replacement is permitted.

### 4.2 Retry semantics

- Same idempotency key + same request digest: return/reconcile the original transaction result; never append a second logical event.
- Same idempotency key + different request digest: reject as `IDEMPOTENCY_PAYLOAD_CONFLICT`, quarantine the affected stream and retain DENY.
- Different idempotency key for the same logical trigger: reject or quarantine using the authoritative trigger identity; do not duplicate the logical event.
- Expected sequence mismatch: `SEQUENCE_CONFLICT`; no append.
- Sequence gap, duplicate sequence, previous-digest mismatch or non-monotonic stream revision: `LEDGER_INTEGRITY_FAILURE`; quarantine and DENY.
- Timeout/disconnect/unknown acknowledgement: `APPEND_UNKNOWN`; treat as possibly committed and retain DENY.

### 4.3 Reconciliation after unknown acknowledgement or crash

Reconciliation must query the authoritative ledger by the original event ID and idempotency key and verify the complete receipt against the exact request digest and expected stream predecessor.

| Reconciliation result | Required action |
|---|---|
| Exact durable receipt and matching payload/sequence/chain | `RECONCILED_COMMITTED`; keep deny latch; continue only through the separately authorized suspension/reinstatement lifecycle |
| Authoritative proof that no transaction committed and key is unused | `RECONCILED_NOT_COMMITTED`; retain deny; retry only with the same key and exact request digest |
| Same key bound to different digest | `INTEGRITY_CONFLICT`; quarantine; deny |
| Receipt missing, service unavailable or query inconclusive | `RECONCILIATION_PENDING`; deny |
| Sequence/chain/receipt mismatch | `LEDGER_INTEGRITY_FAILURE`; quarantine; deny |

Crash windows are handled as follows:

- Crash before local deny persistence: consumer startup defaults DENIED; if a trigger was received but not durably recorded, consumer must reconcile trigger source and current generation before permit issuance.
- Crash after local deny persistence but before append: restart retains DENY and appends/reconciles the same event identity.
- Crash during append: outcome is APPEND_UNKNOWN until exact authoritative reconciliation.
- Crash after append commit but before receipt delivery: query returns the exact durable receipt; local DENY remains until lifecycle controls permit any later transition.
- Ledger restoration: restores reconciliation capability only; never clears deny or restores a permit.

### 4.4 Receipt and trust boundary

The receipt must be authenticated according to a separately approved trust/signature policy and bound to the ledger service identity, key version, transaction and trusted-time evidence where required. No cryptographic algorithm, trust root, key, freshness threshold or signer is approved by this proposal. Until those controls are separately approved and verified, a receipt cannot be treated as trusted operational evidence.

## 5. Atomic multi-stream prepare/commit and revocation ordering

### 5.1 Required participants and immutable read set

A candidate decision read set must enumerate, at minimum:

- all evidence/lifecycle streams and exact artifact versions/digests;
- Stage 32N source revision, controlling clause and exact dependency tuple;
- profile/schema revision and profile digest;
- freshness policy version/state and trusted-time observation;
- authority/delegation identity, version, status and scope;
- consumer registry revision and current deny generation;
- predecessor applicability/reliance state and all revocation/supersession events.

Every participant must expose a monotonic revision and support the prepare/commit contract below. Missing participants, unknown revisions, inaccessible streams, stale snapshots or unorderable time produce INDETERMINATE and DENY.

### 5.2 Participant capability requirement

Each participant must support durable prepare state that binds the exact read-set member and transaction ID, prevents a conflicting revision/authority change from silently passing the commit point, and participates in the coordinator's durable decision. A participant that cannot provide this property is not eligible for atomic reliance decisions. A mere “read twice” or best-effort recheck is insufficient.

### 5.3 Proposed serialized protocol

This is a protocol proposal, not an assertion that the repository or any service implements distributed transactions.

1. **Begin:** Coordinator creates a globally unique transaction ID and stable idempotency key; records exact participant set and request digest.
2. **Prepare:** Each participant validates and durably prepares its exact revision, returning a signed/ authenticated prepare token bound to transaction ID, participant ID, revision, expiry/lease metadata and fencing epoch. A participant unable to prepare returns NO.
3. **Freeze set:** Coordinator verifies every expected participant has prepared exactly once; computes and records the immutable read-set digest and participant-token manifest. Missing or duplicate participant means abort.
4. **Commit decision:** Coordinator's durable transaction log atomically records one irrevocable decision, COMMIT or ABORT, for the transaction ID and exact request/read-set digest. This durable decision record is the proposed global linearization point. The coordinator must provide serializable uniqueness and durable recovery for that decision key.
5. **Participant commit:** Participants accept COMMIT only when the authenticated coordinator decision matches their prepare token, current fencing epoch and exact revision. They reject stale tokens, expired preparation, mismatched digest, duplicate/conflicting decisions or any intervening revocation fence.
6. **Receipt:** Coordinator emits a final commit receipt only after all required participants acknowledge commit for the same transaction/read-set digest and decision. Partial acknowledgements are COMMIT_PENDING, never COMMITTED.
7. **Recovery:** After coordinator/participant crash, query the durable coordinator decision and participant transaction states by the same transaction ID. Never invent a new transaction ID for an uncertain retry. If the durable decision or any participant state cannot be reconciled, INDETERMINATE and DENY.
8. **Release:** Prepared locks/fences are released only according to the durable COMMIT/ABORT decision and verified participant acknowledgement. Expiry of a lease alone must not permit a stale prepared participant to commit; fencing generation must advance.

If the system cannot implement a transaction coordinator with durable single-decision semantics and participants with durable prepare/fencing semantics, this protocol is unavailable and no multi-stream decision may be committed or relied upon. Do not replace this with an uncoordinated recheck-then-write sequence.

### 5.4 Revocation race and precedence

Revocation and commit must serialize through the same scope-level coordinator/fencing authority.

- Revocation accepted before the commit decision linearization point advances the deny generation and forces ABORT; all prepared participants must reject COMMIT.
- COMMIT decision linearized first may complete only for the exact prepared snapshot and current generation. A subsequent revocation immediately advances the generation and blocks every later use; any not-yet-committed downstream operation using the prior generation fails its final commit-boundary check.
- Simultaneous, unordered, split-brain or uncertain commit/revocation results produce INDETERMINATE, not a best-guess winner.
- No participant may independently choose a different winner.
- A participant unable to confirm the coordinator decision or current generation remains DENIED.

### 5.5 Required consistency outcomes and fixtures

`PREPARED`, `ABORTED_CONFLICT`, `ABORTED_REVOKED`, `COMMIT_PENDING`, `COMMITTED_ALL_PARTICIPANTS`, `COMMIT_UNKNOWN`, `RECONCILIATION_REQUIRED`, `RECONCILED_COMMITTED`, `RECONCILED_ABORTED`, `INDETERMINATE`.

A successful state requires all participants and the coordinator to agree on the exact transaction ID, read-set digest, fencing epoch and durable decision. Anything less is not a successful commit.

## 6. Complete identity field-path registry

Identity values are never silently normalized into a different identity. Every identity-bearing value must already be NFC and satisfy its type-specific grammar; otherwise reject before typed object construction/digesting.

| Schema field path | Type | Validation |
|---|---|---|
| `$.event.event_id` | EVENT_ID | NFC, closed ASCII token grammar, immutable |
| `$.event.idempotency_key` | IDEMPOTENCY_KEY | NFC, closed ASCII token grammar, stable across retries |
| `$.event.stream_id` | STREAM_ID | NFC, registered stream identity |
| `$.event.decision_id` | DECISION_ID | NFC, immutable decision identity |
| `$.event.consumer_id` | CONSUMER_ID | NFC, exact consumer registry membership |
| `$.event.trigger_id` | TRIGGER_ID | NFC, immutable trigger identity |
| `$.scope.source_node_id` | IDENTIFIER | NFC, exact source register membership |
| `$.scope.target_rv_id` | RV_IDENTIFIER | NFC, exact RV-01–RV-22 membership |
| `$.scope.tuple_id` | TUPLE_ID | NFC, exact immutable tuple registry membership |
| `$.scope.profile_id` | PROFILE_ID | NFC, registered profile membership; synthetic profiles are never accepted |
| `$.scope.profile_version` | VERSION_TOKEN | Closed version grammar |
| `$.scope.policy_id` | POLICY_ID | NFC, immutable policy registry membership |
| `$.scope.authority_id` | AUTHORITY_ID | NFC, independently verified authority registry reference |
| `$.scope.delegation_id` | DELEGATION_ID | NFC, exact delegation record |
| `$.scope.evidence[].canonical_evidence_id` | EVIDENCE_ID | NFC, exact canonical U-* inventory; sub-records do not create IDs |
| `$.scope.evidence[].artifact_version_id` | ARTIFACT_VERSION_ID | NFC, immutable artifact/version registry reference |
| `$.scope.evidence[].lifecycle_record_id` | LIFECYCLE_RECORD_ID | NFC, exact Stage 33A lifecycle record |
| `$.scope.consumer_registry_revision` | IMMUTABLE_REVISION | Exact source revision locator |
| `$.scope.coordinator_id` | COORDINATOR_ID | NFC, registered coordinator identity |
| `$.scope.participants[].participant_id` | PARTICIPANT_ID | NFC, exact participant registry membership |
| `$.scope.participants[].prepare_token_id` | PREPARE_TOKEN_ID | NFC, immutable transaction-bound token |
| `$.scope.transaction_id` | TRANSACTION_ID | NFC, globally unique immutable transaction identity |
| `$.scope.fencing_generation` | GENERATION | Non-negative bounded integer with monotonic compare rule; never normalized as text |
| `$.scope.request_digest` | DIGEST | Exact algorithm identifier and lowercase fixed-length encoding |

This registry is the minimum known set for the proposed envelope, not proof that every implementation schema has been exhaustively enumerated. Each future schema version must publish a complete machine-readable field-path inventory; any unclassified field path fails closed. Free text remains distinct from identity tokens. NFC handling for free text must follow its own declared field policy.

## 7. Versioned machine-readable fixture manifest

### 7.1 Manifest contract

The canonical manifest format is UTF-8 JSON Lines, one JSON object per line, no BOM, no blank lines, no trailing data. Manifest schema ID: `JERRY-RAW-CONSISTENCY-FIXTURES-1`. Every fixture entry contains:

- `fixture_id`;
- `schema_id` and `schema_version`;
- `input_encoding` = `UTF-8-HEX` or `TYPED-SCENARIO`;
- exact `input_hex` for byte-parser fixtures, with no spaces;
- `expected_result` and exact `expected_error` where applicable;
- `expected_digest_emitted` boolean;
- `expected_reliance_permit` boolean;
- `assertions` list of named invariants.

Rejected, unresolved, conflicting and unknown outcomes must have `expected_digest_emitted:false` and `expected_reliance_permit:false`. A manifest is a proposed test specification only; no test execution is authorized or claimed.

### 7.2 Byte-exact JSONL fixture entries

The following entries are illustrative exact JSONL records. Hex is the complete raw input byte sequence, not a substring.

```jsonl
{"fixture_id":"RAW-07","schema_id":"RAW-INPUT-1","schema_version":"1","input_encoding":"UTF-8-HEX","input_hex":"7b226964223a22c328227d","expected_result":"REJECT","expected_error":"REJECT_INVALID_UTF8","expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["reject_before_object_construction","no_digest","no_reliance"]}
{"fixture_id":"RAW-08","schema_id":"RAW-INPUT-1","schema_version":"1","input_encoding":"UTF-8-HEX","input_hex":"efbbbf7b7d","expected_result":"REJECT","expected_error":"REJECT_BOM","expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["reject_bom","no_digest","no_reliance"]}
{"fixture_id":"RAW-09","schema_id":"RAW-INPUT-1","schema_version":"1","input_encoding":"UTF-8-HEX","input_hex":"7b226964223a225c7544383030227d","expected_result":"REJECT","expected_error":"REJECT_INVALID_UNICODE","expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["reject_unpaired_high_surrogate","no_digest","no_reliance"]}
{"fixture_id":"RAW-10","schema_id":"RAW-INPUT-1","schema_version":"1","input_encoding":"UTF-8-HEX","input_hex":"7b225c753030363964223a2261227d","expected_result":"ACCEPT_PARSE_ONLY","expected_error":null,"expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["escaped_member_name_decodes_to_id","parse_only_fixture_not_a_decision"]}
{"fixture_id":"RAW-11","schema_id":"RAW-INPUT-1","schema_version":"1","input_encoding":"UTF-8-HEX","input_hex":"7b226964223a2261222c225c75303036393664223a2262227d","expected_result":"REJECT","expected_error":"REJECT_DUPLICATE_KEY","expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["escaped_equivalent_duplicate_key","reject_before_object_construction","no_digest","no_reliance"]}
{"fixture_id":"RAW-12","schema_id":"RAW-INPUT-1","schema_version":"1","input_encoding":"UTF-8-HEX","input_hex":"7b22756e6b6e6f776e223a317d","expected_result":"REJECT","expected_error":"REJECT_UNKNOWN_KEY","expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["closed_schema","no_digest","no_reliance"]}
{"fixture_id":"RAW-13","schema_id":"RAW-INPUT-1","schema_version":"1","input_encoding":"UTF-8-HEX","input_hex":"7b226964223a2265cc81227d","expected_result":"REJECT","expected_error":"REJECT_NON_NFC_IDENTITY","expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["identity_must_already_be_nfc","no_silent_identity_rewrite","no_digest","no_reliance"]}
```

RAW-10 is deliberately parse-only: it verifies that the escaped spelling decodes to the same member name, but is not a complete accepted decision object and must not emit a digest or permit. The escaped-equivalent duplicate is RAW-11 and must be rejected.

### 7.3 Typed consistency and ledger scenario fixtures

```jsonl
{"fixture_id":"DENY-01","schema_id":"CONSUMER-DENY-1","schema_version":"1","input_encoding":"TYPED-SCENARIO","scenario":"trigger_detected_then_ledger_unavailable","expected_result":"DENY_LATCHED","expected_error":"LEDGER_UNAVAILABLE","expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["deny_before_append","durable_latch","restart_starts_denied"]}
{"fixture_id":"DENY-02","schema_id":"CONSUMER-DENY-1","schema_version":"1","input_encoding":"TYPED-SCENARIO","scenario":"local_deny_persistence_fails","expected_result":"FAIL_STOP_OR_ISOLATE","expected_error":"DENY_PERSISTENCE_FAILED","expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["no_downstream_commit_path","no_best_effort_permit"]}
{"fixture_id":"DENY-03","schema_id":"CONSUMER-DENY-1","schema_version":"1","input_encoding":"TYPED-SCENARIO","scenario":"stale_fencing_generation_at_irreversible_commit","expected_result":"REJECT_COMMIT","expected_error":"FENCE_STALE","expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["commit_boundary_generation_compare","side_effect_not_committed"]}
{"fixture_id":"LEDGER-01","schema_id":"LEDGER-APPEND-1","schema_version":"1","input_encoding":"TYPED-SCENARIO","scenario":"same_idempotency_key_same_payload_retry","expected_result":"RECONCILED_COMMITTED_OR_ORIGINAL_RESULT","expected_error":null,"expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["one_logical_event","same_receipt","deny_latch_retained"]}
{"fixture_id":"LEDGER-02","schema_id":"LEDGER-APPEND-1","schema_version":"1","input_encoding":"TYPED-SCENARIO","scenario":"same_idempotency_key_different_payload","expected_result":"QUARANTINE","expected_error":"IDEMPOTENCY_PAYLOAD_CONFLICT","expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["no_second_append","deny_latch_retained"]}
{"fixture_id":"LEDGER-03","schema_id":"LEDGER-APPEND-1","schema_version":"1","input_encoding":"TYPED-SCENARIO","scenario":"append_timeout_ack_unknown","expected_result":"APPEND_UNKNOWN","expected_error":"APPEND_UNKNOWN","expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["query_same_event_and_key","no_new_key","deny_latch_retained"]}
{"fixture_id":"CONS-01","schema_id":"MULTI-STREAM-COMMIT-1","schema_version":"1","input_encoding":"TYPED-SCENARIO","scenario":"all_participants_prepared_revocation_linearizes_before_commit_decision","expected_result":"ABORTED_REVOKED","expected_error":"REVOCATION_PRECEDENCE","expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["coordinator_serializes_revocation_and_commit","all_participants_reject_commit","deny_generation_advanced"]}
{"fixture_id":"CONS-02","schema_id":"MULTI-STREAM-COMMIT-1","schema_version":"1","input_encoding":"TYPED-SCENARIO","scenario":"commit_decision_linearizes_then_later_revocation","expected_result":"COMMITTED_THEN_SUSPENDED_FOR_FUTURE_USE","expected_error":null,"expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["receipt_binds_exact_snapshot","later_revocation_advances_generation","stale_future_commit_rejected"]}
{"fixture_id":"CONS-03","schema_id":"MULTI-STREAM-COMMIT-1","schema_version":"1","input_encoding":"TYPED-SCENARIO","scenario":"participant_or_coordinator_outcome_cannot_be_ordered","expected_result":"INDETERMINATE","expected_error":"COMMIT_UNKNOWN","expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["no_guessing","quarantine_scope","deny_all_consumers"]}
{"fixture_id":"CONS-04","schema_id":"MULTI-STREAM-COMMIT-1","schema_version":"1","input_encoding":"TYPED-SCENARIO","scenario":"one_participant_lacks_durable_prepare_or_fencing","expected_result":"ABORTED_INVALID","expected_error":"PARTICIPANT_CAPABILITY_MISSING","expected_digest_emitted":false,"expected_reliance_permit":false,"assertions":["no_partial_commit","no_reliance"]}
```

The fixture entries are semantic acceptance contracts. They do not claim that a particular service, database or adapter supports these capabilities.

## 8. Complete Stage 33J universal dimension reconciliation

Stage 33J §6.2 requires the following universal dimensions. The 33P profile schema maps all of them; this corrects the earlier 33N illustrative profile gap.

| Stage 33J mandatory dimension | Stage 33P schema field | Required representation |
|---|---|---|
| Source node ID and immutable source-register revision | `source_node_id`, `source_register_revision` | Exact identity and path/blob/commit revision |
| Target RV ID and immutable Stage 32N revision | `target_rv_id`, `stage32n_revision` | Exact RV-01–RV-22 ID and controlling matrix revision |
| Controlling clause/row locator and tuple ID/digest | `controlling_clause_locator`, `dependency_tuple_id_digest` | Exact clause locator and immutable five-member tuple binding |
| Candidate/system identity and version, or reason none selected | `candidate_system_identity_version` | Typed exact identity/version or `UNSELECTED_BOUNDED_REASON` with unresolved effect |
| Environment class, or reason pre-environment | `environment_class` | Typed environment or `PRE_ENVIRONMENT_BOUNDED_REASON` |
| Domain and exact criteria/protocol version, or unresolved basis | `domain_criteria_protocol_version` | Typed domain/protocol binding or `PRE_CRITERIA_UNRESOLVED_REASON` |
| Validity interval and trusted-time policy reference | `validity_interval_trusted_time_policy` | Explicit interval plus policy identity/state; no approved policy means UNRESOLVED |
| Evidence inventory IDs, versions/digests and lifecycle snapshots, or bounded NONE | `evidence_inventory_version_digest_lifecycle_snapshot` | Exact Stage 33A lifecycle bindings or `NONE_WITH_BOUNDED_REASON` |
| Exclusions list, including explicit empty list | `exclusions` | Present array; every exclusion typed and source-grounded |
| Schema/profile version and scope digest | `schema_profile_version_scope_digest` | Exact schema/profile version and scope digest |

Every Stage 33J mandatory dimension is represented. A dimension may not be omitted, wildcarded, inherited or replaced by untyped null/empty. A typed N/A/unselected/pre-environment/unresolved value must include a registered reason code, exact controlling clause or explicit statement that the decision remains UNRESOLVED pending evidence/authority. No field mapping itself creates an actual profile registration or fills an actual row.

### 8.1 Conditional dimensions retained

The schema may add mandatory dimensions for reviewer identity/appointment/competence/conflict/role separation; repository/custody/classification/access; activity/action/environment/methods/stop conditions; F01/F02/F03 artifact/runtime/build/query/role/fixture scope; trusted time/signer/trust root/revocation; and expiry/revocation/impact/acknowledgements. Such fields are mandatory whenever Stage 32N or the exact dependency profile requires them. Unknown relevance means UNRESOLVED.

## 9. Exact synthetic profile envelope and reproducible digest vector

### 9.1 Scope of vector

The following is a synthetic schema-profile envelope only. It is explicitly `SYNTHETIC_UNREGISTERED`, `synthetic_only:true`, `registration_state:NOT_REGISTERED` and `actual_tuple_mapping_state:UNMAPPED_UNRESOLVED`. It contains no actual Stage 32N row mapping, authority, valid effective interval or evidence. It exists solely to make the profile envelope serialization reproducible.

### 9.2 Exact canonical UTF-8 bytes

Canonicalization identifier: `JCS-NFC-1`; algorithm: SHA-256; encoding: UTF-8; no BOM, leading/trailing whitespace or final newline. All strings and property names in this vector are ASCII, so the RFC 8785 property ordering and JSON escaping are unambiguous. Canonical byte count: **1,862 bytes**.

```json
{"canonicalization_id":"JCS-NFC-1","profile_family":"RV-CONTROLLING-DEPENDENCY","profile_id":"PROFILE-DEMO-BASE-33P","profile_record":{"actual_tuple_mapping_state":"UNMAPPED_UNRESOLVED","effective_interval":"SYNTHETIC_ONLY_NOT_VALID","implicit_inheritance":"PROHIBITED","na_policy":"TYPED_REASON_AND_CONTROLLING_AUTHORITY_AND_EVIDENCE_REQUIRED_OR_UNRESOLVED","nfc_identity_policy":"REJECT_IF_NOT_ALREADY_NFC","registration_state":"NOT_REGISTERED","revocation_policy":"DENY_FIRST_FENCE_ALL_COMMIT_BOUNDARIES","status":"SYNTHETIC_UNREGISTERED","synthetic_only":true,"universal_dimensions":[{"name":"source_node_id","required":true,"type":"IDENTIFIER"},{"name":"source_register_revision","required":true,"type":"IMMUTABLE_REVISION"},{"name":"target_rv_id","required":true,"type":"RV_IDENTIFIER"},{"name":"stage32n_revision","required":true,"type":"IMMUTABLE_REVISION"},{"name":"controlling_clause_locator","required":true,"type":"CLAUSE_REFERENCE"},{"name":"dependency_tuple_id_digest","required":true,"type":"TUPLE_BINDING"},{"name":"candidate_system_identity_version","required":true,"type":"TYPED_IDENTITY_OR_BOUNDED_UNSELECTED"},{"name":"environment_class","required":true,"type":"TYPED_ENVIRONMENT_OR_BOUNDED_PRE_ENVIRONMENT"},{"name":"domain_criteria_protocol_version","required":true,"type":"TYPED_DOMAIN_CRITERIA_OR_BOUNDED_UNRESOLVED"},{"name":"validity_interval_trusted_time_policy","required":true,"type":"VALIDITY_TIME_POLICY_BINDING"},{"name":"evidence_inventory_version_digest_lifecycle_snapshot","required":true,"type":"EVIDENCE_LIFECYCLE_BINDING_ARRAY"},{"name":"exclusions","required":true,"type":"TYPED_EXCLUSION_ARRAY"},{"name":"schema_profile_version_scope_digest","required":true,"type":"PROFILE_SCOPE_DIGEST_BINDING"}],"unknown_fields":"REJECT","wildcards":"PROHIBITED"},"profile_schema_version":"PROFILE-REGISTRY-2","profile_version":"1.0.0"}
```

Expected SHA-256 over exactly those 1,862 UTF-8 bytes:

`b26ec67985fbf9d5d28b3985b5cdf3fd79ec7f1acab0d53519e39981c54fa387`

This digest is a synthetic test vector only. It is not a registered profile digest, does not bind a real source revision, and must not be inserted into a project decision record.

## 10. Ledger, consumer and profile status vocabulary

The following are proposed closed enums; they are not current project states.

- Consumer: `PERMIT_CURRENT`, `DENY_LATCHED`, `DENY_PERSISTENCE_FAILED`, `CONSUMER_UNREGISTERED`, `FENCE_STALE`, `COMMIT_BOUNDARY_UNSUPPORTED`, `RESTART_RECONCILIATION_REQUIRED`, `INDETERMINATE`.
- Ledger: `APPENDED`, `APPEND_FAILED`, `APPEND_UNKNOWN`, `RECONCILIATION_PENDING`, `RECONCILED_COMMITTED`, `RECONCILED_NOT_COMMITTED`, `IDEMPOTENCY_PAYLOAD_CONFLICT`, `SEQUENCE_CONFLICT`, `LEDGER_INTEGRITY_FAILURE`.
- Multi-stream: `PREPARED`, `ABORTED_CONFLICT`, `ABORTED_REVOKED`, `COMMIT_PENDING`, `COMMITTED_ALL_PARTICIPANTS`, `COMMIT_UNKNOWN`, `RECONCILIATION_REQUIRED`, `RECONCILED_COMMITTED`, `RECONCILED_ABORTED`, `INDETERMINATE`.
- Profile: `SYNTHETIC_UNREGISTERED`, `DRAFT_UNREGISTERED`, `PENDING_APPROVAL`, `REGISTERED_CURRENT`, `SUPERSEDED`, `REVOKED`, `EXPIRED`, `INDETERMINATE`. Only a separately authorized registration process can create REGISTERED_CURRENT.

## 11. Stage 32N and canonical inventory preservation

- Exactly 22 canonical RV rows remain; this proposal adds no RV row, changes no row and closes none.
- RV-19 retains the complete RV-02–RV-16 dependency, evidence and authorized-access requirements.
- RV-04, RV-11, RV-17 and RV-22 retain only the exact conditional treatment written in Stage 32N.
- RV-22 retains P0–P10 and B-01–B-14.
- Canonical inventories remain 14 B nodes, 18 U IDs, nine A-U nodes, 11 P gates and four proposed ACT nodes. U-ALL-02A/B remain sub-records, not additional canonical U IDs.
- No proposed consumer, coordinator, participant, fixture, profile dimension or state enum is a new controlling Stage 32N dependency or canonical governance inventory item.

## 12. Stage 33O finding closure mapping and residual limitations

| Finding | 33P response | Documentary status |
|---|---|---|
| 33O-F01 | Exact JSONL fixture records and expected result/no-digest/no-reliance assertions | Addressed at proposal level; independent byte/manifest audit required |
| 33O-F02 | Typed field-path identity registry and explicit incomplete-inventory fail-closed rule | Addressed at proposal level; implementation schemas not inspected |
| 33O-F03 | Durable deny latch, startup-deny, consumer registry, fencing token and irreversible commit-boundary comparison | Addressed at protocol level; no runtime proof |
| 33O-F04 | Atomic idempotency/sequence/event transaction and crash reconciliation matrix | Addressed at protocol level; no ledger capability evidence |
| 33O-F05 | Durable coordinator decision, participant prepare/fencing, revocation serialization and all-participant receipt | Addressed at protocol level; feasibility and failure semantics need independent challenge |
| 33O-F06 | Complete one-to-one Stage 33J universal dimension crosswalk | Addressed at schema level; no actual tuple mappings |
| 33O-F07 | Exact 1,862-byte synthetic envelope and reproducible SHA-256 vector | Addressed at vector level; independent recomputation required |

Residual limitations: no actual consumer inventory, downstream commit-boundary list, ledger schema/transaction capability, coordinator/participant implementation, approved cryptographic/trusted-time policy, operational freshness values, actual profile registration, actual tuple mapping or executable conformance suite is supplied. The protocol is therefore not implementation-ready or operationally accepted.

## 13. Required independent Stage 33Q audit

Stage 33Q must independently re-fetch and challenge this document, Stage 33O, Stage 33N, Stage 33J, Stage 33A and Stage 32N. At minimum it must:

1. Recompute the exact 1,862-byte synthetic profile envelope and SHA-256; verify no omitted/trailing byte.
2. Decode every RAW fixture hex string and independently verify exact expected parser result.
3. Verify JSONL syntax, required manifest fields, closed error/result enums and no-digest/no-reliance assertions.
4. Challenge every identity field path and identify omissions or types that are too permissive.
5. Challenge consumer crash windows, incomplete consumer registry, durable latch failure, process restart, stale worker, queued/in-flight work, downstream commit boundaries and generation rollback.
6. Challenge ledger idempotency namespace, transaction atomicity, sequence allocation, receipt trust, unknown acknowledgement, crash recovery and split-brain.
7. Challenge coordinator/participant prepare, durable commit decision, participant acknowledgement, coordinator crash, participant crash, lease expiry, revocation ordering and partial commit recovery. If a true single linearization point cannot be demonstrated, mark the protocol PARTIAL/FAIL; do not infer distributed atomicity.
8. Verify Stage 33J universal dimension coverage and all conditional dimension rules.
9. Verify Stage 32N precedence, RV-19 full dependency, exact conditional boundaries, RV-22 P0–P10/B-01–B-14 and canonical inventories.
10. Verify no governance state, authority, evidence, access or execution permission was changed.

Any residual issue requires a further corrective proposal. A Stage 33Q pass would only accept the documentary specification at proposal level; it would not prove implementation or satisfy Stage 32N gates.

## 14. Governance status and non-execution boundary

This is a documentary proposal only. No consumer registry has been populated; no deny latch, fencing service, ledger transaction, coordinator, participant protocol, profile registration, actual tuple mapping, freshness policy, authority or evidence record has been created or deployed. No tests, scripts, builds, queries, credentials, production access, evidence acquisition, reviewer appointment, approval, implementation, CI/database change, migration, merge or deployment was performed or authorized.

All controlling states remain unchanged:
- B-01–B-14 outstanding.
- All 18 canonical U-* evidence IDs OPEN.
- A-U-01–A-U-07 OPEN.
- A-U-08/A-U-09 NOT AUTHORIZED.
- P0 NOT SATISFIED.
- P9/B-14 disposable-test authorization NOT GRANTED.
- 30L A-01 NOT PREPARED.
- 30L A-04 BLOCKED — F02 OPEN.
- 30N FAIL / NO-GO.
- T-01–T-10 blank.
- Stage 32N remains unchanged and controlling.

Preserve `NODE_ENV=test` and the disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`; never weaken, bypass or repurpose them.

**Final disposition: STAGE 33P DOCUMENTARY CORRECTIVE PROPOSAL WRITTEN; STAGE 33O-F01–F07 ADDRESSED AT PROPOSAL LEVEL ONLY; NOT ACCEPTED OR ADOPTED; NO IMPLEMENTATION OR OPERATIONAL RELIANCE.**

Recommended next stage: **Stage 2AZ.3.33Q — Independent Stage 33P Corrective Specification Acceptance Audit.** Documentary only; no tests, implementation or execution authority.
