# Stage 2AZ.3.33X — Corrective Specification for Closed Artifact Schemas, Exact Stage32N Crosswalk, Deterministic Inventory, Freeze-State Transitions and Role/Authority Separation

**Disposition: CORRECTIVE DOCUMENTARY SPECIFICATION COMPLETE; NOT ADOPTED; NOT A DECISION RECORD; NOT AN EVIDENCE PACKAGE; NOT IMPLEMENTED OR OPERATIONAL.** This specification defines the required contract, registers, mapping rules, lifecycle and role boundaries needed to address Stage 33W-F01–F05. It does not select cryptographic algorithms, canonical serialization, trust roots, storage/consensus technology, retention values or other reserved technical policy; does not populate evidence records; does not appoint people; does not close findings; and grants no test, implementation, evidence-acquisition, access or production authority.

## 1. Immutable baseline, source reconciliation and precedence

Prepared on branch `work/wp-01-owner-isolation-stage-2ae` from immutable source commit `88db0519dd39dfde412de2843f1bd90fcdaaa241`.

| Source | Immutable identifier | Purpose |
|---|---|---|
| Stage 33W independent audit | blob `b4412870f5818a9a2b17695b09f382235de57ba3` | Five corrective findings and audit disposition |
| Stage 33V evidence-readiness specification | blob `400347b44666e0c3f39f4c2e84169b76726b7e3d` | Subject package model and five finding artifact registers |
| Stage 33U independent audit | blob `c2132eb2aed08dd0ae5daba222b724426e8bfd40` | Five underlying residual findings |
| Stage 33T corrective addendum | blob `5f86bcd61b66919d4b05a8e4ab9b894e15afff43` | Prior proposed fixture/state/fencing/ledger/visibility contracts |
| Stage 32N controlling matrix | blob `6fad5932663e1608a9304f1f6868f191e3e93225` | Sole controlling RV-01–RV-22 dependencies, role accountability and closure criteria |
| Stage 33J | blob `df4acfe2ee289caa0e6aee7bd3662551fd0eca5a` | Documentary universal-scope/schema proposal only |
| Stage 33A | blob `7de687ed3451efe243673a23206b2586ef6be7b2` | Proposal-only lifecycle/graph model |
| Pre-stage traceability | blob `d93f847811ca981a153bc9e061c40a09cf06ce5e` | Existing stage history before this addition |

Stage 32N is the sole controlling matrix and remains byte-for-byte unchanged. This document is subordinate to Stage 32N. It cannot amend, relax, reinterpret or replace any RV row, prerequisite, closure criterion, blocker, approval node, gate, conditional boundary or authority rule. Where this specification is more detailed, its detail is a proposed package-control mechanism only; Stage 32N controls any conflict.

Stage 33J remains documentary proposal only. Stage 33A remains proposal-only. Neither is adopted by this document.

## 2. Contract vocabulary and conformance principles

The following words are used in their ordinary normative sense: **MUST** and **MUST NOT** express a required package-contract property; **SHOULD** and **SHOULD NOT** express a strong recommendation subject to a recorded rationale; **MAY** expresses an optional property. These words do not create authority to execute the described future process.

Every schema, register, artifact, decision and lifecycle record is version-bound. A consumer MUST know the exact schema identifier, schema version and immutable schema digest under which a record is interpreted. A floating label such as `latest`, an unversioned filename or a branch name alone is not a version binding.

The package MUST preserve the distinctions below:

1. **Specification** means a requirement or schema is described. It is not a submitted artifact.
2. **Submission** means immutable bytes have been received and registered. It is not provenance verification or acceptance.
3. **Integrity verification** means bytes and their recorded identity/provenance references have been checked under an approved method. It does not establish technical correctness or sufficiency.
4. **Technical review** means a competent reviewer assessed evidence against an approved criterion and scope. It is not the separate approval or closure decision.
5. **Approval** and **finding closure** are separate competent-authority decisions under Stage 32N.
6. **Authorization** is a separate permission for a specific action and scope. Neither a specification, integrity result, review report nor approval automatically grants it.

Unknown, ambiguous, unavailable, stale, incomplete, contradictory or unverifiable data MUST remain explicitly unresolved; it MUST NOT be converted to PASS, ACCEPTED, NOT_APPLICABLE or an implicit default.

## 3. 33W-F01 correction — closed schema deliverables and version binding

### 3.1 Required schema package

Before any future package can be validated, its controlled schema bundle MUST contain all of the following independently identifiable deliverables:

| Schema ID family (reserved naming pattern; not an assigned ID) | Required schema artifact | Minimum contract |
|---|---|---|
| MANIFEST | Package manifest schema | Closed top-level object, exact properties, types, requiredness, nullability, constraints and no undeclared properties |
| ARTIFACT | Artifact-record schema | Closed record object and exact property/type/constraint definitions |
| INVENTORY | Inventory and disposition schema | Closed record types for every inventory disposition and deterministic ordering contract |
| CROSSWALK | Finding-to-artifact-to-governance mapping schema | Typed references, controlled relationship types and completeness constraints |
| DECISION | Decision and authority record schema | Typed decision status, authority role, scope, rationale, evidence references and signature/time references |
| FREEZE | Freeze event and transition schema | Versioned states, transition event, preconditions, authority role, evidence refs and package-version relationship |
| REVIEW | Review and verification result schema | Criterion result, reviewer role, independence record reference, scope, limitations and disposition |
| VOCABULARY | Controlled enum registry | Exact, versioned wire values and lifecycle/version compatibility rules |

The schema bundle itself MUST have a schema-bundle manifest that identifies every schema by immutable identifier, semantic version, exact byte length and digest reference. The schema-bundle manifest is itself governed by an externally approved schema/version binding. No self-referential digest construction is permitted: the exact digest preimage and detached-signature arrangement must be fixed by a future competent decision.

### 3.2 Manifest field contract

