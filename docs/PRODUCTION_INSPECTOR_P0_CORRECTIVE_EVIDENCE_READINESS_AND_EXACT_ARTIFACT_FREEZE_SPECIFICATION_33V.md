# Stage 2AZ.3.33V — Corrective Evidence-Readiness and Exact Artifact Freeze Specification

**Disposition: DOCUMENTARY SPECIFICATION ONLY — NOT ADOPTED, NOT A DECISION RECORD, NOT AN EVIDENCE PACKAGE, NOT IMPLEMENTED AND NOT OPERATIONAL.** This stage defines the minimum structure and freeze controls for a future evidence-readiness package addressing Stage 33U-F01–F05. It does not populate missing source bytes, choose unresolved technical policies, generate artifacts, accept evidence, close findings or grant authority. Stage 32N remains the sole controlling dependency/accountability/closure matrix.

## 1. Immutable baseline, precedence and scope

Prepared against repository snapshot `f770775d4460f044732841f162d531969b00046e`, branch `work/wp-01-owner-isolation-stage-2ae`.

| Input | Immutable blob | Role |
|---|---|---|
| Stage 33U independent audit | `c2132eb2aed08dd0ae5daba222b724426e8bfd40` | Five residual findings and acceptance gaps |
| Stage 33T corrective addendum | `5f86bcd61b66919d4b05a8e4ab9b894e15afff43` | Proposed technical contracts under audit |
| Stage 32N controlling matrix | `6fad5932663e1608a9304f1f6868f191e3e93225` | Sole controlling dependencies and closure criteria |
| Traceability before Stage 33V | `34fc48351bb4ea6eeb73c52ca3a5d401594c994b` | Prior-stage history |

Stage 32N must remain byte-for-byte unchanged. Stage 33V is subordinate to it and cannot amend RV-01–RV-22, their dependencies, closure criteria, conditional boundaries, roles or authority. If any proposed template conflicts with Stage 32N, Stage 32N controls.

Purpose: specify what a future immutable readiness package would have to contain before a separate competent authority could consider any later request for implementation or evidence collection. This stage itself authorizes neither.

## 2. Package-level freeze model

A future package must be assembled from explicit, independently versioned artifacts. A package is not frozen merely because a directory, checklist, draft or commit exists.

### 2.1 Required package manifest envelope

A future package manifest must contain exactly the following top-level fields; its schema, canonical serialization and digest algorithm must be separately frozen before use:

| Field | Required content |
|---|---|
| `package_id` | Immutable unique package identifier |
| `package_version` | Immutable semantic version; no floating alias |
| `package_schema_id` | Exact manifest schema identifier/version/digest |
| `source_snapshot` | Repository, commit, branch context and source artifact blob IDs |
| `controlling_matrix` | Stage 32N path, blob SHA and explicit precedence statement |
| `artifact_inventory` | Complete ordered list of artifact records |
| `finding_crosswalk` | Mapping to 33U-F01–F05 and controlling Stage32N rows |
| `decision_register` | Decision IDs, status and immutable references; unresolved values remain unresolved |
| `exclusion_register` | Missing, unavailable, out-of-scope and prohibited material |
| `review_requirements` | Required verifier role, independence and review criteria; no person appointed |
| `freeze_record` | Freeze authority role, decision reference, time source, signature reference and digest |
| `package_digest` | Digest over precisely defined canonical manifest bytes excluding this field |

No additional properties are permitted after schema freeze. Exact field types, encoding, canonicalization, signature profile and digest preimage remain **UNDECIDED** until approved through a separate version-bound decision. No package digest can be considered valid before those rules are frozen.

### 2.2 Artifact record envelope

Each inventory record must bind:
- immutable `artifact_id`, artifact class and version;
- exact repository path or protected immutable storage reference;
- source commit/blob or independently generated artifact provenance;
- media type, byte length and digest algorithm/value;
- producer role, generation method/tool version and source inputs;
- applicable finding, requirement and Stage32N row references;
- status from a closed, versioned status vocabulary;
- sensitivity/classification and handling restriction;
- verification method, verifier role, result and limitations;
- supersession/replacement relationship, if any.

A path, filename, label, screenshot or prose assertion is not a substitute for immutable bytes and a verified digest. Missing artifacts must be recorded as MISSING/NOT_SUPPLIED, never represented by a placeholder digest.

### 2.3 Freeze states

