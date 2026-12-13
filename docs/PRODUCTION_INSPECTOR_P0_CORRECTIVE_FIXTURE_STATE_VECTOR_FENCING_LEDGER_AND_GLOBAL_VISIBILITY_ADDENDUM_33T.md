# Stage 2AZ.3.33T — Corrective Fixture, State-Vector, Fencing, Ledger and Global Visibility Addendum

**Disposition: DOCUMENTARY ADDENDUM ONLY — NOT ADOPTED, NOT AN AUTHORITY INSTRUMENT, NOT A DECISION RECORD, NOT IMPLEMENTED AND NOT OPERATIONAL.** This addendum responds to Stage 33S-F01–F05. Stage 32N remains the sole controlling dependency, accountability and closure matrix. Stage 33J remains a universal-scope schema proposal; Stage 33A remains a proposed evidence-lifecycle model. This addendum creates no profile registration, tuple mapping, evidence state, approval, appointment, access, test authorization or production permission.

## 1. Immutable baseline and precedence

Prepared against Stage 33S audit snapshot `ac776f15322add5c9d76ca14d0785713547bca37`. Inputs re-fetched before drafting:

| Source | Blob SHA | Role |
|---|---|---|
| Stage 33S independent audit | `6983d3c525d07728b4f3c2ee7861b29b0805beac` | Five residual findings |
| Stage 33R corrective proposal | `864f0e07a10fd271cbe45f6d783ce745a8ade77c` | Prior proposal |
| Stage 32N controlling matrix | `6fad5932663e1608a9304f1f6868f191e3e93225` | Controlling dependencies/closure |
| Stage 33J scope-profile schema | `df4acfe2ee289caa0e6aee7bd3662551fd0eca5a` | Ten universal dimensions |
| Stage 33A lifecycle proposal | `7de687ed3451efe243673a23206b2586ef6be7b2` | Proposal-only lifecycle |

Stage 32N is not amended or restated as a substitute. Where this addendum is silent, Stage 32N controls. Any inconsistency is resolved in favor of the exact Stage 32N text and its existing conditional boundaries. No RV row, dependency, role, closure criterion, approval gate or blocker is altered.

## 2. Fixture manifest: proposed closed contract

### 2.1 Manifest envelope

The following is a normative *proposal for a future schema*, not an adopted schema or a populated fixture package. A future schema must freeze its own immutable schema identifier, semantic version and canonical digest before any fixture is accepted.

Each fixture record is proposed to contain exactly these required top-level fields:

| Field | Proposed type | Constraint |
|---|---|---|
| `fixture_id` | string | Unique within immutable suite version; closed registered namespace |
| `suite_id` | string | Exact suite identity and version |
| `schema_id` | string | Frozen manifest-schema identifier |
| `schema_version` | string | Semantic version; no floating aliases |
| `input_encoding` | enum | `utf8` only for JSON byte parser cases |
| `input_hex` | string | Lowercase even-length hexadecimal; exact bytes; no whitespace |
| `expected_outcome` | enum | `ACCEPT`, `REJECT`, or `QUARANTINE` |
| `expected_error_code` | enum or null | Required for REJECT; null for ACCEPT; QUARANTINE requires registered quarantine reason |
| `assertion_ids` | array of enum | Nonempty, unique, closed assertion registry |
| `pre_state_ref` | string or null | Required for stateful scenario fixtures |
| `event_sequence_ref` | string or null | Required for stateful scenario fixtures |
| `fault_schedule_ref` | string or null | Required for fault-injection scenario fixtures |
| `expected_post_state_ref` | string or null | Required for stateful scenario fixtures |
| `canonicalization_profile_ref` | string | Exact immutable parser/canonicalization profile |
| `source_requirement_refs` | array of strings | At least one stable requirement/finding reference |
| `fixture_digest` | string | SHA-256 over the defined canonical record bytes, excluding this field |

No additional properties are permitted in a frozen manifest version. Nullability is conditional, not discretionary. The canonical record encoding, key ordering, Unicode handling, number representation and digest preimage must be specified by the future schema owner before digests are generated. A digest over unspecified canonical bytes is invalid.