The package manifest retains the exact twelve top-level fields already enumerated in Stage 33V. This specification adds type obligations without selecting a wire encoding or canonicalization profile:

| Field | Required logical type | Required constraints |
|---|---|---|
| `package_id` | string | Non-empty immutable identifier; uniqueness namespace and syntax remain reserved for decision |
| `package_version` | string | Immutable version; comparison/grammar policy must be approved; no floating alias |
| `package_schema_id` | object | Exact schema identifier, version and schema digest reference |
| `source_snapshot` | object | Repository identity, immutable commit, branch context as descriptive metadata, and source artifact references |
| `controlling_matrix` | object | Exact Stage32N path, blob digest and explicit precedence assertion |
| `artifact_inventory` | array of artifact-record references | Ordered, unique, complete against the applicable inventory profile |
| `finding_crosswalk` | array of typed mapping records | Exact Stage33U/33W finding, artifact ID and Stage32N mapping references |
| `decision_register` | array of decision-record references | Every unresolved decision represented explicitly; no inferred approval |
| `exclusion_register` | array of exclusion/disposition records | Missing, unavailable, conditional, excluded, prohibited and superseded material accounted for |
| `review_requirements` | array of review-requirement records | Role, independence, criteria and scope requirements; no person appointment |
| `freeze_record` | object or explicit pre-freeze null, as schema permits | Exact freeze event reference, authority role, trusted-time/signature references and candidate package version |
| `package_digest` | digest-reference object or explicitly excluded digest slot | Digest algorithm/profile identifier and value only after approved digest rules exist |

The logical type table is not a JSON Schema document and is not sufficient to validate package bytes. The eventual machine-readable schema MUST additionally state exact string grammars, maximum lengths, integer ranges, array uniqueness rules, object requiredness, nullability, conditional constraints, reference resolution, unknown-property rejection, Unicode policy and error precedence. These details MUST be frozen in the schema bundle before any candidate record is interpreted.

No technical algorithm, key, encoding, normalization form, maximum length, signature scheme, digest algorithm or canonicalization profile is selected here.

### 3.3 Artifact-record closed envelope

Every artifact record MUST be a closed object with the following logical members. An omitted member is not equivalent to null; null is permitted only where the frozen schema explicitly allows it.

- `artifact_id`: stable unique identifier within the controlled inventory namespace.
- `artifact_class`: controlled class value and vocabulary version.
- `artifact_version`: immutable version within that artifact identity.
- `schema_ref`: exact artifact-record schema identifier/version/digest.
- `location_ref`: immutable repository path or protected immutable-storage reference; never a mutable branch-only pointer.
- `source_ref`: source commit/blob or independently generated artifact provenance.
- `media_type`, `byte_length`, and `digest_ref`: exact media metadata and digest reference; no placeholder digest.
- `producer_role`, `generation_method_ref`, `tool_version_ref`, and `input_refs`: production lineage, without treating a role label as a named appointment.
- `finding_refs`, `requirement_refs`, and `stage32n_refs`: explicit applicability links.
- `inventory_disposition`: one value from the closed inventory-disposition vocabulary.
- `evidence_state`: one value from the separately versioned evidence-state vocabulary.
- `classification_ref` and `handling_constraints`: sensitivity and handling controls.
- `verification_records`: zero or more typed integrity/provenance/technical-review records, each with purpose clearly distinguished.
- `supersedes_refs` and `superseded_by_refs`: immutable lineage links where applicable.
- `decision_refs`: exact competent decision references, if any; absence is not approval.

The schema MUST reject duplicate artifact IDs within the same package version, unresolved references, conflicting versions for one inventory slot, unrecognized enum values, undeclared properties and invalid state/disposition combinations. A file path, screenshot, filename, narrative claim or digest string without the referenced bytes is not an artifact.

### 3.4 Version binding and validation order

Every schema-dependent record MUST carry or be unambiguously bound to:
1. schema family;
2. schema identifier;
3. schema semantic version;
4. exact schema-byte digest reference;
5. vocabulary bundle identifier/version/digest;
6. package version;
7. source snapshot identifier.

The future validator MUST reject a record if any binding is absent, ambiguous, mismatched, revoked or unavailable. A schema change creates a new immutable schema version and requires explicit compatibility and migration analysis; it MUST NOT reinterpret already frozen bytes silently. A package assembled under a new schema version is a new package version with new digests and a documented supersession relationship.

### 3.5 Error and assertion registries

The schema bundle MUST contain closed, versioned registries for:
- parse/encoding errors;
- schema/field/type/constraint errors;
- reference and identity errors;
- inventory completeness/order errors;
- provenance/integrity errors;
- state-transition/precondition errors;
- authority/role/independence errors;
- crosswalk reconciliation errors.

Each registry entry MUST bind a stable machine value, human meaning, applicable schema/vocabulary version, deterministic precedence class, location semantics and expected fail-closed disposition. Assertion IDs MUST be stable, unique and version-bound. If multiple errors coexist, precedence MUST be deterministic and documented; the validator MUST NOT select a favorable result based on traversal order. The exact wire values and precedence ordering remain unassigned pending an approved schema decision.

## 4. 33W-F02 correction — exact Stage32N crosswalk

### 4.1 Crosswalk record contract

Each mapping record MUST identify all of the following, with no free-text substitute for a required controlled reference:

- source finding ID and finding version;
- exact artifact ID(s) and artifact role (direct evidence, supporting evidence, prerequisite record, or non-mapping);
- exact Stage32N RV row/component reference(s);
- exact canonical U-* reference(s), or the explicit value `NO_DIRECT_CANONICAL_U_MAPPING`;
- exact B-01–B-14 blocker reference(s), or explicit no-direct-mapping;
- exact A-U-01–A-U-09 approval node(s), or explicit no-direct-mapping;
- exact P0–P10 gate(s), or explicit no-direct-mapping;
- dependency direction and whether the relationship is direct, prerequisite, supporting or conditional;
- applicability rationale and any controlling condition;
- status inherited from the controlling record, never independently promoted by the crosswalk.

