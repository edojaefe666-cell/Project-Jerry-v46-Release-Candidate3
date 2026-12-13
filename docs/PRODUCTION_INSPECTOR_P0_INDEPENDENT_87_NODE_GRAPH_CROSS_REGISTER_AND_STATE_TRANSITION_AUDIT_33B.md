# Stage 2AZ.3.33B — Independent 87-Node Graph Reconstruction, Cross-Register Audit and State-Transition Verification

**Disposition: INDEPENDENT AUDIT PARTIAL / PROPOSED GRAPH FAILS EDGE-CONSISTENCY REVIEW; CORRECTIONS SPECIFIED; NO ADOPTION; NO AUTHORITY GRANTED.**

## 1. Audit scope and source baseline

Reconstructed the Stage 33A top-level register and its proposed edge semantics independently against:
- Stage 33A external prerequisite register and evidence freeze state machine (source blob `7de687ed3451efe243673a23206b2586ef6be7b2`);
- Stage 32Y proposed RV component graph (source blob `b3b73de7c9c71be13a3820b606d7979dcde41a34`);
- Stage 32Z independent 35-node graph/preservation audit (source blob `670e4381b65c2f7b562b16b10632fd07d36fb08c`);
- Stage 32N controlling gap/dependency/closure matrix (source blob `6fad5932663e1608a9304f1f6868f191e3e93225`);
- Stage 32O record-template crosswalk (source blob `f65ea81152455ebc6f26c0a0a929dad252f3844b`).

This is a documentary reconstruction of the 87 named top-level nodes and explicitly stated dependency relationships. It is not a claim that the graph is complete down to every criterion, test case, person, signature, artifact version or runtime object. Stage 32N remains controlling. The 33A/33B graph is proposal-only.

## 2. Node inventory reconstruction

| Node class | Independently enumerated members | Count |
|---|---|---:|
| RV parent nodes | RV-01–RV-22 | 22 |
| RV component nodes | RV-05S; RV-10A/B; RV-11A/B; RV-12A/B; RV-13A/B; RV-16A/B; RV-20A/B | 13 |
| Blockers | B-01–B-14 | 14 |
| Evidence | U-F01-01–U-F01-06; U-F02-01–U-F02-04; U-F03-01–U-F03-06; U-ALL-01/U-ALL-02 | 18 |
| Approvals | A-U-01–A-U-09 | 9 |
| Gates | P0–P10 | 11 |
| **Total** | **35 + 14 + 18 + 9 + 11** | **87** |

**Inventory result:** 87 top-level IDs reconcile arithmetically. No duplicate ID is introduced by the register's stated naming scheme. Component nodes are subordinate control records and do not replace their RV parent requirements.

### 2.1 Required node-type distinction

The graph must distinguish:
- a requirement or blocker (`B-*`);
- an evidence artifact/version (`U-*`);
- an acceptance/disposition decision for that artifact;
- an approval decision (`A-U-*`);
- a gate decision (`P*`);
- an RV control/record and its accepted state;
- an activity authorization/instance;
- a person/authority/delegation identity;
- a signature/receipt and its digest-bound payload.

Stage 33A currently compresses some of these into one ID. In particular, a U-* artifact can exist in SUBMITTED state before an A-U-* decision, while the *accepted evidence state* may require that approval. The artifact and its acceptance decision must be separate graph vertices; otherwise a single U-* node can appear to both precede and follow its own approval.

## 3. Edge direction and cycle-consistency findings

Convention: `X → Y` means X must be satisfied before Y can be accepted. A relationship that merely supports or is produced by another record must be typed SUPPORTS or PRODUCES, not silently represented as PREREQUISITE.

### Finding G-01 — P6 is both upstream and downstream of repository/custody readiness

Stage 33A §3.4 says P6 requires B-08/B-09 and RV-08/RV-09. Stage 33A §6.1 also states `P6 → RV-08/RV-09/RV-10A/RV-11A/RV-12A`. Yet RV-08 and RV-09 are the repository/custody readiness controls needed to satisfy B-08/B-09 and P6.

