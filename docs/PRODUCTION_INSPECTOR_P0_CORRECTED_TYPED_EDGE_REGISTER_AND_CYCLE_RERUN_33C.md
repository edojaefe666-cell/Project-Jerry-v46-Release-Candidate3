# Stage 2AZ.3.33C — Corrected Typed-Edge Register and Independent Cycle Re-Run

**Disposition: CORRECTION DELTA RECORDED; GRAPH VALIDATION INCOMPLETE / NOT PASSED; NO ADOPTION; NO AUTHORITY GRANTED.**

This stage corrects the known direction and identity defects from 33B. It deliberately does not claim a complete 91-node DAG proof: a re-run exposed unresolved endpoint expansion and the current register still lacks a fully enumerated, source-clause-complete edge set for every control. Stage 32N remains controlling.

## 1. Re-fetched source baseline and precedence

Re-fetched on branch `work/wp-01-owner-isolation-stage-2ae` before editing:

| Source | Blob SHA | Use |
|---|---|---|
| Stage 33A external prerequisite/state-machine register | `7de687ed3451efe243673a23206b2586ef6be7b2` | 87-node base inventory and proposed lifecycle |
| Stage 33B independent 87-node audit | `97facd36e2aca53717d2cac15f88b07cc40fe73c` | Findings requiring correction |
| Stage 32Y full RV graph proposal | `b3b73de7c9c71be13a3820b606d7979dcde41a34` | Proposed RV component edges |
| Stage 32N controlling matrix | `6fad5932663e1608a9304f1f6868f191e3e93225` | Controlling requirements; unchanged |
| Traceability before this stage | `5034a595fc1390272f17c78abdcec7aba76d6482` | Lineage |

Stage 33A's 87-node count is 35 RV parent/component nodes + 14 blockers + 18 canonical U evidence IDs + nine A-U approvals + 11 gates. Splitting canonical U-ALL-02 into U-ALL-02A and U-ALL-02B adds one node; adding ACT-RV19, ACT-IMPL and ACT-PROD adds three. The corrected proposal inventory is therefore **91 nodes**, pending detailed subnode normalization. These are proposed model nodes, not new canonical evidence IDs or granted authorities.

## 2. Corrected typed-edge tuple contract

Every edge must be stored as the exact five-field tuple:

`(from_id, to_id, edge_type, applicability_condition, source_clause)`

Allowed types: `PREREQUISITE`, `SUPPORTS`, `DECIDES`, `PRODUCES`, `REVIEWS`, `FREEZES`, `INVALIDATES`, `SEPARATE-GATE`.

No range shorthand, implicit transitive edge, bare “as applicable”, or edge without a named source clause is accepted. `SUPPORTS` does not mean `PREREQUISITE`; evidence artifact existence does not mean evidence acceptance; a gate/readiness decision does not authorize activity.

## 3. Corrected edge delta — exact tuples