The package MUST support both directions: every artifact/finding maps to its controlling rows, and every applicable Stage32N row/U/B/A-U/P node in scope maps back to its required artifact or an explicit missing/conditional/not-applicable disposition. No crosswalk may create a new canonical U ID, blocker, approval, gate or RV closure criterion.

### 4.2 Exact mapping principles

Stage32N's canonical U-* inventory concerns the Inspector's F01 trust/revocation, F02 runtime/build/TLS and F03 SQL/privilege evidence. The later Stage33U/33V five-finding package adds specific package-readiness subjects, including fencing/ledger/global-visibility topics. Similar numbering MUST NOT be treated as proof that the later subject is identical to a canonical Stage32N domain.

In particular:
- Stage33U-F01 is a package-level fixture/state-vector subject. It has direct evidence relationships to the canonical F01 trust/revocation items only where the exact fixture or policy artifact is genuinely about those items. Generic parser/state-vector artifacts are supporting package evidence, not substitutes for U-F01 records.
- Stage33U-F02 schema/identity registry artifacts are not automatically equivalent to the Stage32N F02 runtime bill of materials or TLS evidence. A direct U-F02 mapping is permitted only for the exact runtime/build/connection-adapter/TLS artifacts named by Stage32N.
- Stage33U-F03 fencing/target-inventory artifacts are not equivalent to Stage32N's canonical U-F03 SQL registry and role/grant artifacts merely because both carry the label F03. The crosswalk MUST mark no direct U-F03 mapping for generic fencing records. Where an artifact specifically inventories SQL query paths or database role/privilege visibility, map only that scoped portion to the applicable U-F03 item.
- Stage33U-F04 ledger/trust/rollback artifacts have no new canonical U-F04 namespace in Stage32N. Map exact trust/runtime artifacts to relevant existing U-F01/U-F02 only when their content meets those definitions; otherwise mark supporting or no direct canonical U mapping.
- Stage33U-F05 global visibility/reader artifacts have no new canonical U-F05 namespace in Stage32N. Map database reader/query/privilege visibility evidence to applicable U-F03 records only where scope matches; general cross-stream visibility remains supporting evidence, not a substitute for U-F03 closure.

### 4.3 Five-finding exact crosswalk profile

| Stage33U / Stage33W subject | Direct Stage32N RV references | Canonical U-* references | Blockers | Approval nodes | Gates | Crosswalk qualification |
|---|---|---|---|---|---|---|
| F01 — parser fixtures, manifest/state vectors and lifecycle boundary | RV-10, RV-11, RV-12, RV-13, RV-15, RV-19, RV-17, RV-18, RV-20; RV-08/RV-09 for custody where evidence handling applies | U-F01-01–06 only for exact trust/revocation fixtures or policy artifacts; otherwise `NO_DIRECT_CANONICAL_U_MAPPING`; U-ALL-01/U-ALL-02 remain review/closure outputs, not parser fixtures | B-02/B-03 only for exact trust/revocation content; B-08/B-09 custody; B-10/B-12 activity/reviewer prerequisites; B-13 closure review | A-U-02/A-U-03 only for exact F01/runtime policy; A-U-06/A-U-07 only as later separate package/closure decisions | P2/P3 for applicable trust/revocation evidence; P6 custody; P8 authorized review activity; P10 review/closure | Generic parser contract is supporting package evidence; do not claim it satisfies U-F01 without exact content and acceptance |
| F02 — source schema, generator and recursive identity registry | RV-10, RV-11, RV-12, RV-13, RV-19, RV-17, RV-18, RV-20; RV-08/RV-09 custody | U-F02-01–04 only for the exact Node/driver/TLS/OpenSSL/OS/build/connection-adapter artifacts; otherwise `NO_DIRECT_CANONICAL_U_MAPPING`; U-ALL-01/U-ALL-02 remain consolidated outputs | B-04/B-05 for runtime/build only; B-08/B-09 custody; B-10/B-12 review prerequisites; B-13 closure | A-U-01/A-U-03 only for exact runtime/stack decisions; A-U-06/A-U-07 later | P1 for exact runtime/build; P6/P8/P10 as applicable | A domain/schema registry must not be relabeled as runtime BOM evidence |
| F03 — serialization authority, fencing and target/operation inventory | RV-01/RV-04 for authority/RACI; RV-10/RV-11/RV-12/RV-13/RV-19/RV-17/RV-18/RV-20 for package/evidence/review; RV-21 owner scope; RV-22 only for future no-go reconsideration | `NO_DIRECT_CANONICAL_U_MAPPING` for generic fencing/target inventory. U-F03-01/02 only for exact SQL registry/dependency/side-effect artifacts; U-F03-03–06 only for exact DBA role/grant/query-privilege/catalog-visibility artifacts | B-01 for owner governance; B-06/B-07 only for matching SQL/privilege scope; B-08/B-09 custody; B-10/B-12 review prerequisites; B-13 closure | A-U-04/A-U-05 only for matching SQL/privilege evidence; A-U-06/A-U-07 later | P0 for owner scope; P4/P5 only for matching SQL/privilege evidence; P6/P8/P10 as applicable | Fencing architecture is a distinct supporting control domain; no new U-F03 IDs or gate closure inferred |
| F04 — ledger namespace, receipt trust, rollback and retention | RV-10/RV-11/RV-12/RV-13/RV-15/RV-19/RV-17/RV-18/RV-20; RV-08/RV-09 custody; RV-21 if owner risk scope is implicated | `NO_DIRECT_CANONICAL_U_MAPPING` for ledger-specific requirements; exact certificate/revocation/runtime components may map to U-F01/U-F02 only when the artifact content satisfies those definitions; U-ALL-01/U-ALL-02 are review/closure outputs | B-02/B-03 only for exact trust/revocation; B-04/B-05 only for exact runtime/build; B-08/B-09 custody; B-10/B-12 review; B-13 closure | A-U-02/A-U-03 only for exact trust/runtime decisions; A-U-06/A-U-07 later | P1/P2/P3 only for matching runtime/trust evidence; P6/P8/P10 as applicable | No Stage32N U-F04 exists; ledger evidence remains supplemental unless Stage32N is separately and validly amended |
| F05 — global visibility, participants and reader inventory | RV-10/RV-11/RV-12/RV-13/RV-19/RV-17/RV-18/RV-20; RV-08/RV-09 custody; RV-04/RV-21 for role/governance boundaries where applicable | `NO_DIRECT_CANONICAL_U_MAPPING` for general cross-stream visibility. U-F03-01/02 only for exact SQL/query dependency evidence; U-F03-03–06 only for exact database privilege/catalog visibility evidence; U-ALL-01/U-ALL-02 remain later review/closure outputs | B-06/B-07 only for matching database query/privilege visibility; B-08/B-09 custody; B-10/B-12 review; B-13 closure | A-U-04/A-U-05 only for matching SQL/privilege scope; A-U-06/A-U-07 later | P4/P5 only for matching SQL/privilege scope; P6/P8/P10 as applicable | General multi-stream reader barrier is supplemental; it is not canonical Stage32N F03 closure |