Use a separately versioned closed status vocabulary. The minimum semantic distinctions are:
- `DRAFT`: mutable working material, not evidence.
- `READY_FOR_FREEZE_REVIEW`: package assembled, not frozen.
- `FROZEN_PENDING_INDEPENDENT_VERIFICATION`: immutable candidate snapshot exists, verification pending.
- `VERIFIED_INTEGRITY_ONLY`: byte identity/provenance checks completed; no technical sufficiency implied.
- `ACCEPTED_FOR_DEFINED_PURPOSE`: only when a competent authority records the exact limited purpose and scope.
- `REJECTED`, `SUPERSEDED`, `WITHDRAWN`, `QUARANTINED`: retained with reason and lineage.

No status transition is automatic. A hash proves byte identity relative to a reference; it does not prove correctness, completeness, security, runtime behavior or acceptance.

## 3. Exact artifact register required for 33U-F01 — fixtures and state vectors

### 3.1 Frozen manifest schema deliverables

Required future artifacts:
1. machine-readable manifest schema bytes (JSON Schema or an explicitly selected equivalent);
2. immutable schema ID, semantic version, canonicalization profile and digest;
3. exact field types, required/conditional fields, nullability and no-additional-properties rules;
4. closed error-code and assertion-ID registries with stable wire values and versioning;
5. deterministic error precedence and error-location semantics;
6. canonical record encoding and digest preimage definition;
7. schema self-validation positive and negative fixtures.

No schema bytes, IDs, versions, wire values or digest are invented by Stage 33V.

### 3.2 Parser fixture inventory

The future inventory must have a unique case for each boundary, including at minimum:
- valid minimal object and valid known-field control;
- unknown field and explicitly registered extension control;
- top-level and nested duplicate literal member names;
- escaped-equivalent duplicate names, including RAW-11;
- malformed JSON grammar and truncated input;
- trailing non-whitespace bytes;
- invalid escape and invalid UTF-8;
- prohibited BOM;
- valid surrogate pair, lone high surrogate and lone low surrogate;
- identity normalization/NFC positive and negative cases;
- depth exactly at limit and one beyond;
- byte, token, member-count, string-length and numeric-range boundaries at limit and one beyond;
- duplicate manifest keys, invalid hex, odd-length hex and contradictory conditional fields;
- rejection/quarantine cases proving no partial persistence or externally visible side effect.

Each case must contain exact input bytes as lowercase hex, byte length, expected outcome, exact error code or null, assertion IDs, source requirement references and digest over frozen canonical record bytes. The fixture package must include both positive and negative controls for each declared policy. A coverage checklist is not a substitute for populated vectors.

### 3.3 Deterministic state-scenario package

Every stateful scenario must supply immutable, machine-readable:
- scenario ID and version;
- exact initial state snapshot and schema version;
- ordered event list, each with stable identity and exact payload digest;
- fault schedule with named boundary, injection condition and expected delivery semantics;
- expected durable state after each relevant transition;
- expected externally visible state after each transition;
- expected authority/ledger/participant/reader observations;
- recovery action and expected terminal state;
- prohibited side effects and explicit no-partial-persistence assertion.

Required scenario families include concurrent same-key/same-payload, same-key/different-payload, concurrent distinct requests, response loss after durable commit, coordinator crash before/after decision, participant crash before/after prepare and apply, stale generation, deny racing commit, duplicate/reordered delivery, restore from stale backup, unavailable rollback anchor, lost participant after commit decision, reader during partial participant apply, stale cache/replica/index, and external side-effect timeout/unknown acknowledgement.

No expected state may be inferred from a narrative. Exact snapshots and transition tables must be populated from an approved model before any separately authorized test proposal.

## 4. Exact artifact register required for 33U-F02 — schema and identity registry

Required future freeze package:
1. canonical source schema bytes and immutable source schema ID/version/digest;
2. selected schema grammar and canonicalization rules;
3. explicit rules for references/cycles, unions, arrays, maps/dynamic keys, nullable fields, extensions and unknown fields;
4. generator source/version/build provenance and deterministic invocation specification;
5. generated complete recursive path inventory;
6. type/identity classification for every path;
7. extension registry and approved non-identity rationale records;
8. duplicate/collision report;
9. bidirectional equality report proving source-path set minus registry set is empty and registry set minus source-path set is empty;
10. independently reproducible digest-bound generation report.

The package must identify source schema and registry bytes, not merely assert that a generator is exhaustive. Until source schema bytes exist, the registry remains NOT GENERATED. No schema is fabricated here.

## 5. Exact artifact register required for 33U-F03 — authority, fencing and target inventory

### 5.1 Authority decision record