### 2.2 Closed proposed error-code registry

The following names are a proposed closed initial vocabulary. An adopting schema owner must freeze exact numeric/string wire values and version them; implementations must not invent aliases.

- `JSON_SYNTAX` — malformed JSON grammar.
- `INVALID_UTF8` — byte sequence is not valid UTF-8.
- `BOM_NOT_ALLOWED` — UTF-8 BOM present where profile prohibits it.
- `TRAILING_DATA` — non-whitespace bytes follow the single JSON value.
- `INVALID_ESCAPE` — malformed JSON escape.
- `INVALID_SURROGATE` — invalid/unpaired surrogate escape.
- `DUPLICATE_MEMBER` — duplicate decoded object member name, including escaped-equivalent names.
- `IDENTITY_NOT_NFC` — identity violates the declared normalization rule.
- `UNKNOWN_FIELD` — field not present in the frozen schema and not admitted by a registered extension.
- `TYPE_MISMATCH` — value does not satisfy the frozen field type.
- `NESTING_LIMIT` — configured maximum nesting depth exceeded.
- `RESOURCE_LIMIT` — configured byte/token/member/resource bound exceeded.
- `MANIFEST_SCHEMA` — fixture record violates its own frozen manifest schema.

The adopted registry must additionally define whether a parser error is returned as one primary code or an ordered set, deterministic precedence when multiple faults coexist, and stable location semantics (byte offset versus token/path). No error code may disclose secret values.

### 2.3 Closed assertion vocabulary

Proposed assertion IDs:

- `A_BYTES_EXACT`: decoded input bytes exactly equal `input_hex`.
- `A_PARSE_OUTCOME`: parser outcome equals `expected_outcome`.
- `A_ERROR_CODE`: returned stable error code equals expected code.
- `A_NO_PARTIAL_PERSISTENCE`: rejection creates no accepted record or side effect.
- `A_DUPLICATE_DECODED_NAME`: duplicate comparison occurs after JSON escape decoding.
- `A_NFC_POLICY`: identity normalization follows the frozen profile.
- `A_LIMIT_BOUNDARY`: at-limit and one-over-limit behavior matches frozen limits.
- `A_PRE_STATE_EXACT`: scenario begins from exact pre-state.
- `A_EVENT_ORDER_EXACT`: events are applied in declared order.
- `A_FAULT_POINT_EXACT`: fault is injected at the declared boundary.
- `A_POST_STATE_EXACT`: durable and externally visible post-state matches expected state.
- `A_NO_UNAUTHORIZED_EFFECT`: no prohibited action/visibility occurs.

A fixture cannot refer to an assertion ID outside the suite's immutable registry. Assertion definitions must be versioned and digest-bound to the suite.

### 2.4 Required byte-fixture coverage

The future fixture suite must publish exact lowercase hexadecimal input bytes and expected outcomes/error codes for each item below. This addendum does not invent byte vectors for cases whose exact source bytes were not available in the audited package.

| Fixture class | Minimum paired coverage | Required result |
|---|---|---|
| RAW-11 escaped duplicate | `{"id":"a","\\u0069d":"b"}` | REJECT / DUPLICATE_MEMBER |
| Plain duplicate | `{"id":"a","id":"b"}` | REJECT / DUPLICATE_MEMBER |
| Malformed syntax | Missing value, truncated object, invalid delimiter | REJECT / JSON_SYNTAX |
| Trailing data | Valid JSON followed by non-whitespace byte | REJECT / TRAILING_DATA |
| Invalid escape | Invalid escape letter and incomplete escape | REJECT / INVALID_ESCAPE |
| Surrogates | Valid high+low pair; lone high; lone low; reversed pair | Accept valid pair; reject invalid |
| UTF-8 | Valid non-ASCII; invalid continuation; overlong sequence | Accept valid; reject invalid |
| BOM | With and without leading UTF-8 BOM | Profile-defined deterministic result |
| NFC | Canonically equivalent composed/decomposed identity | Enforce frozen identity policy |
| Schema fields | Known valid field; unknown field; wrong type | Accept/reject per frozen schema |
| Duplicate nesting | Plain and escaped-equivalent duplicate at root and nested object | REJECT / DUPLICATE_MEMBER |
| Depth | Exact maximum and one level above | Accept boundary; reject over-limit |
| Resource | Exact byte/token/member limit and one above | Accept boundary; reject over-limit |

