# Stage 2AZ.3.33K — Independent Corrective Schema Acceptance Audit

**Disposition: NOT ACCEPTED FOR ADOPTION OR DECISION-RECORD POPULATION. The Stage 33J proposal materially improves the schema and preserves Stage 32N precedence, but one critical digest-test mismatch and four further specification gaps remain. Stage 32N is unchanged and controlling.**

## 1. Re-fetched audit baseline

| Artifact | Re-fetched blob |
|---|---|
| Stage 33J corrective schema | `df4acfe2ee289caa0e6aee7bd3662551fd0eca5a` |
| Stage 33I independent re-audit | `d48f1e8585756b5ed34e28cb30a87aecbddf69fe` |
| Stage 33A evidence lifecycle | `7de687ed3451efe243673a23206b2586ef6be7b2` |
| Stage 32N controlling matrix | `6fad5932663e1608a9304f1f6868f191e3e93225` |
| Stage 33E proposed typed graph | `63942c1529d5b9abf9512fbcf5414409fbc5339e` |

The audit treated Stage 32N as controlling and Stage 33A/33E/33J as supporting lifecycle/graph/schema proposals. No source authority or governance status was inferred from a proposal.

## 2. Acceptance matrix

| Control | Result | Independent finding |
|---|---|---|
| 33I-F01 digest algorithm and canonicalization | FAIL — critical mismatch | Dummy vector hashes the five-member array, not the required canonical envelope |
| 33I-F02 separate suspension/reliance axis | PARTIAL | Separate fail-closed axis is sound, but transition matrix and reinstatement conditions need formalization |
| 33I-F03 Stage 33A lifecycle binding | PARTIAL | Required binding fields and eligibility table exist; stale lifecycle snapshots and current-state proof need deterministic freshness/atomicity rules |
| 33I-F04 versioned scope profiles | PARTIAL | Profile identifiers and dimensions are defined, but no concrete profile registry/schema or complete per-edge profile mapping is supplied |
| 33I-F05 duplicate heading | PASS | Stage 33J contains one section-4 heading; Stage 33H remains historical and unchanged |
| Stage 32N precedence and conditional boundaries | PASS | Stage 33J preserves unconditional N/A prohibition, limits conditional exclusions and correctly avoids blanket RV-19 exclusion |
| Inventory and supplemental-edge preservation | PASS WITH LIMITATION | Canonical counts and U-ALL-02 decomposition preserved; no actual 22-row crosswalk is reproduced in 33J because it expressly leaves the 33H table unchanged |
| Non-execution boundary | PASS | Proposal does not populate decisions, accept evidence or grant authority |

**Overall: FAIL / NOT ACCEPTED.** The test vector's byte sequence is reproducible, but it does not validate the tuple digest algorithm actually prescribed in §3.3.

## 3. Detailed independent findings

### 33K-F01 — Critical: Test vector does not exercise the specified tuple digest envelope

Stage 33J §3.3 says the tuple digest input is a canonical envelope containing:
- `canonicalization_id`;
- `schema_version`;
- `payload_kind = DEPENDENCY_TUPLE`;
- `tuple_members`;
- `edge_register_revision`.

But §3.4's vector hashes only the raw five-member JSON array:
`["SRC-DEMO","RV-DEMO","REQUIRES","ALWAYS","EXAMPLE-CLAUSE"]`

The SHA-256 digest published in §3.4 correctly matches that exact array's UTF-8 bytes. It does **not** match or test the envelope specified in §3.3. The envelope's metadata and immutable edge-register revision are omitted, so the claimed validation does not establish that the actual digest boundary is reproducible.

**Required correction:** Publish a complete dummy envelope with all required fields and exact immutable dummy revision fields; publish its exact canonical bytes and independently computed SHA-256 digest. If the five-member array is retained as a lower-level serialization test, label it clearly as such and add a separate end-to-end envelope vector. Do the same for a scope envelope. Do not use project source identities or actual dependency data in test vectors.

### 33K-F02 — High: Canonicalization profile needs explicit interoperability boundaries

JCS-NFC-1 describes NFC normalization before RFC 8785 serialization, and specifies rejection of duplicate keys, invalid Unicode, non-finite numbers, unknown fields and invalid types. This is a useful custom profile, but it is not plain RFC 8785: Unicode normalization is an additional preprocessing rule and must be treated as part of the named profile.

**Required correction:** Define whether normalization applies to property names as well as string values; specify collision detection after normalization; define treatment of registered identifiers/tokens that are not already NFC; state the exact RFC 8785 implementation/conformance profile; and provide a normalization-specific test vector. A conforming implementation must not silently rewrite identifiers or produce divergent digests.

### 33K-F03 — High: Reliance state machine lacks a complete transition/authority matrix

Stage 33J defines reliance states and sensible fail-closed behavior. However, it does not enumerate all permitted state-to-state transitions, required actor/authority for each transition, event schema for each transition, or how multiple simultaneous triggers are ordered and cleared. The text also needs to distinguish an underlying applicability decision that remains valid but temporarily suspended from one whose own status is REVOKED, EXPIRED or SUPERSEDED.

**Required correction:** Add a transition table covering every reliance state, allowed next states, prohibited transitions, trigger precedence, required evidence, decision-maker role, independent verifier, downstream acknowledgement criteria, trusted time and immutable event fields. Specify that a suspended decision cannot be reinstated by changing the same record; the old decision remains historical and a new successor decision is required. Define how termination of the underlying applicability decision forces reliance to TERMINATED.