A future owner/competent technical decision must record, without ambiguity:
- selected serialization authority and exact version/configuration;
- consistency, quorum and durability acknowledgement semantics;
- linearization point for generation advance and protected commit;
- leader election, failover, split-brain and stale-leader rejection;
- monotonic epoch/generation rules and restore/rollback behavior;
- outage and unknown-ack behavior;
- authority compromise, recovery and audit requirements;
- independent evidence and reviewer criteria.

No authority technology or protocol is selected by this stage.

### 5.2 Target/operation inventory schema

Every effect-capable path must be inventoried, including internal services, database writes, queues, schedulers, browser actions, external APIs, caches, exports and irreversible actions. Each record must include stable target and operation IDs, owner role, data/resource scope, effect classification, target transaction boundary, supported fencing primitive, authority generation source, acknowledgement semantics, idempotency behavior, recovery behavior, and evidence reference.

Capability values must be a closed versioned enum:
- F1: final fencing comparison and effect are atomic in one proven transaction boundary.
- F2: durable conditional mutation is demonstrably linearizable against the authoritative generation for that exact resource.
- F3: target cannot enforce the required atomic/linearizable fence and is unsupported for protected effects.

Unknown, unlisted or unproven operations are DENIED/UNSUPPORTED. A pre-read followed by a separate effect is not a fence. No target is assigned F1/F2 by assumption.

### 5.3 Coverage and acknowledgement artifacts

Required: complete source-to-target inventory reconciliation; authenticated target acknowledgement schema; stale/missing/invalid acknowledgement cases; generation advance/commit race model; crash/failover/recovery records; and proof that the declared coverage set is exhaustive. Timeout is UNKNOWN, never success. `DENY_EFFECTIVE` and `ALL_TARGETS_FENCED` remain distinct states unless an approved specification proves their equivalence.

## 6. Exact artifact register required for 33U-F04 — ledger, trust and rollback

Required decision and evidence records:
1. separate definitions for event identity uniqueness and idempotency identity uniqueness;
2. exact composite-key field order, encoding, normalization, case rules, maximum lengths, namespace allocation and collision response;
3. decision whether request identity is global or stream-scoped;
4. serialization/isolation or consensus choice, with concurrency and failover proof;
5. atomicity contract for sequence allocation, uniqueness reservation, append, idempotency result and receipt reference;
6. receipt schema binding namespace, event, payload digest, sequence, result, authority and key version;
7. approved signature/MAC algorithm and exact profile, signer authorization and key custody;
8. key activation, rotation, retirement, revocation and compromise response;
9. trusted-time/freshness source and verification semantics;
10. independent rollback-anchor ownership, durability, anti-rollback and correlated-failure analysis;
11. restore/reconciliation procedure for anchor-ledger disagreement;
12. approved maximum retry, offline queue, replay, restore and tombstone retention horizons;
13. compaction and namespace-epoch rules proving no prior effect can be re-enabled;
14. complete crash/unknown-ack/retry/restore state table.

Unknown cryptographic profile, key material, time assumptions, retention values or isolation guarantees must be recorded as UNDECIDED/BLOCKED. No values or algorithms are chosen here.

## 7. Exact artifact register required for 33U-F05 — global visibility and readers

Required future package:
- global visibility authority schema and immutable version;
- exact publication linearization point and atomic publication operation;
- coordinator and participant log schemas, transaction ID, decision digest, participant-set digest and generation binding;
- participant state/recovery table for prepare, decision, apply, acknowledgement and quarantine;
- complete reader/downstream inventory covering direct tables, APIs, caches, replicas, search/indexing, exports, analytics/reporting, event subscriptions, notifications and external consumers;
- per-reader enforcement record proving barrier use and coherent snapshot/version semantics;
- bypass-path negative model and evidence;
- unavailable/permanently lost participant handling after DECIDED_COMMIT;
- deny-generation versus coordinator-decision serialization proof;
- irreversible side-effect inventory and F3 exclusions;
- separate outbox/saga contract, if proposed, explicitly marked non-atomic and separately approved.

Every reader must return either a coherent pre-transaction view or a coherent globally committed view. It must never expose a participant-local partial success. If the barrier cannot be checked or snapshot consistency cannot be established, the reader fails closed or returns an explicitly non-authoritative unavailable result. No current Jerry reader is asserted to implement this contract.

## 8. Decision register and separation of roles

Every unresolved design choice must have a decision record containing:
- decision ID, question and affected finding/requirement;
- alternatives considered and objective comparison criteria;
- accountable authority role (not a named person);
- technical proposer and independent reviewer roles;
- risk, failure mode, residual risk and rejected alternatives;
- exact decision, scope, exclusions, conditions and expiry/revocation;
- immutable source references, signatures and trusted-time proof;
- status: UNDECIDED, PROPOSED, BLOCKED, APPROVED_FOR_DEFINED_SCOPE or REJECTED.