This table is an explicit mapping profile, not a finding closure matrix. Exact row-component references inherit the Stage32N definitions and prerequisites. The full RV-19 prerequisite set remains RV-02 through RV-16 as defined by Stage32N, plus RV-21 and the exact applicable B/P prerequisites. RV-17 follows RV-19/U-ALL-01; RV-18 and RV-20 retain their Stage32N sequencing and distinct authority requirements. No summary row in this table reduces those requirements.

### 4.4 Stage32N canonical register reconciliation

The crosswalk schema MUST preserve all 18 canonical U IDs individually:

- U-F01-01, U-F01-02, U-F01-03, U-F01-04, U-F01-05, U-F01-06.
- U-F02-01, U-F02-02, U-F02-03, U-F02-04.
- U-F03-01, U-F03-02, U-F03-03, U-F03-04, U-F03-05, U-F03-06.
- U-ALL-01, U-ALL-02.

It MUST preserve all blocker IDs B-01 through B-14, all approval IDs A-U-01 through A-U-09, and all gates P0 through P10. For every ID, the inventory/crosswalk must state its exact Stage32N title/meaning, dependency, accountable authority role, producer/custodian role, closure criterion, blocking effect, current status and artifact references. A missing artifact is not an absent row.

### 4.5 Conditional and negative mapping rules

A mapping is **DIRECT** only when the artifact's actual scope and content satisfy the referenced Stage32N requirement. A mapping is **SUPPORTING** when it provides context or package control but cannot satisfy the canonical requirement. A mapping is **CONDITIONAL** when Stage32N's own condition is met and recorded. A mapping is **NO_DIRECT_MAPPING** when no canonical Stage32N ID applies. A mapping is **NOT_APPLICABLE** only when the competent authority expressly permits that disposition for the exact scope. A mapping is **MISSING** when a required artifact is not supplied.

The crosswalk MUST NOT:
- infer U-F04/U-F05 or any other new canonical ID;
- convert a supporting artifact into a closure artifact;
- map by matching suffix alone;
- omit conditional requirements because the evidence is unavailable;
- infer approval from a proposed schema;
- promote any gate or status;
- use Stage33J or Stage33A to amend Stage32N.

## 5. 33W-F03 correction — stable artifact IDs and deterministic inventory

### 5.1 Inventory identity

Every expected deliverable MUST receive a stable artifact slot ID before any evidence is submitted. A slot ID identifies the requirement slot, not the bytes or a presumed existing artifact. It MUST remain stable across package versions. Each submitted immutable artifact version receives a separate artifact-version ID bound to its slot ID.

Reserved ID construction pattern (illustrative structure only; exact namespace grammar remains a schema decision):

`<PACKAGE-SCOPE>/<FINDING>/<DELIVERABLE>/<SLOT>`

Examples of slot labels for planning only: `33U-F01/MANIFEST-SCHEMA/01`, `33U-F02/SOURCE-SCHEMA/01`, `33U-F03/TARGET-INVENTORY/01`, `33U-F04/LEDGER-DECISION/01`, `33U-F05/READER-INVENTORY/01`. These examples are not artifact records and do not assert that the artifacts exist.

### 5.2 Required inventory dispositions

Every slot MUST have exactly one current inventory disposition from this closed semantic vocabulary:

- `REQUIRED`: required by the applicable profile; no submission status implied.
- `CONDITIONAL_REQUIRED`: required only when a named Stage32N condition is satisfied; condition reference mandatory.
- `SUBMITTED`: immutable bytes received and linked to an artifact version; no verification implied.
- `MISSING`: required bytes not supplied.
- `NOT_SUPPLIED`: expected bytes have not been delivered by the recorded snapshot cutoff.
- `EXCLUDED`: excluded only under a cited, competent, scope-specific decision; reason and authority reference mandatory.
- `NOT_APPLICABLE`: only where a competent authority has explicitly approved the exact applicability determination; reason and decision reference mandatory.
- `SUPERSEDED`: prior immutable artifact version replaced by a new version; replacement link mandatory.
- `WITHDRAWN`: submitted artifact withdrawn under a recorded authority/process; bytes and lineage retained.

The inventory disposition is not the evidence acceptance state. For example, SUBMITTED does not mean PROVENANCE_VERIFIED; EXCLUDED does not mean ACCEPTED; NOT_APPLICABLE cannot be self-declared by the producer.

### 5.3 Deterministic ordering