For every class, fixture publication must include the actual byte string, byte length, digest, parser profile, expected result, error code and assertion IDs. The table is a coverage checklist, not a substitute for those exact vectors.

## 3. Deterministic state-machine scenario record

Every stateful scenario must use the same complete record envelope:

1. immutable `scenario_id`, schema/version and digest;
2. exact initial durable state (all relevant records, generations, sequence values, idempotency entries and participant states);
3. ordered event list, each with unique event ID, payload digest, actor/authority identity and logical ordering key;
4. declared fault point and fault semantics (crash, timeout, response loss, partition, stale read, restart or restore);
5. expected durable state after each event/fault boundary;
6. expected externally visible state at each boundary;
7. expected retry/recovery action and idempotency identity;
8. explicit forbidden states and forbidden side effects;
9. terminal disposition: committed, denied, safely pending, or quarantined;
10. deterministic oracle and assertion IDs.

The scenario registry must be closed and versioned. A scenario with missing pre-state or post-state is a narrative test idea, not a deterministic fixture. A scenario may not assert eventual success where its expected terminal state is unknown; it must specify a safe pending/deny/quarantine state.

### 3.1 Required state-transition scenario families

- deny trigger while event ledger is unavailable;
- deny generation write succeeds but response is lost;
- deny authority quorum unavailable;
- consumer offline during generation advance, then restart;
- target receives stale generation and attempts commit;
- commit begins before deny and races with generation advance;
- duplicate event with same idempotency key and same payload;
- same idempotency key with different payload;
- ledger append durable but receipt lost;
- receipt replay with invalid signer/key version;
- restore from snapshot older than external anchor;
- coordinator crashes before prepare, during prepare, after durable COMMIT, and while acknowledgements are incomplete;
- participant crashes before prepare, after prepare, after COMMIT decision and before visibility publication;
- global reader attempts read while only a subset of participants have locally applied COMMIT;
- participant remains unavailable after durable COMMIT;
- external side-effect target cannot support atomic fencing comparison.

Each family requires exact state snapshots and fault schedules in a future fixture artifact; no such execution is authorized by this addendum.

## 4. Identity schema freeze and recursive registry artifact

### 4.1 Freeze prerequisites

Before registry generation, an authorized schema owner must identify and freeze:

- canonical source schema bytes and repository/object identity;
- schema semantic version and immutable digest;
- canonicalization and Unicode normalization profile;
- definitions of object, array, union, nullable, extension and reference traversal;
- recursive reference resolution and cycle handling;
- array path wildcard notation (one exact syntax, e.g. `/*`);
- treatment of map/dynamic keys and extension namespaces;
- identity-bearing field classification and type grammar;
- schema change compatibility and re-freeze rules.

Without these inputs, “exhaustive” cannot be asserted.

### 4.2 Proposed generated registry format

Each generated registry entry must contain exactly:

`path`, `schema_node_type`, `identity_class`, `identity_value_type`, `requiredness`, `cardinality`, `normalization`, `namespace`, `source_of_authority`, `sensitivity_class`, `lifecycle_binding`, `schema_digest`, `registry_generator_version`.

The path set must be generated recursively from the frozen schema. The comparison uses a deterministic canonical path notation, including one specified wildcard rule for arrays and explicit treatment of union branches. Duplicate canonical paths are an error. Unresolved references, unsupported schema constructs or unregistered extensions fail generation closed.

### 4.3 Bidirectional proof contract

Let S be the canonical set of all schema paths classified as identity-bearing by the frozen classification rules. Let R be the canonical set of all registry paths. Acceptance requires:

- `S − R = ∅` (no schema identity path omitted);
- `R − S = ∅` (no registry-only path);
- every path has exactly one compatible type/constraint record;
- every identity-bearing schema node has a declared classification or an explicit, schema-owner-approved non-identity reason;
- every extension path is bound to a registered extension version and digest;
- the source schema, generator, registry output and comparison report are all immutable-digest bound.

No source schema bytes, generated registry, generator, or equality report are created in this stage. Therefore no exhaustive inventory or proof is claimed.

## 5. Target-level fencing and deny linearization

### 5.1 Required target classes

Every operation must be classified before authorization into a closed target capability class:

- **F1 — Transactional fencing:** target can atomically compare the authoritative deny generation and commit the side effect in one serializable transaction/operation.
- **F2 — Durable conditional write:** target supports a durable conditional mutation whose predicate includes the current fencing generation and whose semantics are linearizable for that resource.
- **F3 — No atomic fencing:** target cannot enforce the current generation at its irreversible commit boundary.

F3 operations are unsupported while deny fencing is required. A preceding read of the generation followed by a later independent write is not fencing and must not be treated as F1/F2.

### 5.2 Required authority and ordering contract

A future design must choose one durable linearizable serialization authority for each scope. It must define the linearization point for (a) advancing the monotonic deny generation and (b) committing every protected side effect. The two operations must be ordered by the same serialization domain or by a formally proven atomic protocol spanning both domains.

Required invariant:

> If deny generation G+1 linearizes before protected commit C, C must fail unless it atomically proves it is authorized under G+1. If C linearizes first, the deny operation's result must account for C as already committed and must not claim that C was prevented.

The contract must define trigger durability, generation CAS, quorum/write durability, monotonicity, authority failover, split-brain exclusion, stale replica rejection, restore/rollback detection, and how an unknown acknowledgement is reconciled by stable request identity. If the authority is unavailable or its current generation cannot be proven at commit, protected operations fail closed.

### 5.3 Consumer/target coverage and acknowledgement

The inventory must enumerate every consumer, adapter, queue worker, scheduled job, participant, external target and irreversible side-effect path, with immutable identity, owner role, capability class, supported fencing primitive and coverage evidence. Unknown or unclassified paths are denied.

A target acknowledgement must be authenticated and bind at minimum: scope, generation, target identity, operation class, target state, request/trigger identity, authority identity, key version, result and durable timestamp/sequence. A timeout is not an acknowledgement. A missing, invalid or stale acknowledgement cannot count toward complete fencing.

`DENY_EFFECTIVE` is permitted only after the authoritative generation advance is durable and the defined required target coverage/fencing condition is satisfied. If policy distinguishes authority-denied from all-targets-fenced, both states and their allowed meaning must be separate; neither may imply that a non-fenceable F3 operation was safely fenced.

No target inventory, adapter proof, authority implementation or acknowledgement evidence is supplied here.

## 6. Ledger namespace, serialization, trust and recovery invariants

### 6.1 Composite uniqueness namespace

A future ledger design must freeze a composite uniqueness key with explicit fields for at least:

`tenant_or_owner_scope_id`, `ledger_id`, `stream_id`, `event_id`, `idempotency_key`.

The schema owner must decide whether event identity and idempotency uniqueness are separate constraints, and whether a global request identity spans streams. Key normalization, case sensitivity, maximum lengths, namespace allocation and collision behavior must be explicit. A same-key/same-canonical-payload retry returns the original logical result; same-key/different-payload is a hard conflict and cannot append a second effect.

### 6.2 Serialization invariant

Sequence allocation, uniqueness reservation, event append, idempotency result and authenticated receipt reference must commit atomically within one declared serialization domain. A future design must select and prove the isolation/consensus mechanism and define behavior for concurrent same-key requests, concurrent distinct-key requests, sequence allocation contention, deadlock/abort, failover and response loss.

A sequence value must never be reused after a durable commit. A client timeout cannot be interpreted as failure or success; the client must query by original stable request identity and reconcile the authoritative durable result.

### 6.3 Receipt trust and key lifecycle