### 33K-F04 — High: Evidence lifecycle freshness and snapshot race need deterministic control

Stage 33J binds lifecycle record IDs, artifact version/digest, lifecycle state and snapshot digest, and maps Stage 33A states to permitted uses. This is directionally correct. But it does not define an authoritative freshness check or atomic consistency point between the lifecycle snapshot, revocation/supersession events, the applicability decision and downstream reliance checks. A snapshot could be accurate when captured but stale by the time it is relied upon.

**Required correction:** Define a trusted-time freshness/validity rule, authoritative event-sequence or monotonic revision, consistency boundary, and mandatory re-check immediately before decision issuance and each reliance use. If current lifecycle state cannot be proven or the event stream is unavailable/truncated, reliance must be blocked and the decision unresolved/suspended. Explicitly handle a lifecycle event committed concurrently with decision issuance.

### 33K-F05 — High: Scope-profile identifiers lack a concrete, auditable profile registry

Stage 33J introduces profile ID/version/digest and universal/conditional dimensions. It does not provide the actual typed profile schema or a complete mapping from every controlling Stage 32N dependency tuple/edge type to its profile, including mandatory, conditional and optional dimensions. The phrase “profiles are versioned by dependency class and registered edge type” describes an architecture but is not yet an auditable registry.

**Required correction:** Provide a proposed registry schema and a complete profile-coverage matrix for the finite controlling dependency set. Each profile must enumerate field type, requiredness, allowed typed N/A codes, controlling clause basis, conditional activation predicate, validation rule and profile version. Unmapped or multiply mapped controlling edges must remain UNRESOLVED. Do not derive a profile from supplemental P0–P8 proposals.

### 33K-F06 — Medium: Scope test vector and profile validation examples absent

The validation checklist asks an independent auditor to verify scope digest binding, but Stage 33J supplies no exact canonical scope payload and expected digest. It also has no negative examples showing that omitted required dimensions, stale profile digests, wildcard values and unsupported N/A are rejected.

**Required correction:** Add one fully dummy scope-envelope test vector and negative validation cases, independent of project evidence or live dependencies.

## 4. Stage 33I findings disposition

- 33I-F01: **Not accepted** — envelope/vector mismatch.
- 33I-F02: **Partially addressed** — separate reliance axis exists, but transition control is incomplete.
- 33I-F03: **Partially addressed** — lifecycle fields and mapping exist, but freshness/atomicity is incomplete.
- 33I-F04: **Partially addressed** — profile architecture exists, but registry and coverage are not concrete.
- 33I-F05: **Accepted** — duplicate heading absent in Stage 33J.

## 5. Stage 32N and inventory preservation

The re-fetched Stage 32N blob remains `6fad5932663e1608a9304f1f6868f191e3e93225`. Stage 33J preserves:
- 22 RV rows as the established inventory;
- B-01–B-14 (14 blockers);
- 18 canonical U evidence IDs;
- A-U-01–A-U-09 (9 approval nodes);
- P0–P10 (11 gates);
- 4 proposed ACT nodes;
- U-ALL-02 as one canonical evidence ID, with U-ALL-02A/B only proposed decomposition/lifecycle nodes.

The proposal correctly retains the Stage 32N conditional wording for RV-04, RV-11, RV-17 and RV-22, and does not infer a blanket exclusion for RV-19. P0–P8 edges to RV-17/RV-19 remain supplemental proposals. RV-22's P0–P10 and B-01–B-14 requirements remain controlling.

The 22-row table itself is not reprinted in 33J; it expressly preserves 33H unchanged. This is acceptable for an additive audit proposal but any eventual consolidated adopted schema must contain one unambiguous 22-row crosswalk and reconcile each row to the exact Stage 32N revision.

## 6. Governance and execution status

Stage 32N remains unchanged and controlling. All statuses remain unchanged: B-01–B-14 outstanding; all 18 canonical U-* items OPEN; A-U-01–A-U-07 OPEN; A-U-08/A-U-09 NOT AUTHORIZED; P0 NOT SATISFIED; P9/B-14 disposable-test authorization NOT GRANTED; 30L A-01 NOT PREPARED; 30L A-04 BLOCKED — F02 OPEN; 30N FAIL / NO-GO; T-01–T-10 blank.

No actual applicability decision was populated; no real project digest or scope digest was generated; no evidence was acquired or accepted; no person appointed; no delegation verified; no access granted; no blocker or RV row closed. No tests, scripts, builds, queries, credentials, production access, implementation, CI/database changes, migrations, merge, deployment or execution were performed or authorized. The only arithmetic check was recomputation of the published dummy SHA-256 input bytes to verify that the stated digest matches that byte sequence; this did not test project code or a live system.

Preserve `NODE_ENV=test` and the disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`; never weaken or bypass them.

## 7. Next recommendation

**Stage 2AZ.3.33L — Corrective Digest-Envelope, Reliance-Transition, Lifecycle-Freshness and Scope-Registry Specification.**

Address 33K-F01–F06 in a new additive proposal. Include complete dummy tuple and scope envelope vectors; a normalization/interoperability vector; full reliance transition/authority matrix; freshness and atomicity rules for lifecycle state; and a finite controlling-edge-to-scope-profile coverage registry. Then conduct Stage 33M independent acceptance audit. Stage 32N remains controlling throughout; do not populate applicability decisions before independent acceptance and separate governance approval.