The canonical inventory order MUST be generated from the frozen inventory profile, not user-entered order or filesystem enumeration. The profile MUST define a total ordering key comprising:
1. finding group in fixed declared order;
2. deliverable class in fixed declared order within the finding;
3. stable slot ID using the schema-defined comparison rule;
4. artifact-version order within a slot;
5. disposition tie-break only where multiple retained lineage records are represented.

The exact string comparison/normalization rule is reserved for the schema decision. A future inventory MUST reject duplicate sort keys, duplicate active versions for one slot, missing sequence positions where the profile declares a contiguous sequence, and unresolved references. The sort key and resulting order MUST be emitted in the frozen inventory record so an independent verifier can reproduce the order.

### 5.4 Completeness equation and reconciliation

For a declared package profile (P), define:
- (S_P): all artifact slots required by the profile and applicable conditions;
- (R_P): all artifact slots represented in the inventory;
- (V_P): all represented slots with valid immutable artifact-version records;
- (D_P): all represented slots with explicit dispositions.

Inventory structural completeness requires (S_P \subseteq R_P), no duplicate slot IDs, and every slot in (R_P) has exactly one current disposition in (D_P). It does not require every slot to have submitted bytes: missing/not-supplied records are explicit and keep the package incomplete. A package cannot be declared evidence-complete if any required or conditionally required slot lacks valid submitted bytes and the applicable acceptance record.

The verifier MUST reconcile in both directions:
- expected profile slots minus inventory slots = empty;
- inventory slots minus expected profile slots = empty, except separately declared and authorized supplemental slots;
- every submitted artifact version resolves to exactly one slot;
- every superseded version resolves to a retained predecessor and successor;
- every exclusion/not-applicable disposition resolves to an authorized decision;
- every missing/not-supplied slot remains visible in completeness output.

No placeholder bytes, fabricated digests, invented artifact paths or synthetic acceptance records are allowed.

### 5.5 Inventory templates

Each future slot record MUST include: slot ID; finding; deliverable class; Stage32N crosswalk references; applicability condition; requiredness; expected producer role; acceptance authority role; expected media/schema family; disposition; current artifact-version reference if any; missing/exclusion reason if any; decision reference if required; supersession lineage; ordering key; and package-profile version.

A separate artifact-version record MUST contain the closed artifact envelope in §3.3. A slot without bytes remains a slot record only; it is not an artifact record.

## 6. 33W-F04 correction — closed freeze-state vocabulary and transition matrix

### 6.1 Versioned state vocabulary

The following semantic states are the closed package-lifecycle vocabulary for this proposal. Their exact wire values and vocabulary version must be frozen in the schema bundle before use:

- `DRAFT`
- `READY_FOR_FREEZE_REVIEW`
- `FROZEN_PENDING_INDEPENDENT_VERIFICATION`
- `VERIFIED_INTEGRITY_ONLY`
- `ACCEPTED_FOR_DEFINED_PURPOSE`
- `REJECTED`
- `SUPERSEDED`
- `WITHDRAWN`
- `QUARANTINED`

Evidence-level states are separately versioned and MUST NOT be conflated with package-level states:
- `SPECIFIED`
- `SUBMITTED`
- `PROVENANCE_VERIFIED`
- `SCOPE_VERIFIED`
- `REVIEW_PENDING`
- `ACCEPTED`
- `REJECTED`
- `INDETERMINATE`
- `SUPERSEDED`
- `REVOKED`

Inventory dispositions in §5.2 are a third, separate vocabulary. A package state, artifact evidence state and inventory disposition MUST be represented in separate fields and validated for permitted combinations.

### 6.2 Transition event contract

Every future transition event MUST bind:
- package ID and exact source package version;
- package schema/vocabulary versions and their digests;
- prior state and requested next state;
- transition ID and immutable event sequence/reference;
- actor role and independently verified authority reference;
- precondition results and their immutable evidence references;
- decision reference and decision scope;
- trusted-time source/reference and signature reference under an approved policy;
- package manifest/inventory digest references before and after transition;
- reason, limitations, unresolved findings and rejection/quarantine rationale;
- whether the transition requires a new package version and the resulting version reference.

No transition is valid if its authority, source version, evidence references, time/signature policy or preconditions are absent, stale, invalid or ambiguous.

### 6.3 Transition matrix