A receipt must bind the composite namespace, event identity, canonical payload digest, sequence, result, authority/ledger identity, key identifier and key version. The adopted trust profile must specify approved signature/MAC algorithm, key custody, signer authorization, key activation/retirement/revocation, rotation overlap, compromise response, trusted time/freshness, verification policy and audit retention. Untrusted, expired, revoked, unknown-version or mismatched receipts are not accepted as proof.

No algorithm, key, signer, trust root or operational credential is selected by this addendum.

### 6.4 Restore/rollback anchor

Rollback detection requires an independently protected monotonic anchor outside the rollback domain of the ledger backup being checked. The future design must specify anchor ownership, write/ack durability, replication, restore procedure, correlated failure analysis, access separation, integrity protection and recovery if anchor and ledger disagree. If the anchor is unavailable or lower than the last trusted state, the ledger enters a non-writable quarantine/reconciliation state; it must not silently reset sequence or idempotency history.

### 6.5 Bounded idempotency and tombstone policy

Before adoption, the owner must approve a maximum retry/replay window, maximum offline queue age, restore horizon, legal retention floor, tombstone retention and compaction semantics. Idempotency records/tombstones must outlive every permitted retry, replay, delayed delivery and supported restore path. If those bounds are unknown or cannot be enforced, compaction that could re-enable a prior effect is prohibited. Retention expiry does not authorize reuse of an identity unless a separately approved namespace epoch makes reuse unambiguous.

## 7. Global multi-stream visibility barrier

### 7.1 Required visibility states

Participants may stage data in a private PREPARED state. A coordinator decision alone must not make individual participant records visible to ordinary readers or downstream consumers as a successful cross-stream transaction.

Proposed visibility states:

- `PREPARING`: private participant preparation only; no ordinary reader visibility.
- `DECIDED_COMMIT`: durable coordinator decision; still not globally visible.
- `APPLYING`: participants apply commit privately or in a non-publishable state; still not globally visible.
- `GLOBAL_COMMITTED`: all required participants have durably confirmed the same transaction ID, decision digest, participant-set digest and fencing generation; visibility barrier may publish.
- `DECIDED_ABORT`: durable abort; prepared state is discarded or retained privately for recovery.
- `QUARANTINED`: inconsistent, missing or unverifiable participant state; no global success visibility.

### 7.2 Reader contract

Every ordinary reader and downstream consumer must read through a global visibility authority/barrier that exposes only transactions in `GLOBAL_COMMITTED`. A participant's local committed bit is insufficient. Reads spanning streams must obtain a coherent snapshot/version at or after the global publication point and must exclude all PREPARING, DECIDED_COMMIT, APPLYING and QUARANTINED transactions.

If any participant is unavailable, the transaction remains not globally visible. The system may sacrifice availability to preserve consistency. A participant must not bypass the barrier via direct table, cache, search index, event subscription, export, reporting or replica access; all read paths require explicit inventory and enforcement.

### 7.3 Coordinator, participants and revocation serialization

The protocol must specify a durable coordinator decision log with immutable transaction ID, participant-set digest, epoch/fencing token, decision digest and monotonically ordered decision sequence. Coordinator failover must use a new fenced epoch; stale coordinators and stale participant messages are rejected.

The deny-generation authority and coordinator commit decision must share one atomic serialization authority or a formally proven transaction protocol. A participant may publish only after verifying the final decision, current fencing generation, exact participant-set membership and all required durable acknowledgements. Unknown status is pending/quarantined, never inferred committed.

Irreversible external effects are withheld until GLOBAL_COMMITTED and must themselves use F1/F2 fencing. F3 external effects remain unsupported. If an external effect cannot be atomically coupled to global commit, the design must define a separately approved outbox/saga contract with idempotent target semantics, compensation limits and explicit non-atomic disclosure; it may not be represented as atomic multi-stream commit.

### 7.4 Required proof obligations