**Result:** contradictory direction; treating P6 as a prerequisite to its own repository/custody proof produces a cycle. Correct the model to:
- RV-08 and RV-09 accepted controls + B-08/B-09 closure decisions → P6 gate decision.
- P6 accepted gate decision → later activity relying on the protected repository/custody environment.
- P6 must not point backward to RV-08/RV-09 or the records that establish P6.

### Finding G-02 — P10 is both upstream and downstream of independent review/closure

Stage 33A §3.4 defines P10 as requiring B-13, U-ALL-01/U-ALL-02, RV-17–RV-20 and A-U-06/A-U-07. Stage 33A §6.1 also states `P10 → RV-17/RV-18/RV-20`. The review/closure records are prerequisites to the P10 gate decision, not outputs of a gate that itself requires those records.

**Result:** contradictory direction and a cycle under the stated prerequisite meaning. Correct the model to:
- RV-19 → U-ALL-01 → RV-17/A-U-06.
- RV-20A → RV-18/A-U-07 → RV-20B/U-ALL-02 → RV-20 parent.
- Required accepted review/closure records and B-13 disposition → P10 gate decision.
- P10 → only separately authorized downstream activity, if any; never P10 → RV-17/RV-18/RV-20.

### Finding G-03 — U-ALL-02 is incorrectly used as a prerequisite of A-U-07

Stage 33A §6.2 says `U-ALL-02 + RV-20A/RV-18/RV-19 → A-U-07`. Stage 33A §4.3 correctly defines RV-20B as the final signed U-ALL-02 record *after* RV-18/A-U-07. A-U-07 therefore cannot require the final U-ALL-02 record that it authorizes/signs.

**Result:** direct semantic cycle. Split the record:
- `U-ALL-02A`: pre-decision finding disposition package (RV-20A); prerequisite/support for A-U-07.
- A-U-07/RV-18: competent domain closure decision, binding the U-ALL-02A digest.
- `U-ALL-02B`: final signed formal finding-closure record (RV-20B), produced after A-U-07 and independent review.
- RV-20 parent: roll-up only after U-ALL-02B.
The canonical public evidence ID U-ALL-02 refers to the final U-ALL-02B record, not a prerequisite to its own approval.

### Finding G-04 — Approval-to-evidence edges collapse artifact existence and acceptance

Stage 33A §6.2 says A-U-01–A-U-05 → accepted technical evidence/package state RV-11B/RV-12B, while the U-* evidence artifacts are also prerequisites/supporting inputs to A-U-01–A-U-05.

**Result:** this is not necessarily a real process cycle, but it is ambiguous if one U-* vertex represents both submitted artifact and accepted status. Correct by splitting:
- U-* artifact submitted/provenance/scope verified → relevant A-U-* decision (where the approval reviews that artifact);
- A-U-* decision + independent criterion acceptance → U-*-ACCEPTANCE state / RV-11B package acceptance;
- RV-12B freezes the resulting accepted/rejected/indeterminate dispositions.
No edge from an approval back to the bytes/artifact that it reviews; approvals affect disposition, not artifact existence.

### Finding G-05 — P8 activity permission is not a node-level reviewer-readiness prerequisite

Stage 33A §4.1 and §6.3 require P8 before the RV-19 review activity; §6.1 says P8 → RV-14/RV-16B/RV-19 activity. This is only coherent if the target is a distinct activity-authorization instance, not the RV-19 readiness/control record itself.

**Result:** add an explicit `ACT-RV19` review-activity node. RV-01–RV-16 readiness and P8/B-10/B-12 authorization → ACT-RV19; ACT-RV19 produces RV-19/U-ALL-01. Do not overload RV-19 to mean both readiness package and performed review. No ACT-RV19 is authorized by this proposal.

### Finding G-06 — RV-05S prerequisites need component-level typing