A proposal is not approval. A technical recommendation is not an owner decision. A reviewer cannot approve their own work or appoint themselves. No individual is named or appointed. Stage 32N's RV-01–RV-22 prerequisites remain mandatory.

## 9. Crosswalk: readiness artifacts to Stage 33U findings

| Finding | Required frozen package components | Minimum readiness exit condition | Current status |
|---|---|---|---|
| 33U-F01 | Schema, registries, exact byte fixtures, state vectors | All required artifacts populated, digest-bound and independently checked for completeness | OPEN |
| 33U-F02 | Frozen source schema, generator, path registry, equality report | Bidirectional equality and reproducibility independently verified | OPEN |
| 33U-F03 | Authority decision, complete target inventory, adapter contracts, race/recovery evidence | Every protected operation classified; F1/F2 proof accepted or operation excluded | OPEN |
| 33U-F04 | Key schema, serialization proof, receipt trust, anchor and retention decisions | Uniqueness, atomicity, trust and rollback/replay horizon demonstrably complete | OPEN |
| 33U-F05 | Visibility authority, participant protocol, reader inventory, snapshot and recovery evidence | Every reader gated; no partial visibility; publication and recovery proof accepted | OPEN |

A readiness exit condition is not a finding closure. Finding closure remains governed exclusively by Stage 32N and competent future decisions.

## 10. Freeze and verification procedure (future, not authorized now)

If a separate authority later authorizes package preparation, the controlled process must:
1. identify exact source snapshot and verify all immutable source references;
2. populate the package manifest and complete artifact inventory;
3. record missing and excluded items explicitly;
4. validate schema and canonicalization using separately approved means;
5. calculate byte lengths/digests over the frozen canonical bytes;
6. create a read-only immutable candidate snapshot;
7. independently re-fetch every artifact and recompute/compare integrity;
8. verify crosswalk completeness and all five finding coverage matrices;
9. record discrepancies, omissions and limitations without silent correction;
10. obtain separate competent decisions for integrity verification and any technical acceptance;
11. preserve superseded versions and full lineage; never overwrite a frozen artifact;
12. issue a new package version for any change, with an explicit diff and renewed verification.

This is a future control specification, not an instruction to execute the procedure. No freeze, artifact generation or verification run is authorized by Stage 33V.

## 11. Governance preservation and non-execution boundary

- Stage 32N remains the sole controlling matrix and is not modified.
- Stage 33J remains documentary universal-scope mapping only.
- Stage 33A remains proposal-only.
- Stage 33S-F01–F05 and 33U-F01–F05 remain OPEN; this specification closes none.
- B-01–B-14 remain OUTSTANDING.
- All 18 canonical U-* records remain OPEN.
- A-U-01–A-U-07 remain OPEN; A-U-08/A-U-09 remain NOT AUTHORIZED.
- P0 remains NOT SATISFIED; P9/B-14 remains NOT GRANTED.
- 30L A-01 remains NOT PREPARED; 30L A-04 remains BLOCKED — F02 OPEN.
- 30N remains FAIL / NO-GO.
- T-01–T-10 remain blank.
- No reviewer is appointed; no evidence is accepted; no access, test, implementation or production authority is granted.

No code, parser, fixture runner, test, script, build, query, database, service, runtime, credential, production system or external target was executed or changed. No evidence was acquired, no decision adopted, no reviewer appointed, no implementation performed, and no CI/database change, migration, merge or deployment authorized. Preserve the `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`; never weaken, bypass or repurpose it.

## 12. Next stage

Recommended next stage: **Stage 2AZ.3.33W — Independent Stage 33V Evidence-Readiness Specification Completeness Audit**. It should audit the closed artifact inventory, missing-vs-approved distinction, five-finding crosswalk, package freeze semantics, authority/role separation, Stage32N precedence and non-execution boundary. It must not create the package, populate technical decisions, acquire evidence or authorize testing.

**STAGE 2AZ.3.33V COMPLETE — DOCUMENTARY EVIDENCE-READINESS SPECIFICATION PUBLISHED; NO PACKAGE FROZEN; NO TECHNICAL DECISION ADOPTED; 33U-F01–F05 REMAIN OPEN; STAGE 32N CONTROLS; NO AUTHORITY OR EXECUTION PERMISSION CREATED; 30N FAIL / NO-GO PRESERVED.**