| From | To | Required preconditions | Competent role (not a named person) | Version effect |
|---|---|---|---|---|
| DRAFT | READY_FOR_FREEZE_REVIEW | Required profile loaded; inventory slots generated; all records structurally valid; missing/excluded/conditional states explicit; no claim of evidence completeness | Package preparer submits; designated package-control authority accepts readiness for review | Candidate package version is fixed for review; any content change creates a new candidate version |
| READY_FOR_FREEZE_REVIEW | FROZEN_PENDING_INDEPENDENT_VERIFICATION | Exact manifest/inventory bytes fixed; source snapshot and schema refs verified; freeze decision and trusted-time/signature refs present; immutable snapshot created | Separately authorized freeze authority; not the preparer acting alone | Freeze event binds immutable package version; any byte change requires a new version |
| READY_FOR_FREEZE_REVIEW | REJECTED | Structural failure, unresolved mandatory conflict, invalid authority or unmet freeze precondition | Authorized package-control/rejection authority | Rejected version retained; correction requires a new version |
| FROZEN_PENDING_INDEPENDENT_VERIFICATION | VERIFIED_INTEGRITY_ONLY | Independent verifier re-fetches every referenced byte; recomputes checks under an approved frozen profile; inventory and crosswalk reconciliation pass; discrepancies recorded | Independent integrity verifier satisfying Stage32N role-independence prerequisites | Same frozen bytes remain; verification record is appended as a separately versioned record |
| FROZEN_PENDING_INDEPENDENT_VERIFICATION | QUARANTINED | Suspected tampering, provenance conflict, invalid signature/time, missing bytes, digest mismatch or custody break | Custodian/security authority under approved quarantine procedure | Frozen version remains immutable and inaccessible for reliance; quarantine event appended |
| FROZEN_PENDING_INDEPENDENT_VERIFICATION | REJECTED | Independent verification proves nonconformance or unrecoverable required omission | Competent rejection authority, distinct from artifact producer | Rejected version retained; correction requires new package version |
| VERIFIED_INTEGRITY_ONLY | ACCEPTED_FOR_DEFINED_PURPOSE | Separate technical review completed against approved criteria; all applicable Stage32N prerequisites satisfied; competent acceptance decision names exact purpose, scope, exclusions, conditions and expiry; integrity verification remains valid | Distinct competent acceptance authority; reviewer authors review result but does not self-approve | Acceptance record binds exact same immutable package version; any changed bytes require new version and renewed review |
| VERIFIED_INTEGRITY_ONLY | REJECTED | Technical review rejects evidence or finds criteria unmet | Competent acceptance/rejection authority | Rejected version retained; new submission/version required |
| ACCEPTED_FOR_DEFINED_PURPOSE | SUPERSEDED | New package version has passed its required process and explicitly replaces the old version | Competent package-governance authority | New version linked; prior acceptance retained as historical, not current |
| ACCEPTED_FOR_DEFINED_PURPOSE | WITHDRAWN | Scope, authority, source or owner decision requires withdrawal; rationale and downstream invalidation recorded | Competent authority for the accepted purpose | Acceptance ceases for future reliance; historical record retained |
| Any nonterminal state | QUARANTINED | Integrity, custody, trust, signer, source or authority concern requiring suspension | Security/custody authority under approved procedure | No mutation of prior bytes; quarantine event and impact list appended |
| Any nonterminal state | WITHDRAWN | Authorized withdrawal of the candidate or submission | Originating authority within scope, subject to custodian controls | Immutable history retained; no deletion |
| REJECTED / QUARANTINED / WITHDRAWN / SUPERSEDED | Any active state | No direct revival. A corrected or restored candidate is a new package version with explicit lineage and fresh required checks | Same distinct roles required for the destination state | New version mandatory |

There is no direct transition from DRAFT, READY_FOR_FREEZE_REVIEW or FROZEN_PENDING_INDEPENDENT_VERIFICATION to ACCEPTED_FOR_DEFINED_PURPOSE. Integrity verification does not itself create technical acceptance. An ACCEPTED state is always purpose-limited, version-bound, conditional where applicable and revocable under the governing decision.

### 6.4 Trusted time, signatures, rejection and package-version rules

The future approved policy MUST define the trusted-time source, time semantics, maximum permitted skew/freshness, signer identity/authority verification, signature profile, key lifecycle/revocation, detached-signature placement and failure behavior. These values remain UNDECIDED. No local wall-clock timestamp or unsigned role label is sufficient by itself.

Any byte, schema, inventory, crosswalk, decision, source snapshot, scope, exclusion or material metadata change after freeze MUST create a new package version. The old version is retained with SUPERSEDED, WITHDRAWN, REJECTED or QUARANTINED lineage as appropriate. Verification or acceptance cannot be carried forward automatically. A changed schema invalidates all records interpreted under the changed schema where compatibility has not been independently established and approved.

## 7. 33W-F05 correction — role/action/decision separation mapped to Stage32N

### 7.1 Role catalogue

These are role types, not appointments or evidence that a role-holder exists:

- **Owner-reserved governance authority:** defines purpose, boundaries, risk ownership and owner-reserved decisions under RV-21/P0.
- **Appointing authority:** verified authority that can issue a bounded reviewer appointment only after RV-01–RV-04.
- **Technical proposer / evidence producer:** authors a proposal or produces domain evidence; cannot independently accept their own evidence.
- **Implementer / remediation owner:** performs separately authorized work; cannot independently verify their own implementation where independence is required.
- **Independent reviewer:** performs criteria-based review under RV-02/RV-03/RV-05/RV-06 and authorized scope; cannot approve their own appointment, implementation, grants or evidence.
- **Integrity verifier:** independently checks bytes, provenance references, digests and inventory reconciliation; integrity verification is not technical acceptance.
- **Technical acceptance authority:** makes only the domain decision within its documented competence and scope.
- **DBA authority:** owns the database-specific decisions assigned by Stage32N; must be a distinct natural person from owner where Stage32N requires.
- **Security/PKI authority:** decides applicable trust, key, signature, revocation and time policy within its domain.
- **Custodian / deputy:** maintains controlled evidence intake, custody, repository and lineage under RV-08/RV-09; custodian role does not imply acceptance authority.
- **A-U-06 consolidated approval authority:** distinct competent authority for the consolidated package decision after RV-19/U-ALL-01.
- **A-U-07 formal finding-closure authority:** distinct competent authority for per-domain formal closure after required RV-20A/RV-18/RV-20B sequence.
- **Gate authority:** records a separate P0–P10 decision within its delegated scope; no gate authority is implied by another role.

### 7.2 Action-to-authority matrix