The proposed chain `RV-01/RV-04/RV-21 → RV-05S → RV-02/RV-03` is directionally sound only if RV-05S is the defined candidate-review scope artifact and not an appointment. RV-05S must not be described as an effective appointment or confer access. RV-02/RV-03/RV-04/RV-13A/RV-16A → RV-05 remains the appointment prerequisite chain.

**Result:** preserve the separation and label RV-05S strictly `CANDIDATE-SCOPE-ONLY`; RV-05 is the only proposed written appointment instrument. RV-05S creates no authority.

### Finding G-07 — “As applicable” and aggregate range edges remain non-reproducible

The shorthand `RV-02–RV-16 as applicable`, `P0–P8`, and `RV-01–RV-21 as applicable` does not identify finite exact edge endpoints or explain applicability. The 33A expansion improves RV-19 but retains broad ranges in summaries and does not enumerate subordinate criterion/test/identity/signature vertices.

**Result:** no independent assertion of a complete edge set or DAG can be made. Each edge must be emitted as a separate tuple `(from_id, to_id, edge_type, applicability_condition, source_clause)`; range shorthand must be prohibited in the machine-readable graph.

## 4. Corrected proposal-level dependency ordering

The following ordering is the corrected *semantic partial order*, not a proof that all 87 nodes form a DAG. Gate decisions are downstream of the controls/evidence they assess; activity permissions are separate downstream vertices.

1. Owner governance and authority basis: B-01/RV-21; verify authority/identity/delegation before relying on decisions.
2. Candidate-scope definition RV-05S; then competence/conflict review RV-02/RV-03; RACI RV-04; appointment RV-05; identity RV-06; undertaking RV-07.
3. Repository and custody controls RV-08/RV-09; trust/time policy and verification RV-15.
4. Freeze schema RV-10A; expected inventory RV-11A; preliminary crosswalk RV-12A.
5. Submit and verify evidence artifacts; create RV-10B manifest; reconcile RV-11B package; freeze RV-12B snapshot.
6. Approve criteria RV-13A and report route RV-16A; establish reviewer protocol RV-13B and report route RV-16B. Keep the component ordering and source-snapshot dependencies explicit.
7. Make separate least-privilege access decision RV-14 after appointment, identity, undertaking, repository/custody and frozen-scope prerequisites. No production credentials/direct production connectivity.
8. Obtain applicable technical approval decisions A-U-01–A-U-05 and record item-specific acceptance dispositions without mutating artifact identity.
9. Obtain distinct P0–P8 gate decisions only after each gate's own prerequisites; P6 follows repository/custody controls; P8 follows the exact activity runbook and authority records.
10. Create separate ACT-RV19 authorization/instance only after RV-01–RV-16 prerequisites and applicable P8 authorization. The independent reviewer performs review and produces U-ALL-01/RV-19.
11. A-U-06/RV-17 follows the independent report and frozen package.
12. Create U-ALL-02A/RV-20A finding dispositions; A-U-07/RV-18 follows; then issue U-ALL-02B/RV-20B and roll up RV-20.
13. P10 is decided after its required review/closure artifacts and B-13 disposition; it does not precede them.
14. P9/B-14 disposable-test authorization and A-U-08/A-U-09 future implementation/production authorization remain separate gates. None is implied by this order or by documentation.

## 5. Cross-register bidirectional coverage audit

### 5.1 Node counts and membership

- Blocker namespace B-01–B-14: 14 IDs.
- Evidence namespace: 6 F01 + 4 F02 + 6 F03 + 2 ALL = 18 IDs.
- Approval namespace A-U-01–A-U-09: 9 IDs.
- Gate namespace P0–P10: 11 IDs.
- RV namespace: 22 parent IDs + 13 component IDs = 35 IDs.

### 5.2 Coverage result