| from_id | to_id | edge_type | applicability_condition | source_clause |
|---|---|---|---|---|
| RV-08 | P6 | PREREQUISITE | Always; repository-control readiness is a P6 input | Stage 33A §3.4; 33B finding |
| RV-09 | P6 | PREREQUISITE | Always; custody readiness is a P6 input | Stage 33A §3.4; 33B finding |
| B-08 | P6 | PREREQUISITE | Always; repository-control blocker closure required | Stage 33A §3.1/§3.4 |
| B-09 | P6 | PREREQUISITE | Always; custodian/deputy blocker closure required | Stage 33A §3.1/§3.4 |
| P6 | P7 | PREREQUISITE | P7 depends on accepted repository/custody foundation | Stage 33A §3.4; proposed ordering |
| P6 | P8 | PREREQUISITE | P8 readiness requires repository/custody foundation | Stage 33A §3.4; proposed ordering |
| B-13 | P10 | PREREQUISITE | P10 is downstream of review/closure governance | Stage 33A §3.1/§3.4 |
| RV-17 | P10 | PREREQUISITE | P10 follows consolidated package decision | Stage 33A §4.2/§3.4 |
| RV-18 | P10 | PREREQUISITE | P10 follows formal domain closure decision | Stage 33A §4.3/§3.4 |
| RV-19 | P10 | PREREQUISITE | P10 follows independent review | Stage 33A §4.1/§3.4 |
| RV-20 | P10 | PREREQUISITE | P10 follows closure-record roll-up | Stage 33A §4.3/§3.4 |
| A-U-06 | P10 | PREREQUISITE | A-U-06 decision is a prerequisite input, not an output of P10 | Stage 33A §3.3/§3.4 |
| A-U-07 | P10 | PREREQUISITE | A-U-07 decision is a prerequisite input, not an output of P10 | Stage 33A §3.3/§3.4 |
| RV-19 | U-ALL-01 | PRODUCES | Independent reviewer produces report artifact; no approval implied | Stage 33A §4.1 |
| U-ALL-01 | RV-17 | PREREQUISITE | Accepted independent review report required before consolidated review decision | Stage 33A §4.2 |
| RV-17 | A-U-06 | DECIDES | Competent, distinct authority makes A-U-06 decision after review | Stage 33A §4.2 |
| RV-17 | RV-20A | PREREQUISITE | Pre-decision disposition package follows consolidated review | Stage 33A §4.3 |
| RV-19 | RV-20A | PREREQUISITE | Pre-decision disposition package follows independent review | Stage 33A §4.3 |
| RV-20A | RV-18 | PREREQUISITE | Domain closure decision uses pre-decision package, not final closure record | Stage 33A §4.3; 32Y §4.3 |
| RV-18 | A-U-07 | DECIDES | Competent closure authority makes A-U-07; no final U-ALL-02 prerequisite | Stage 33A §3.3/§4.3 |
| RV-20A | U-ALL-02A | PRODUCES | Pre-decision disposition artifact is produced before A-U-07 | Stage 33A §4.3; 33B correction |
| A-U-07 | RV-20B | PREREQUISITE | Final closure record follows domain closure decision | Stage 33A §4.3; 33B correction |
| RV-17 | RV-20B | PREREQUISITE | Final signed closure follows consolidated review | Stage 33A §4.3 |
| RV-19 | RV-20B | PREREQUISITE | Final signed closure follows independent review | Stage 33A §4.3 |
| RV-20A | RV-20B | PREREQUISITE | Final signed closure follows pre-decision disposition | Stage 33A §4.3 |
| RV-20A | RV-20 | PREREQUISITE | Parent RV-20 roll-up waits for pre-decision component | Stage 32Y §4.3 |
| RV-20B | RV-20 | PREREQUISITE | Parent RV-20 roll-up waits for final signed component | Stage 32Y §4.3 |
| P8 | ACT-RV19 | SEPARATE-GATE | Exact activity authorization is separately required after readiness; P8 alone is insufficient | Stage 33A §4.1; 33B correction |
| RV-19 | ACT-RV19 | PREREQUISITE | Review activity authorization requires a qualified reviewer and accepted prerequisites | Stage 33A §4.1 |
| A-U-08 | ACT-IMPL | SEPARATE-GATE | Implementation activity remains denied absent explicit separate authorization | Stage 33A §3.3; 33B correction |
| A-U-09 | ACT-PROD | SEPARATE-GATE | Production activity remains denied absent explicit exact-scope authorization | Stage 33A §3.3; 33B correction |
| B-14 | P9 | SEPARATE-GATE | Disposable-test authority is distinct; currently NOT GRANTED | Stage 33A §3.1/§3.4 |

The table is the corrected delta, not a claim that it is the complete graph. The earlier 32Y RV register remains a proposal and must be normalized edge-by-edge into the five-field tuple contract before a full graph proof can be claimed.

## 4. Evidence artifact / acceptance-state separation

Canonical U evidence IDs remain 18 and OPEN. U-ALL-02 is decomposed for sequencing only:

1. `U-ALL-02A`: pre-decision finding-disposition package, corresponding to RV-20A.
2. `A-U-07` / `RV-18`: distinct domain-closure decision.
3. `U-ALL-02B`: final signed closure record, corresponding to RV-20B.
4. The canonical U-ALL-02 register entry is a roll-up of A/B components; neither component is accepted merely by existing.

For every U artifact, store artifact state separately from its acceptance/disposition record. A submitted, provenance-verified or scope-verified artifact is not accepted. Approval nodes remain decisions, not artifacts. No edge may run from final U-ALL-02B back to A-U-07 or RV-18.

## 5. RV-19 activity and candidate-scope boundary

- `ACT-RV19` is an explicit activity authorization record with its own exact reviewer identity, scope, permitted methods, expiry, stop conditions and competent authorizer.
- P8 readiness does not grant review activity authority.
- `RV-05S` remains a pre-appointment candidate-assessment scope artifact only. It is not RV-05 appointment, identity proof, access approval, disclosure permission, or activity authority.
- `ACT-IMPL` and `ACT-PROD` are separate denied-by-default activity nodes. A-U-08/A-U-09 are not implied by A-U-06/A-U-07 or P10.

## 6. Independent cycle re-run and limitations