Before adoption, provide:
- complete participant and reader-path inventory;
- global visibility authority schema and publication linearization point;
- proof that no participant-local state is reader-visible before GLOBAL_COMMITTED;
- crash/restart/failover recovery table for every coordinator/participant boundary;
- stale epoch and stale generation rejection proof;
- coherent snapshot/read semantics across all streams;
- treatment of unavailable or permanently lost participant after DECIDED_COMMIT;
- irreversible side-effect capability inventory and F3 exclusions;
- independently reviewed consistency and recovery evidence.

This addendum does not establish that any current Jerry service or database can satisfy these requirements.

## 8. Acceptance matrix and open findings

| Stage 33S finding | Addendum response | Evidence still required | Status |
|---|---|---|---|
| 33S-F01 HIGH | Closed proposed manifest/error/assertion vocabulary and exact coverage requirements | Frozen schema, all exact byte fixtures, deterministic state records, parser conformance evidence | OPEN |
| 33S-F02 HIGH | Freeze prerequisites, recursive registry output and bidirectional set equality contract | Source schema bytes/digest, generator, complete path registry and equality report | OPEN |
| 33S-F03 CRITICAL | F1/F2/F3 target classes and deny/commit ordering invariant | Chosen authority, complete target inventory, atomic adapter proof and failure/recovery evidence | OPEN |
| 33S-F04 HIGH | Composite namespace, serialization, receipt trust, rollback anchor and bounded retention contract | Approved key/algorithm policy, isolation proof, external anchor design and crash/retry evidence | OPEN |
| 33S-F05 CRITICAL | Global visibility states and reader barrier | Complete read-path inventory, barrier implementation/proof, coordinator/participant recovery and atomic revocation ordering | OPEN |

The addendum sharpens design obligations but does not close or downgrade any finding. Stage 33Q-F01–F05 and Stage 33S-F01–F05 remain open pending independent audit and separately authorized evidence.

## 9. Preservation and governance status

- Stage 32N remains controlling and unchanged; RV-01–RV-22 and exact row-level closure criteria remain as written there.
- Stage 32N's RV-19 full RV-02–RV-16 dependency and RV-04/RV-11/RV-17/RV-22 conditional treatment are not modified.
- Stage 22 RV rows, 14 B nodes, 18 canonical U evidence IDs, nine A-U nodes, 11 P gates and four proposed ACT nodes retain their controlling inventories; U-ALL-02A/B remain sub-records, not new canonical IDs.
- Stage 33J's ten universal dimensions remain required at documentary mapping level.
- Stage 33A remains proposal-only; no evidence lifecycle transition is adopted.
- B-01–B-14 remain OUTSTANDING.
- All 18 canonical U-* evidence IDs remain OPEN.
- A-U-01–A-U-07 remain OPEN; A-U-08/A-U-09 remain NOT AUTHORIZED.
- P0 remains NOT SATISFIED; P9/B-14 disposable-test authorization remains NOT GRANTED.
- 30L A-01 remains NOT PREPARED; 30L A-04 remains BLOCKED — F02 OPEN.
- 30N remains FAIL / NO-GO.
- T-01–T-10 remain blank.
- No reviewer is appointed; no evidence is accepted; no finding is closed; no access or authority is granted.

## 10. Non-execution and next stage

This is a documentary specification addendum only. No code, parser, fixture runner, project test, script, build, query, database, service, runtime, credential, production system or external target was executed or changed. No evidence was acquired, reviewer appointed, approval issued, implementation performed, CI/database change, migration, merge or deployment authorized. Preserve the `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`; never weaken, bypass or repurpose it.

Recommended next stage: **Stage 2AZ.3.33U — Independent Stage 33T Corrective Addendum Acceptance Audit**, documentary-only, with explicit inspection of manifest closure, state-vector completeness, target fencing linearization, ledger invariants and global read visibility. No execution authority.

**STAGE 2AZ.3.33T COMPLETE — DOCUMENTARY ADDENDUM PUBLISHED; ALL FIVE STAGE 33S FINDINGS REMAIN OPEN; STAGE 32N CONTROLS; NO AUTHORITY OR EXECUTION PERMISSION CREATED; 30N FAIL / NO-GO PRESERVED.**