| Crosswalk | Forward coverage | Reverse coverage | Finding |
|---|---|---|---|
| B-01–B-14 ↔ RV/P | Every blocker appears in the Stage 33A register and is linked to RV/gate controls | Some blocker-to-RV/gate references are only grouped or prose shorthand | PARTIAL; exact tuples needed |
| 18 U-* ↔ B/A/P/RV | All 18 canonical IDs appear in the Stage 33A evidence register and Stage 32O crosswalk | Template mappings exist; not all approval/gate/acceptance edges are represented as unique typed edges | PARTIAL |
| A-U-01–A-U-09 ↔ U/RV/P | All nine approval IDs appear with decision subject and status | A-U-08/A-U-09 separation is explicit; A-U-06/A-U-07 have the U-ALL-02 ordering defect above | PARTIAL / G-03 |
| P0–P10 ↔ B/RV/U/A | All 11 gate IDs appear with scope and current state | P6/P10 outgoing edges contradict gate prerequisites; P8 activity target needs distinct node; P9 target is unmodeled | FAIL / G-01/G-02/G-05 |
| RV-01–RV-22 ↔ B/U/A/P | All 22 RV parent requirements and 13 components represented | RV-17/RV-19 and RV-18/RV-20 are clarified but final typed edges and applicability tuples incomplete | PARTIAL |

The 32O crosswalk is a mapping index, not a complete edge list. It must not be used to infer missing edge direction. A final closure requires every crosswalk row to resolve to at least one exact typed edge or an explicit `NO-EDGE` rationale.

## 6. Evidence state-machine transition verification

### 6.1 Transition checks

| Transition/rule | Result | Required guard |
|---|---|---|
| SPECIFIED → SUBMITTED | VALID | Artifact received; immutable ID/version assigned |
| SUBMITTED → PROVENANCE-VERIFIED | VALID | Origin, source/version, digest, size, signature/time basis and custody checked |
| SUBMITTED → REJECTED | VALID | Failure reason and evidence recorded; new version required |
| PROVENANCE-VERIFIED → SCOPE-VERIFIED | VALID | Exact candidate/runtime/build/query/role/fixture/scope match |
| PROVENANCE-VERIFIED → REJECTED/INDETERMINATE | VALID | Provenance conflict vs unavailable/ambiguous data distinguished |
| SCOPE-VERIFIED → REVIEW-PENDING | VALID | Valid acceptance criteria and independent reviewer/authority prerequisites |
| REVIEW-PENDING → ACCEPTED | CONDITIONAL | Criterion-level decision by competent acceptance authority; reviewer report alone is not approval |
| REVIEW-PENDING → REJECTED/INDETERMINATE | VALID | Reason, criterion and residual uncertainty recorded |
| ACCEPTED → SUPERSEDED/REVOKED | VALID | New immutable version or documented revocation; downstream impact analysis mandatory |
| REJECTED/INDETERMINATE → new SUBMITTED version | VALID | New version/digest; prior record retained; no overwrite |

### 6.2 Missing guards to add

1. **Expiry:** acceptance may become stale when a policy, CRL, certificate, trusted timestamp, reviewer appointment, access grant or operational readiness expires.
2. **Revocation propagation:** revocation of trust root, signer, authority or custodian must invalidate every dependent signature/receipt/approval, not just the directly linked evidence.
3. **Atomic freeze:** RV-10B/RV-11B/RV-12B must be committed as one logical snapshot or a manifest of mutually bound digests with explicit partial/failure state; a partially written set is never FROZEN.
4. **Reopen:** an accepted finding or gate must have an explicit REOPENED/SUSPENDED state when its underlying evidence or authorization is invalidated.
5. **Indeterminate distinction:** INDETERMINATE must not be conflated with REJECTED; unknown/incomplete visibility is not proof of a negative fact.
6. **Decision identity:** every transition to ACCEPTED or gate-PASSED must bind a verified authority/delegation and a distinct-person check where required.
7. **No self-approval:** evidence producer, implementation author, grant author or reviewer cannot accept their own work where independence/separation is required.