The attempted 87-node Kahn run processed 87 registered nodes but reported four edge endpoints not present in that 87-node inventory: `ACT-RV19`, `ACT-IMPL`, `ACT-PROD`, and the split closure subnode `U-ALL-02B`. Therefore that run is **INVALID AS A DAG PROOF**: it operated on an incomplete vertex set, and its apparent zero-residual result must not be relied upon.

Corrected proposed vertex count is 91 (87 base + four expansion nodes). A valid rerun must:
- load all 91 unique nodes;
- normalize the full edge register, not just the correction delta;
- reject every unknown endpoint and duplicate tuple;
- compute Kahn topological elimination and Tarjan/Kosaraju strongly connected components;
- publish the exact edge list, topological order, SCC output and residual set;
- separately prove every controlling Stage 32N requirement has a corresponding proposed node/edge or a documented reason it is non-graphical.

No complete SCC result is claimed here. No DAG pass is claimed. The current result is **GRAPH VALIDATION INCOMPLETE / NOT PASSED**. The corrected delta itself removes the identified backward directions, but that is not a whole-graph proof.

## 7. State-machine hardening requirements

The lifecycle proposal must add the following guards before acceptance:
- **Expiry:** every appointment, access, evidence freshness assertion, approval, test authorization and activity authorization has an explicit expiry; expiry moves dependent decisions to EXPIRED/INDETERMINATE and blocks use.
- **Revocation propagation:** revoked signer, key, trust root, appointment, delegation, source or policy invalidates all dependent signatures, freezes and acceptance decisions by digest lineage.
- **Atomic freeze:** RV-10B/RV-11B/RV-12B final manifest/package/snapshot are committed as one compare-and-swap transaction against exact source versions; partial freeze is unusable.
- **Reopen/suspend:** new contradictory evidence, source drift, control failure, incident, expiry or revocation suspends the affected accepted state and reopens dependent review; no silent restoration.
- **Verified authority identity:** verify natural-person identity, role authority and delegation independently of repository authorship before each decision.
- **No-self-approval:** authors, implementers, grant authors and evidence producers cannot independently accept their own work; enforce distinct-person separation and record conflicts.
- **Change invalidation:** any changed upstream digest invalidates every downstream digest-bound state; invalidation is transitive, logged, and requires fresh review/decision.

## 8. Bidirectional cross-register audit

**Coverage remains PARTIAL.** Known mapping gaps that block a complete 91-node crosswalk:
- Each B-01–B-14 must map to its own exact RV closure record, canonical evidence artifact(s), acceptance/disposition record, approval decision (if any), gate and owner role. Stage 33A provides summaries, not a full bidirectional tuple register.
- Every one of the 18 canonical U IDs must map to artifact node, provenance/scope/review state, criterion, blocker, approval and gate; no artifact-to-approval edge may be misread as acceptance.
- A-U-01–A-U-09 need explicit authority identity/delegation, exact digest and decision-state nodes; A-U-08/A-U-09 remain denied by default.
- P0–P10 need exact input sets, output decision records and no reverse edges. P9 must remain disposable-only and separately authorized.
- RV-17/RV-19 must replace all “as applicable” references with a complete finite list of source-clause-backed edges. RV-22 needs a complete finite dependency set and a clear separation from execution authority.
- `ACT-RV19`, `ACT-IMPL`, `ACT-PROD` need exact actor, scope, method, target, time window, expiry, stop conditions and decision records before any activity can be considered.

## 9. Current status and safety boundary

No status is changed:
- Stage 32N remains controlling and unamended.
- B-01–B-14 remain outstanding.
- All 18 canonical U evidence IDs remain OPEN.
- A-U-01–A-U-07 remain OPEN; A-U-08/A-U-09 remain NOT AUTHORIZED.
- P0 remains NOT SATISFIED; P9/B-14 remains NOT GRANTED.
- 30L A-01 remains NOT PREPARED; 30L A-04 remains BLOCKED — F02 OPEN.
- 30N remains FAIL / NO-GO; T-01–T-10 remain blank.
- No reviewer appointment, access, evidence acquisition/acceptance, testing, query, production access, implementation, CI/database change, migration, merge or deployment was authorized or performed.
- Preserve existing `NODE_ENV=test` and disposable-database-name guard; do not weaken or bypass it.

**Stage 33C decision: CORRECTION DELTA DOCUMENTED; FULL GRAPH NOT VALIDATED; NOT ADOPTION-READY.**

## 10. Next stage

Stage 2AZ.3.33D should normalize all 91 vertices and every RV/B/U/A/P/ACT relationship into a single machine-readable, five-field typed-edge register; resolve all cross-register omissions; run independent Kahn and SCC algorithms on the exact same immutable edge set; and compare every proposed dependency against Stage 32N line-by-line. It must remain proposal-only and must not change any authority or status.