| Action / output | Precondition rows | Actor role | Independent control / distinct-person rule | Result and hard boundary |
|---|---|---|---|---|
| Define purpose, environment, exclusions and residual-risk ownership | RV-21; B-01; P0 | Owner-reserved governance authority | Owner decision cannot be substituted by reviewer, technical proposer or custodian | Owner-signed scope record; P0 remains NOT SATISFIED until valid decision |
| Identify and verify appointing authority | RV-01 | Owner-reserved governance authority and independent authority verifier | Authority/delegation independently verified | No reviewer appointment until satisfied |
| Approve separation-of-duties RACI | RV-04; RV-21; B-12 | Owner-reserved governance authority | Incompatible roles and distinct-person rules explicit; exceptions separately decided | Role matrix only; no individual appointed |
| Assess reviewer competence and conflicts | RV-02/RV-03 | Independent verifier/conflict-assessment authority | Candidate and evidence producer do not assess/approve their own independence | Eligibility assessment only; not appointment |
| Issue reviewer appointment | RV-01–RV-04, RV-13, RV-16; RV-05 | Verified appointing authority | Appointment authority distinct from candidate; scope and term exact | Effective appointment only by separate signed instrument |
| Verify identity and confidentiality | RV-06/RV-07 | Independent identity verifier; security/privacy authority | Reviewer cannot self-verify identity or waive undertaking | Required prerequisite records; no access by themselves |
| Establish repository/custody | RV-08/RV-09; B-08/B-09; P6 | Security/repository authority; owner-reserved custodian appointing authority | Custodian/deputy roles and controls separately recorded | Protected handoff prerequisites only |
| Prepare schema, artifacts or evidence | RV-10/RV-11; applicable B/U | Technical proposer / evidence producer | Producer cannot act as independent verifier or acceptance authority for own work where independence is required | Submission only; no acceptance |
| Freeze candidate package | RV-08–RV-12; RV-15; relevant authority decision | Separately authorized freeze authority | Freeze authority distinct from producer; exact version/digest bound | FROZEN_PENDING_INDEPENDENT_VERIFICATION only |
| Verify integrity/provenance | RV-10/RV-12/RV-15 | Independent integrity verifier | Verifier independent of producer and custody actions under approved role model | VERIFIED_INTEGRITY_ONLY at most; not technical acceptance |
| Approve criteria and review protocol | RV-13/RV-16; RV-01/RV-04/RV-21 | Competent technical/owner acceptance authorities | Reviewer cannot unilaterally approve own criteria or scope | Approved criteria/protocol prerequisite; no review appointment implied |
| Grant reviewer access | RV-05–RV-09, RV-12, separate access approval; RV-14 | Repository access authority | Custodian provisions only after distinct access decision; read-only/time-bounded/logged | No production credentials or direct production connectivity |
| Perform independent review and issue U-ALL-01/T-09 | Full RV-19 prerequisites, including RV-02–RV-16 as specified by Stage32N, RV-21, applicable B/P gates and authorized review activity | Appointed independent reviewer | Reviewer distinct from evidence producer/remediation author and relevant grant authors; cannot approve own appointment or closure | Review report only; does not approve consolidated package |
| Make A-U-06 consolidated package decision | RV-19/U-ALL-01, RV-10B/RV-11B/RV-12B, applicable RV-02–RV-16, RV-21; B/P prerequisites | Distinct competent A-U-06 authority | Separate from independent reviewer unless Stage32N-compatible distinct-person and independence proof expressly permits; no self-approval | A-U-06 decision only; no A-U-08/A-U-09 authorization |
| Prepare pre-decision finding disposition | RV-17/RV-19 and verified remediation records | Finding/remediation owner with controlled record custodian | Not the independent closure decision | RV-20A package; not U-ALL-02 |
| Make A-U-07 formal domain closure | RV-20A; RV-11/RV-13/RV-16/RV-17; applicable blockers | Distinct competent A-U-07 closure authority | Separate from reviewer, evidence producer and remediation owner | A-U-07 decision only; no automatic global 30N change |
| Produce final U-ALL-02 and RV-20 roll-up | RV-20A/RV-18/RV-19 and exact Stage32N dependencies | Competent finding-closure authority and record custodian | Distinct from reviewer and evidence producer | Formal closure record only when all controlling criteria met |
| Grant implementation proposal authorization | A-U-08 | Owner-reserved authority under separate explicit decision | Cannot be inferred from A-U-06/A-U-07 or P9 | A-U-08 remains NOT AUTHORIZED |
| Grant production inspection authorization | A-U-09 and exact production scope | Owner-reserved authority under separate explicit decision | Cannot be inferred from A-U-06/A-U-07 or P9 | A-U-09 remains NOT AUTHORIZED |
| Grant disposable-test execution | B-14/P9 and exact separate authorization | Competent disposable-test gate authority | Must remain separate from production authority and A-U-09 | P9 remains NOT GRANTED |

### 7.3 Exact Stage32N RV-17 through RV-21 preservation

This specification does not collapse the controlling sequence:

- **RV-19** is the independent consolidated review and produces U-ALL-01/T-09 only after the full Stage32N prerequisites. Its dependencies include RV-02–RV-16, RV-21, applicable B-01–B-13 dispositions and P0–P8 prerequisite decisions, plus the authorized review activity.
- **RV-17** follows RV-19/U-ALL-01 and is the distinct A-U-06 consolidated package decision. The independent reviewer produces the report; the A-U-06 authority makes the approval decision.
- **RV-20A** is the pre-decision finding disposition package.
- **RV-18** is the A-U-07 per-domain closure decision and uses RV-20A and the specified RV-11/RV-13/RV-16/RV-17 prerequisites, not a circular dependency on final U-ALL-02.
- **RV-20B** is the final signed U-ALL-02 after RV-20A/RV-17/RV-18/RV-19; RV-20 parent is a roll-up only after RV-20A and RV-20B.
- **RV-21** remains the owner-reserved P0/B-01 governance decision. No technical authority, reviewer, custodian or gate can substitute for it.

The full Stage32N RV-01–RV-22 rows remain controlling, including RV-01 appointing authority, RV-02 competence, RV-03 independence, RV-04 RACI, RV-05 appointment, RV-06 identity, RV-07 confidentiality, RV-08 repository, RV-09 custody, RV-10 provenance, RV-11 completeness, RV-12 frozen crosswalk, RV-13 criteria, RV-14 access, RV-15 trusted time/signature, RV-16 report/escalation and RV-22 global 30N reconsideration.

### 7.4 Distinct-person and independence rules