**State-machine result:** base transitions are coherent as a lifecycle sketch, but transition guards and invalidation propagation are incomplete. Not implementation-ready.

## 7. Corrective amendment required before any adoption review

Stage 33A requires a proposal correction set:

- Remove P6 → RV-08/RV-09/RV-10A/RV-11A/RV-12A. Replace with RV-08/RV-09 and B-08/B-09 → P6; P6 may gate later activities.
- Remove P10 → RV-17/RV-18/RV-20. Replace with the accepted review/closure artifacts and B-13 disposition → P10.
- Remove U-ALL-02-final → A-U-07. Introduce U-ALL-02A pre-decision disposition package and U-ALL-02B final signed record; only U-ALL-02A → A-U-07 → U-ALL-02B.
- Split U-* artifact nodes from item-acceptance decision/state nodes; approvals do not create or alter artifact bytes.
- Introduce ACT-RV19 as a separate review activity node; P8 authorizes that activity, not RV-19 readiness.
- Mark RV-05S as candidate-scope-only, not appointment/access authority.
- Replace every range and “as applicable” shorthand with finite typed edge tuples and a recorded applicability rationale.
- Add expiry, revocation propagation, atomic freeze, reopen/suspend and authority identity guards to the state machine.
- Add exact P9 disposable activity node and separate A-U-08 implementation-proposal / A-U-09 production-inspection activity nodes, each with explicit negative/no-authority defaults.

## 8. Governance and status preservation

No statuses change:
- Stage 32N remains controlling and unamended.
- B-01–B-14 remain outstanding.
- All 18 U-* evidence IDs remain OPEN.
- A-U-01–A-U-07 remain OPEN; A-U-08/A-U-09 remain NOT AUTHORIZED.
- P0 remains NOT SATISFIED; P9/B-14 remains NOT GRANTED; P7/P8/P10 remain NOT PREPARED or NOT AUTHORIZED as applicable.
- 30L A-01 remains NOT PREPARED; 30L A-04 remains BLOCKED — F02 OPEN.
- 30N remains FAIL / NO-GO.
- T-01–T-10 remain blank.
- No reviewer appointment, identity verification, access, handoff, evidence acquisition, evidence acceptance, test execution, script/build/query, credential use, production access, production inspection, implementation, CI/database change, migration, merge or deployment is authorized or performed.
- Preserve `NODE_ENV=test` and the disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`; never weaken or bypass.

## 9. Audit conclusion and next stage

**Stage 33B result: NODE INVENTORY RECONCILES (87); CROSS-REGISTER COVERAGE PARTIAL; EDGE-CONSISTENCY FAILS (P6/P10 DIRECTION AND U-ALL-02/A-U-07 ORDERING); RV-19 ACTIVITY NODE UNDER-SPECIFIED; STATE MACHINE NEEDS ADDITIONAL GUARDS; NO DAG PASS CLAIM.**

**Next recommendation — Stage 2AZ.3.33C: Corrected Typed-Edge Register and Independent Cycle Re-Run.** Apply only the proposal corrections in §7, create finite edge tuples for every top-level node relationship, include ACT-RV19 and U-ALL-02A/B, then independently run topological sorting and strongly connected component checks. Publish the exact node/edge counts, residual indegree/cycle members, forward-edge verification, and bidirectional crosswalk exceptions. If any unresolved cycle or untyped dependency remains, retain FAIL/PARTIAL and do not submit an amendment for adoption.

**STAGE 2AZ.3.33B COMPLETE — 87 TOP-LEVEL NODE INVENTORY RECONCILED; INDEPENDENT EDGE REVIEW FOUND MATERIAL DIRECTION/ORDERING DEFECTS; CORRECTION SET SPECIFIED; CROSS-REGISTER AUDIT PARTIAL; STATE-MACHINE GUARDS INCOMPLETE; NO DAG PASS; NOT ADOPTED; ALL GOVERNING STATUSES UNCHANGED; 30N FAIL / NO-GO REMAINS ACTIVE.**