Where Stage32N requires distinct persons, the same natural person cannot satisfy two roles merely by using multiple accounts, titles or organizations. The owner and DBA remain distinct natural persons where required. Security/reviewer independence must be checked against authorship, implementation, remediation, grant authorship, evidence production, reporting lines, financial/personal/organizational conflicts and prior review. Any exception requires a separate competent decision, conflict disposition, compensating controls and residual-risk acceptance before affected work; no exception is approved here.

No individual, organization, reviewer, custodian, deputy, appointing authority or delegate is appointed or identified by this specification.

## 8. Bidirectional reconciliation and validation requirements

A future conformance review MUST evaluate all of the following independently:

1. Every required schema family exists, is closed, versioned and digest-bound.
2. Every manifest/artifact/decision/freeze/review record validates against exactly one schema version.
3. Every controlled enum is versioned and all values are recognized.
4. Every required profile slot appears exactly once in the inventory; no unknown slot is silently accepted.
5. Every artifact version resolves to one stable slot and immutable bytes.
6. Every missing, not-supplied, conditional, excluded, not-applicable, superseded or withdrawn item has the required reason/condition/decision/lineage.
7. Inventory ordering is deterministic and independently reproducible.
8. Every Stage33U/33W finding maps to exact Stage32N rows and applicable U/B/A-U/P references, or an explicit no-direct mapping.
9. Every applicable Stage32N control maps back to artifact slots and disposition records.
10. No suffix-based mapping, new canonical IDs, hidden omissions or inferred gate status exist.
11. Every state transition matches the matrix, exact preconditions, authority role, evidence refs, trusted-time/signature policy and package-version rule.
12. Integrity verification is not conflated with technical acceptance; review is not conflated with approval; approval is not conflated with authorization.
13. RV-19 → U-ALL-01 → RV-17/A-U-06 and RV-20A → RV-18/A-U-07 → RV-20B/U-ALL-02 remain non-circular and exactly version-bound.
14. No action or record path implies P9, A-U-08 or A-U-09 authorization.

Any failure is recorded as FAIL, INDETERMINATE or PARTIAL according to the applicable criterion; no aggregate PASS may conceal an unresolved critical or high-severity failure.

## 9. Reserved decisions — explicitly not selected

The following remain UNDECIDED and require separately authorized, version-bound competent decisions before use:

- exact schema grammar/JSON Schema dialect or equivalent;
- serialization encoding, canonicalization and Unicode normalization profile;
- exact ID grammar, comparison rules and namespace allocation;
- digest algorithms, digest preimages and detached-signature format;
- cryptographic algorithms, key custody, signer authorization and rotation/revocation policy;
- trusted-time source, freshness/skew thresholds and outage semantics;
- maximum field/array/byte/token lengths and numeric limits;
- inventory profile-specific deliverable counts and exact per-artifact slot enumeration;
- immutable storage and custody technology;
- authority/consensus/linearizability implementation and target capability classifications;
- retention, replay, tombstone and rollback horizons;
- exact error wire values and precedence ordering;
- any compatibility, exception or not-applicable decision.

This specification supplies the required decision records and validation obligations; it does not make those decisions.

## 10. Governance preservation and non-execution boundary

- Stage32N remains the sole controlling matrix; its blob SHA remains `6fad5932663e1608a9304f1f6868f191e3e93225`.
- Stage33J remains documentary proposal only; Stage33A remains proposal-only.
- Stage33U-F01–F05 and Stage33W-F01–F05 remain OPEN pending separate evidence and competent decisions. This specification does not close them.
- B-01–B-14 remain OUTSTANDING.
- All 18 canonical U-* records remain OPEN.
- A-U-01–A-U-07 remain OPEN; A-U-08/A-U-09 remain NOT AUTHORIZED.
- P0 remains NOT SATISFIED; P9/B-14 remains NOT GRANTED.
- 30L A-01 remains NOT PREPARED; 30L A-04 remains BLOCKED — F02 OPEN.
- 30N remains FAIL / NO-GO.
- T-01–T-10 remain blank.
- No reviewer is appointed; no evidence is accepted; no approval, closure or authority is granted.
- Preserve `NODE_ENV=test` and the disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`; do not weaken, bypass or repurpose it.

No project code, parser, fixture runner, test, script, build, query, database, service, runtime, credential, production system or external target was executed or changed. No evidence package was assembled, frozen or acquired. No person was appointed. No implementation, CI/database change, migration, merge or deployment occurred or was authorized.

## 11. Stage disposition and next action

**Stage 2AZ.3.33X — CORRECTIVE SPECIFICATION COMPLETE AS A DOCUMENTARY DELIVERABLE; NOT ADOPTED; NOT OPERATIONAL; NO FINDING CLOSED; NO AUTHORITY CREATED.**

The five Stage33W audit findings now have explicit corrective contract sections:
- 33W-F01: closed schema-family, logical field-type, version-binding, artifact-record and vocabulary requirements specified; exact machine schema bytes and technical policies remain reserved.
- 33W-F02: exact Stage32N crosswalk model and five-finding mapping profile specified, including explicit no-direct mappings where Stage32N has no corresponding canonical U ID.
- 33W-F03: stable slot/version identity, disposition vocabulary, deterministic ordering and bidirectional completeness rules specified.
- 33W-F04: versioned package/evidence/disposition vocabularies, transition matrix, preconditions, authority roles, trusted-time/signature obligations and new-version rules specified.
- 33W-F05: role/action/decision matrix and exact RV-17/RV-19/RV-20A/RV-20B/RV-21 sequencing and independence rules specified.

**Next recommended stage:** Stage 2AZ.3.33Y — Independent Stage 33X Corrective Specification Acceptance Audit. The audit must test this document against Stage33W-F01–F05, the exact Stage32N matrix, the 18 U IDs, B-01–B-14, A-U-01–A-U-09, P0–P10 and the role/transition crosswalk. Documentary-only; no implementation or execution authority.
