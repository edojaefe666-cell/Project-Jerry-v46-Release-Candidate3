# Stage 2AZ.3.33E — Clause-Extracted 92-Node Dependency Crosswalk and Independent Cycle Audit

**Disposition: DEPENDENCY REGISTER EXPANDED; FINITE PROPOSED GRAPH CYCLE-CHECKED; CONTROLLING DEPENDENCY APPLICABILITY STILL INCOMPLETE; NOT ADOPTION-READY; NO AUTHORITY GRANTED.**

## 1. Scope and source precedence

This stage re-fetched and reconciled:
- Controlling Stage 32N dependency matrix (blob `6fad5932663e1608a9304f1f6868f191e3e93225`).
- Stage 33A external prerequisite/evidence lifecycle proposal (blob `7de687ed3451efe243673a23206b2586ef6be7b2`).
- Stage 33C typed-edge correction (blob `8910cd593eb1d67c42b3d0173eba07da6c98a55a`).
- Stage 33D normalized graph (blob `2fa80bc34357374fe5791bee0b7cf8546235cdd2`).
- Existing implementation traceability before amendment (blob `15af08db5e0333291ad9d6ba568e4c76300f889d`).

Stage 32N remains controlling. Stage 33A/33C/33D are proposal and audit artifacts only. Their additional edges do not amend Stage 32N, accept evidence, close blockers, or grant authority.

## 2. Clause-by-clause dependency extraction

### 2.1 RV-17

Stage 32N states RV-17 depends on “RV-02–RV-16 as applicable,” U-ALL-01 and RV-21. Stage 33A §4.2 provides a proposed finite expansion: the accepted U-ALL-01/T-09 review, frozen RV-10B/RV-11B/RV-12B package, individual RV-02–RV-16 records itemized in §4.1, RV-21, applicable A-U-01–A-U-05 decisions, relevant B-01–B-13 dispositions, P0–P8 records in required states, and distinct A-U-06 authority/identity. The register records those proposed edges separately and labels conditional applicability. It does not presume which domain approvals or blocker dispositions are applicable.

### 2.2 RV-19

Stage 32N states RV-19 depends on “RV-02–RV-16,” complete evidence and authorized access, with RV-01/RV-05 authority validation. Stage 33A §4.1 itemizes the proposed prerequisite records: RV-01/RV-21; competence and independence (RV-02/RV-03); RACI (RV-04); appointment and identity (RV-05/RV-06); confidentiality (RV-07); repository/custody (RV-08/RV-09); provenance and complete evidence (RV-10A/B, RV-11A/B); preliminary/final snapshot (RV-12A/B); criteria/protocol (RV-13A/B); separate least-privilege access (RV-14); trusted time/signature (RV-15); reporting route (RV-16A/B); applicable evidence, approvals, blockers and P0–P8; and a separate exact-scope review activity authorization.

The proposed graph corrects the activity direction: ACT-RV19 is a distinct authorization prerequisite to RV-19 activity; P8 readiness alone is not activity authorization. This replaces the backwards RV-19 → ACT-RV19 edge in Stage 33D with ACT-RV19 → RV-19, while retaining P8 → ACT-RV19 as a separate gate. No review activity is authorized by this documentary correction.

### 2.3 RV-22

Stage 32N explicitly requires RV-01–RV-21 “as applicable,” all P0–P10 prerequisites, and all B-01–B-14 dispositions. All eleven gate nodes and fourteen blocker nodes are individually enumerated as prerequisites in the proposed register. RV-01–RV-21 are also enumerated as conditional candidate edges, but this is not a finding that every RV row is applicable: Stage 32N does not define the applicability test or decision-maker for each row. That unresolved condition prevents a claim of complete dependency closure.

### 2.4 B/U/A/P cross-register expansion

The register adds finite, typed relationships from each B-01–B-14 node to its named evidence, approval, gate and RV controls where Stage 33A §3.1/§3.4/§6.1 identifies them; maps U-F01/U-F02/U-F03 artifacts to the corresponding A-U-02/A-U-03, A-U-01/A-U-03, A-U-04 and A-U-05 decisions; and maps A-U-01–A-U-05 to the relevant final evidence package/snapshot only conditionally on scope. U-ALL-01 remains the independent review output and input to A-U-06/RV-17. U-ALL-02A and U-ALL-02B remain decomposition nodes of the single canonical U-ALL-02 item, not additional canonical evidence IDs.

P0–P8 proposed sequencing, P6/P7/P8 dependencies, P9 disposable-test separation and P10 downstream review/closure dependencies are represented without reversing the Stage 33C corrections. ACT-TEST is added as a separate proposed activity node so P9 is not confused with production or review activity.

## 3. Machine-readable graph

The JSON below is the complete proposed finite edge set audited in this stage. Every edge has exactly five fields: `from_id`, `to_id`, `edge_type`, `applicability_condition`, and `source_clause`. Nodes include the prior 91-node inventory plus ACT-TEST (92 total). Conditional edges remain conditional; they are not silently converted into satisfied prerequisites.

```json
{
  "schema": "jerry-inspector-typed-edge-register/v1",
  "status": "EXPANDED_PROPOSED_GRAPH_CONDITIONAL_APPLICABILITY_REMAINS",
  "nodes": [
    "RV-01",
    "RV-02",
    "RV-03",
    "RV-04",
    "RV-05",
    "RV-06",
    "RV-07",
    "RV-08",
    "RV-09",
    "RV-10",
    "RV-11",
    "RV-12",
    "RV-13",
    "RV-14",
    "RV-15",
    "RV-16",
    "RV-17",
    "RV-18",
    "RV-19",
    "RV-20",
    "RV-21",
    "RV-22",
    "RV-05S",
    "RV-10A",
    "RV-10B",
    "RV-11A",
    "RV-11B",
    "RV-12A",
    "RV-12B",
    "RV-13A",
    "RV-13B",
    "RV-16A",
    "RV-16B",
    "RV-20A",
    "RV-20B",
    "B-01",
    "B-02",
    "B-03",
    "B-04",
    "B-05",
    "B-06",
    "B-07",
    "B-08",
    "B-09",
    "B-10",
    "B-11",
    "B-12",
    "B-13",
    "B-14",
    "U-F01-01",
    "U-F01-02",
    "U-F01-03",
    "U-F01-04",
    "U-F01-05",
    "U-F01-06",
    "U-F02-01",
    "U-F02-02",
    "U-F02-03",
    "U-F02-04",
    "U-F03-01",
    "U-F03-02",
    "U-F03-03",
    "U-F03-04",
    "U-F03-05",
    "U-F03-06",
    "U-ALL-01",
    "U-ALL-02A",
    "U-ALL-02B",
    "A-U-01",
    "A-U-02",
    "A-U-03",
    "A-U-04",
    "A-U-05",
    "A-U-06",
    "A-U-07",
    "A-U-08",
    "A-U-09",
    "P0",
    "P1",
    "P2",
    "P3",
    "P4",
    "P5",
    "P6",
    "P7",
    "P8",
    "P9",
    "P10",
    "ACT-RV19",
    "ACT-IMPL",
    "ACT-PROD",
    "ACT-TEST"
  ],
  "edges": [
    {
      "from_id": "RV-21",
      "to_id": "RV-01",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-21",
      "to_id": "RV-04",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-21",
      "to_id": "RV-05S",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-21",
      "to_id": "RV-08",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-21",
      "to_id": "RV-09",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-21",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-21",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-21",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-01",
      "to_id": "RV-05S",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-01",
      "to_id": "RV-02",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-01",
      "to_id": "RV-03",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-01",
      "to_id": "RV-05",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-01",
      "to_id": "RV-06",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-01",
      "to_id": "RV-13A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-01",
      "to_id": "RV-16A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-01",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-04",
      "to_id": "RV-05S",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-04",
      "to_id": "RV-03",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-04",
      "to_id": "RV-05",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-04",
      "to_id": "RV-13A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-04",
      "to_id": "RV-16A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-04",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-05S",
      "to_id": "RV-02",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-05S",
      "to_id": "RV-03",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-13A",
      "to_id": "RV-02",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-13A",
      "to_id": "RV-05",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-13A",
      "to_id": "RV-16A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-13A",
      "to_id": "RV-16B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-13A",
      "to_id": "RV-13B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-16A",
      "to_id": "RV-05",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-16A",
      "to_id": "RV-16B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-02",
      "to_id": "RV-05",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-03",
      "to_id": "RV-05",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-05",
      "to_id": "RV-06",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-05",
      "to_id": "RV-07",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-05",
      "to_id": "RV-14",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-05",
      "to_id": "RV-16B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-05",
      "to_id": "RV-13B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-06",
      "to_id": "RV-14",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-06",
      "to_id": "RV-16B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-07",
      "to_id": "RV-14",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-08",
      "to_id": "RV-09",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-08",
      "to_id": "RV-10A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-08",
      "to_id": "RV-11A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-08",
      "to_id": "RV-12A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-08",
      "to_id": "RV-15",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-08",
      "to_id": "RV-07",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-08",
      "to_id": "RV-14",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-09",
      "to_id": "RV-10A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-09",
      "to_id": "RV-11A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-09",
      "to_id": "RV-12A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-09",
      "to_id": "RV-15",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-09",
      "to_id": "RV-14",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-15",
      "to_id": "RV-10A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-15",
      "to_id": "RV-10B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-10A",
      "to_id": "RV-12A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-11A",
      "to_id": "RV-12A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-11A",
      "to_id": "RV-10B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-11A",
      "to_id": "RV-11B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-12A",
      "to_id": "RV-10B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-12A",
      "to_id": "RV-12B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-10B",
      "to_id": "RV-11B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-10B",
      "to_id": "RV-12B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-11B",
      "to_id": "RV-13A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-11B",
      "to_id": "RV-12B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-12B",
      "to_id": "RV-14",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-12B",
      "to_id": "RV-13B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-16B",
      "to_id": "RV-13B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-10A",
      "to_id": "RV-10",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-10B",
      "to_id": "RV-10",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-11A",
      "to_id": "RV-11",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-11B",
      "to_id": "RV-11",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-12A",
      "to_id": "RV-12",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-12B",
      "to_id": "RV-12",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-13A",
      "to_id": "RV-13",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-13B",
      "to_id": "RV-13",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-16A",
      "to_id": "RV-16",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-16B",
      "to_id": "RV-16",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-17",
      "to_id": "RV-20A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-19",
      "to_id": "RV-20A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-20A",
      "to_id": "RV-18",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-17",
      "to_id": "RV-20B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-19",
      "to_id": "RV-20B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-20A",
      "to_id": "RV-20B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-20A",
      "to_id": "RV-20",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-20B",
      "to_id": "RV-20",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-20",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Finite proposed dependency",
      "source_clause": "Stage 32Y §5 / Stage 33C §3"
    },
    {
      "from_id": "RV-19",
      "to_id": "U-ALL-01",
      "edge_type": "PRODUCES",
      "applicability_condition": "Independent review report artifact",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "U-ALL-01",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Report precedes consolidated decision",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "RV-17",
      "to_id": "A-U-06",
      "edge_type": "DECIDES",
      "applicability_condition": "Competent authority decision",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "RV-18",
      "to_id": "A-U-07",
      "edge_type": "DECIDES",
      "applicability_condition": "Competent closure decision",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "RV-20A",
      "to_id": "U-ALL-02A",
      "edge_type": "PRODUCES",
      "applicability_condition": "Pre-decision disposition artifact",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "A-U-07",
      "to_id": "RV-20B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Final signed record follows domain decision",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "P8",
      "to_id": "ACT-RV19",
      "edge_type": "SEPARATE-GATE",
      "applicability_condition": "Readiness is not activity authority",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "A-U-08",
      "to_id": "ACT-IMPL",
      "edge_type": "SEPARATE-GATE",
      "applicability_condition": "Denied by default",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "A-U-09",
      "to_id": "ACT-PROD",
      "edge_type": "SEPARATE-GATE",
      "applicability_condition": "Denied by default",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "B-14",
      "to_id": "P9",
      "edge_type": "SEPARATE-GATE",
      "applicability_condition": "Disposable test authorization not granted",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "RV-08",
      "to_id": "P6",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Repository readiness input",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "RV-09",
      "to_id": "P6",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Custody readiness input",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "B-08",
      "to_id": "P6",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Repository blocker closure",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "B-09",
      "to_id": "P6",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Custody blocker closure",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "P6",
      "to_id": "P7",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P7 depends on P6",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "P6",
      "to_id": "P8",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P8 depends on P6",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "B-13",
      "to_id": "P10",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Closure governance blocker",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "RV-17",
      "to_id": "P10",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Review decision precedes P10",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "RV-18",
      "to_id": "P10",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Closure decision precedes P10",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "RV-19",
      "to_id": "P10",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Independent review precedes P10",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "RV-20",
      "to_id": "P10",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Closure rollup precedes P10",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "A-U-06",
      "to_id": "P10",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Approval input to P10",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "A-U-07",
      "to_id": "P10",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Approval input to P10",
      "source_clause": "Stage 33C §3"
    },
    {
      "from_id": "B-01",
      "to_id": "P0",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-01",
      "to_id": "RV-01",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-01",
      "to_id": "RV-04",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-01",
      "to_id": "RV-21",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-01",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-02",
      "to_id": "U-F01-01",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-02",
      "to_id": "U-F01-02",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-02",
      "to_id": "U-F01-06",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-02",
      "to_id": "A-U-02",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-02",
      "to_id": "P2",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-02",
      "to_id": "RV-11",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-02",
      "to_id": "RV-13",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-03",
      "to_id": "U-F01-03",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-03",
      "to_id": "U-F01-04",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-03",
      "to_id": "U-F01-05",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-03",
      "to_id": "U-F02-04",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-03",
      "to_id": "P3",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-03",
      "to_id": "RV-11",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-03",
      "to_id": "RV-13",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "U-F02-01",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "U-F02-02",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "U-F02-03",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "U-F02-04",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "A-U-01",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "A-U-03",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "P1",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "RV-11",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "RV-12",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "RV-13",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-05",
      "to_id": "U-F02-01",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-05",
      "to_id": "U-F02-03",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-05",
      "to_id": "U-F02-04",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-05",
      "to_id": "A-U-01",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-05",
      "to_id": "P1",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-05",
      "to_id": "RV-11",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-05",
      "to_id": "RV-12",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-05",
      "to_id": "RV-13",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-06",
      "to_id": "U-F03-01",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-06",
      "to_id": "U-F03-02",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-06",
      "to_id": "A-U-04",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-06",
      "to_id": "P4",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-06",
      "to_id": "RV-11",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-06",
      "to_id": "RV-13",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-07",
      "to_id": "U-F03-03",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-07",
      "to_id": "U-F03-04",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-07",
      "to_id": "U-F03-05",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-07",
      "to_id": "U-F03-06",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-07",
      "to_id": "A-U-05",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-07",
      "to_id": "P5",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-07",
      "to_id": "RV-11",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-07",
      "to_id": "RV-13",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-07",
      "to_id": "RV-14",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-08",
      "to_id": "RV-08",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-09",
      "to_id": "RV-09",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-10",
      "to_id": "P8",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-10",
      "to_id": "RV-13B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-10",
      "to_id": "RV-16B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-10",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-11",
      "to_id": "P7",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-11",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-12",
      "to_id": "P8",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-12",
      "to_id": "RV-01",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-12",
      "to_id": "RV-03",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-12",
      "to_id": "RV-04",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-12",
      "to_id": "RV-05",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-12",
      "to_id": "RV-14",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-12",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-12",
      "to_id": "RV-18",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-12",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-13",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-13",
      "to_id": "RV-18",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-13",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-13",
      "to_id": "RV-20",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-14",
      "to_id": "P9",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Blocker-specific closure record is required before the linked evidence, approval, gate or RV control can be accepted; distinct decisions remain distinct.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-02",
      "to_id": "U-F01-01",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-02",
      "to_id": "U-F01-02",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-02",
      "to_id": "U-F01-06",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-03",
      "to_id": "U-F01-03",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-03",
      "to_id": "U-F01-04",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-03",
      "to_id": "U-F01-05",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-03",
      "to_id": "U-F02-04",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "U-F02-01",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "U-F02-02",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "U-F02-03",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "U-F02-04",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-05",
      "to_id": "U-F02-01",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-05",
      "to_id": "U-F02-03",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-05",
      "to_id": "U-F02-04",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-06",
      "to_id": "U-F03-01",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-06",
      "to_id": "U-F03-02",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-07",
      "to_id": "U-F03-03",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-07",
      "to_id": "U-F03-04",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-07",
      "to_id": "U-F03-05",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "B-07",
      "to_id": "U-F03-06",
      "edge_type": "SUPPORTS",
      "applicability_condition": "The blocker-specific artifact supports closure; artifact existence is not acceptance.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P0",
      "to_id": "P1",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P0",
      "to_id": "P2",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P0",
      "to_id": "P3",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P0",
      "to_id": "P4",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P0",
      "to_id": "P5",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P0",
      "to_id": "P6",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P0",
      "to_id": "P7",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P0",
      "to_id": "P8",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P1",
      "to_id": "RV-11B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P1",
      "to_id": "RV-13A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P2",
      "to_id": "RV-11B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P2",
      "to_id": "RV-13A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P3",
      "to_id": "RV-11B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P3",
      "to_id": "RV-13A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P4",
      "to_id": "RV-11B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P4",
      "to_id": "RV-13A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P5",
      "to_id": "RV-11B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P5",
      "to_id": "RV-13A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P6",
      "to_id": "RV-10A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P6",
      "to_id": "RV-11A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P6",
      "to_id": "RV-12A",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P6",
      "to_id": "RV-14",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P7",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P8",
      "to_id": "RV-14",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "P8",
      "to_id": "RV-16B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "The gate's own prerequisite decision must be satisfied before the dependent control can be accepted.",
      "source_clause": "Stage 33A §6.1; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F01-01",
      "to_id": "A-U-02",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F01-02",
      "to_id": "A-U-02",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F01-06",
      "to_id": "A-U-02",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F01-03",
      "to_id": "A-U-02",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F01-03",
      "to_id": "A-U-03",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F01-04",
      "to_id": "A-U-02",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F01-04",
      "to_id": "A-U-03",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F01-05",
      "to_id": "A-U-02",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F01-05",
      "to_id": "A-U-03",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F02-04",
      "to_id": "A-U-02",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F02-04",
      "to_id": "A-U-03",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F02-01",
      "to_id": "A-U-01",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F02-01",
      "to_id": "A-U-03",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F02-02",
      "to_id": "A-U-03",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F02-03",
      "to_id": "A-U-01",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F02-03",
      "to_id": "A-U-03",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F03-01",
      "to_id": "A-U-04",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F03-02",
      "to_id": "A-U-04",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F03-03",
      "to_id": "A-U-05",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F03-04",
      "to_id": "A-U-05",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F03-05",
      "to_id": "A-U-05",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-F03-06",
      "to_id": "A-U-05",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only the named evidence item(s) support this distinct approval; approval is not evidence acceptance.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "A-U-01",
      "to_id": "RV-11B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Only when the approval applies to the specific F01/F02/F03 evidence in the package; item-level scope and digest must match.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "A-U-01",
      "to_id": "RV-12B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Only when the approval applies to the frozen snapshot; exact approved digest and version must match.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "A-U-02",
      "to_id": "RV-11B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Only when the approval applies to the specific F01/F02/F03 evidence in the package; item-level scope and digest must match.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "A-U-02",
      "to_id": "RV-12B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Only when the approval applies to the frozen snapshot; exact approved digest and version must match.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "A-U-03",
      "to_id": "RV-11B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Only when the approval applies to the specific F01/F02/F03 evidence in the package; item-level scope and digest must match.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "A-U-03",
      "to_id": "RV-12B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Only when the approval applies to the frozen snapshot; exact approved digest and version must match.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "A-U-04",
      "to_id": "RV-11B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Only when the approval applies to the specific F01/F02/F03 evidence in the package; item-level scope and digest must match.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "A-U-04",
      "to_id": "RV-12B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Only when the approval applies to the frozen snapshot; exact approved digest and version must match.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "A-U-05",
      "to_id": "RV-11B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Only when the approval applies to the specific F01/F02/F03 evidence in the package; item-level scope and digest must match.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "A-U-05",
      "to_id": "RV-12B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Only when the approval applies to the frozen snapshot; exact approved digest and version must match.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "U-ALL-01",
      "to_id": "A-U-06",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Accepted independent review report is input to, but does not itself constitute, the A-U-06 decision.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "RV-20B",
      "to_id": "U-ALL-02B",
      "edge_type": "PRODUCES",
      "applicability_condition": "Final signed U-ALL-02 artifact is produced only after the A-U-07 domain decision; this is the final record decomposition node.",
      "source_clause": "Stage 33A §6.2; proposal only; controlling Stage 32N §6"
    },
    {
      "from_id": "ACT-RV19",
      "to_id": "RV-19",
      "edge_type": "SEPARATE-GATE",
      "applicability_condition": "A valid exact-scope review activity authorization under P8 is required before RV-19 activity; P8 alone is not authorization.",
      "source_clause": "Stage 33A §4.1(14), §6.1; Stage 33C §5; proposal only"
    },
    {
      "from_id": "RV-01",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-01",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-02",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-02",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-03",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-03",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-04",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-04",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-05",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-05",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-06",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-06",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-07",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-07",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-08",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-08",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-09",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-09",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-10A",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-10A",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-10B",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-10B",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-11A",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-11A",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-11B",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-11B",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-12A",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-12A",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-12B",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-12B",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-13A",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-13A",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-13B",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-13B",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-14",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-14",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-15",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-15",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-16A",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-16A",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-16B",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized in Stage 33A §4.1 as a prerequisite for independent review; parent/component sequencing preserved.",
      "source_clause": "Stage 33A §4.1(1)-(12); Stage 32N RV-19 row"
    },
    {
      "from_id": "RV-16B",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Explicitly itemized as the RV-17 package prerequisite in Stage 33A §4.2; subject to its listed accepted status.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "B-01",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if the blocker is relevant to the exact evidence/review scope; Stage 33A does not determine per-blocker applicability.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "B-01",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if relevant to the consolidated package scope; applicability remains to be established by competent authority.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "B-02",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if the blocker is relevant to the exact evidence/review scope; Stage 33A does not determine per-blocker applicability.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "B-02",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if relevant to the consolidated package scope; applicability remains to be established by competent authority.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "B-03",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if the blocker is relevant to the exact evidence/review scope; Stage 33A does not determine per-blocker applicability.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "B-03",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if relevant to the consolidated package scope; applicability remains to be established by competent authority.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if the blocker is relevant to the exact evidence/review scope; Stage 33A does not determine per-blocker applicability.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "B-04",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if relevant to the consolidated package scope; applicability remains to be established by competent authority.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "B-05",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if the blocker is relevant to the exact evidence/review scope; Stage 33A does not determine per-blocker applicability.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "B-05",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if relevant to the consolidated package scope; applicability remains to be established by competent authority.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "B-06",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if the blocker is relevant to the exact evidence/review scope; Stage 33A does not determine per-blocker applicability.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "B-06",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if relevant to the consolidated package scope; applicability remains to be established by competent authority.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "B-07",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if the blocker is relevant to the exact evidence/review scope; Stage 33A does not determine per-blocker applicability.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "B-07",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if relevant to the consolidated package scope; applicability remains to be established by competent authority.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "B-08",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if the blocker is relevant to the exact evidence/review scope; Stage 33A does not determine per-blocker applicability.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "B-08",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if relevant to the consolidated package scope; applicability remains to be established by competent authority.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "B-09",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if the blocker is relevant to the exact evidence/review scope; Stage 33A does not determine per-blocker applicability.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "B-09",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if relevant to the consolidated package scope; applicability remains to be established by competent authority.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "B-10",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if the blocker is relevant to the exact evidence/review scope; Stage 33A does not determine per-blocker applicability.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "B-10",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if relevant to the consolidated package scope; applicability remains to be established by competent authority.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "B-11",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if the blocker is relevant to the exact evidence/review scope; Stage 33A does not determine per-blocker applicability.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "B-11",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if relevant to the consolidated package scope; applicability remains to be established by competent authority.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "B-12",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional only: blocker disposition is required if and only if the blocker is relevant to the exact evidence/review scope; Stage 33A does not determine per-blocker applicability.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "U-F01-01",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F01-01",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "U-F01-02",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F01-02",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "U-F01-03",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F01-03",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "U-F01-04",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F01-04",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "U-F01-05",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F01-05",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "U-F01-06",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F01-06",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "U-F02-01",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F02-01",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "U-F02-02",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F02-02",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "U-F02-03",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F02-03",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "U-F02-04",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F02-04",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "U-F03-01",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F03-01",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "U-F03-02",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F03-02",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "U-F03-03",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F03-03",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "U-F03-04",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F03-04",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "U-F03-05",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F03-05",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "U-F03-06",
      "to_id": "RV-19",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is applicable to the exact review scope; no item is deemed accepted by this edge.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "U-F03-06",
      "to_id": "RV-17",
      "edge_type": "SUPPORTS",
      "applicability_condition": "Only when the canonical evidence item is in the frozen consolidated package and relevant to its criteria.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "A-U-01",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Only for domain findings in scope for which the named technical approval is applicable; exact scope mapping remains required.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "A-U-01",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Applicable A-U-01–A-U-05 decisions must be resolved for domains represented in the package.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "A-U-02",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Only for domain findings in scope for which the named technical approval is applicable; exact scope mapping remains required.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "A-U-02",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Applicable A-U-01–A-U-05 decisions must be resolved for domains represented in the package.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "A-U-03",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Only for domain findings in scope for which the named technical approval is applicable; exact scope mapping remains required.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "A-U-03",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Applicable A-U-01–A-U-05 decisions must be resolved for domains represented in the package.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "A-U-04",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Only for domain findings in scope for which the named technical approval is applicable; exact scope mapping remains required.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "A-U-04",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Applicable A-U-01–A-U-05 decisions must be resolved for domains represented in the package.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "A-U-05",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Only for domain findings in scope for which the named technical approval is applicable; exact scope mapping remains required.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N §6"
    },
    {
      "from_id": "A-U-05",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Applicable A-U-01–A-U-05 decisions must be resolved for domains represented in the package.",
      "source_clause": "Stage 33A §4.2; Stage 32N §6"
    },
    {
      "from_id": "P0",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in the state required by the approved governance sequence; no gate status is implied.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "P0",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in its required state before A-U-06 package decision.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "P1",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in the state required by the approved governance sequence; no gate status is implied.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "P1",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in its required state before A-U-06 package decision.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "P2",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in the state required by the approved governance sequence; no gate status is implied.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "P2",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in its required state before A-U-06 package decision.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "P3",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in the state required by the approved governance sequence; no gate status is implied.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "P3",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in its required state before A-U-06 package decision.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "P4",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in the state required by the approved governance sequence; no gate status is implied.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "P4",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in its required state before A-U-06 package decision.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "P5",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in the state required by the approved governance sequence; no gate status is implied.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "P5",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in its required state before A-U-06 package decision.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "P6",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in the state required by the approved governance sequence; no gate status is implied.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "P6",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in its required state before A-U-06 package decision.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "P7",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in the state required by the approved governance sequence; no gate status is implied.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "P7",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in its required state before A-U-06 package decision.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "P8",
      "to_id": "RV-19",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in the state required by the approved governance sequence; no gate status is implied.",
      "source_clause": "Stage 33A §4.1(13); Stage 32N RV-19 row"
    },
    {
      "from_id": "P8",
      "to_id": "RV-17",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "P0–P8 prerequisite record must be in its required state before A-U-06 package decision.",
      "source_clause": "Stage 33A §4.2; Stage 32N RV-17 row"
    },
    {
      "from_id": "RV-18",
      "to_id": "RV-20B",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Final signed U-ALL-02 follows domain closure decision; it is not a prerequisite to A-U-07.",
      "source_clause": "Stage 33A §4.3; Stage 33C §3"
    },
    {
      "from_id": "P0",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires all P0–P10 prerequisite decisions for global no-go reconsideration; this does not grant activity authority.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.4"
    },
    {
      "from_id": "P1",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires all P0–P10 prerequisite decisions for global no-go reconsideration; this does not grant activity authority.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.4"
    },
    {
      "from_id": "P2",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires all P0–P10 prerequisite decisions for global no-go reconsideration; this does not grant activity authority.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.4"
    },
    {
      "from_id": "P3",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires all P0–P10 prerequisite decisions for global no-go reconsideration; this does not grant activity authority.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.4"
    },
    {
      "from_id": "P4",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires all P0–P10 prerequisite decisions for global no-go reconsideration; this does not grant activity authority.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.4"
    },
    {
      "from_id": "P5",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires all P0–P10 prerequisite decisions for global no-go reconsideration; this does not grant activity authority.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.4"
    },
    {
      "from_id": "P6",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires all P0–P10 prerequisite decisions for global no-go reconsideration; this does not grant activity authority.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.4"
    },
    {
      "from_id": "P8",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires all P0–P10 prerequisite decisions for global no-go reconsideration; this does not grant activity authority.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.4"
    },
    {
      "from_id": "P9",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires all P0–P10 prerequisite decisions for global no-go reconsideration; this does not grant activity authority.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.4"
    },
    {
      "from_id": "P10",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires all P0–P10 prerequisite decisions for global no-go reconsideration; this does not grant activity authority.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.4"
    },
    {
      "from_id": "B-02",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires disposition of every B-01–B-14 blocker; disposition is not presumed closed.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.1"
    },
    {
      "from_id": "B-03",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires disposition of every B-01–B-14 blocker; disposition is not presumed closed.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.1"
    },
    {
      "from_id": "B-04",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires disposition of every B-01–B-14 blocker; disposition is not presumed closed.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.1"
    },
    {
      "from_id": "B-05",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires disposition of every B-01–B-14 blocker; disposition is not presumed closed.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.1"
    },
    {
      "from_id": "B-06",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires disposition of every B-01–B-14 blocker; disposition is not presumed closed.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.1"
    },
    {
      "from_id": "B-07",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires disposition of every B-01–B-14 blocker; disposition is not presumed closed.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.1"
    },
    {
      "from_id": "B-08",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires disposition of every B-01–B-14 blocker; disposition is not presumed closed.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.1"
    },
    {
      "from_id": "B-09",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires disposition of every B-01–B-14 blocker; disposition is not presumed closed.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.1"
    },
    {
      "from_id": "B-13",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires disposition of every B-01–B-14 blocker; disposition is not presumed closed.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.1"
    },
    {
      "from_id": "B-14",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Stage 32N requires disposition of every B-01–B-14 blocker; disposition is not presumed closed.",
      "source_clause": "Stage 32N RV-22 row; Stage 33A §3.1"
    },
    {
      "from_id": "RV-02",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-03",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-05",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-06",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-07",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-08",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-09",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-10",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-11",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-12",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-13",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-14",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-15",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-16",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-17",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-18",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "RV-19",
      "to_id": "RV-22",
      "edge_type": "PREREQUISITE",
      "applicability_condition": "Conditional applicability: Stage 32N says RV-01–RV-21 'as applicable'; exact inclusion must be decided and evidenced per RV row, not inferred by this enumeration.",
      "source_clause": "Stage 32N RV-22 row"
    },
    {
      "from_id": "P9",
      "to_id": "ACT-TEST",
      "edge_type": "SEPARATE-GATE",
      "applicability_condition": "Separate disposable-test activity node; P9/B-14 must be independently granted for exact disposable target/scope. No production implication.",
      "source_clause": "Stage 33A §3.4 and §6.1; Stage 32N §6"
    }
  ]
}
```

## 4. Independent graph checks

- Node count: 92.
- Edge count: 428.
- Edge types: {"PREREQUISITE":342,"PRODUCES":3,"DECIDES":2,"SEPARATE-GATE":6,"SUPPORTS":75}.
- Unknown endpoints: 0.
- Kahn processed: 92/92; residual nodes: 0.
- Tarjan nontrivial strongly connected components: 0.
- Duplicate (from, to, type) tuples: 0.
- Topological/cycle result: PASS for this enumerated proposed graph only.

This computation proves acyclicity only for the exact finite proposed edge set printed above. It does not prove that the set is the complete controlling graph, because applicability and some authority/evidence relationships remain unresolved.

## 5. Bidirectional cross-register audit and unresolved items

| Register | Coverage result | Remaining limitation |
|---|---|---|
| RV-01–RV-22 and components | All nodes present; RV-17/RV-19 expanded using Stage 33A §4 | Stage 32N's “as applicable” wording remains controlling; per-row authority/applicability decisions not defined |
| B-01–B-14 | All 14 nodes mapped to named controls | B-01–B-13 “as relevant” applicability to RV-17/RV-19 cannot be decided from Stage 32N; B-14 remains separate P9 test gate |
| 18 canonical U-* IDs | All 18 canonical IDs represented; U-ALL-02A/B are lifecycle subnodes | Evidence-to-finding applicability and acceptance state remain unproven; U-ALL-01 is an output of RV-19, not its prerequisite |
| A-U-01–A-U-09 | All nine decisions represented | A-U-01–A-U-05 domain applicability requires exact evidence scope; A-U-06/A-U-07 remain separate decisions; A-U-08/A-U-09 denied by default |
| P0–P10 | All eleven gates represented | Each gate still needs its own competent decision; no status is implied by graph presence |
| Activity nodes | ACT-RV19, ACT-IMPL, ACT-PROD and ACT-TEST represented | Each activity requires its own exact-scope authorization; no activity is authorized |

Specific unresolved closure items:
1. Stage 32N does not state the rule/authority for deciding which RV-02–RV-16 rows are “as applicable” to RV-17, nor how applicability is documented and independently checked.
2. Stage 32N does not define a blocker-by-blocker relevance decision for B-01–B-13 in RV-17/RV-19.
3. Stage 32N does not define the exact U-* evidence-to-finding scope matrix that determines which U-F01/U-F02/U-F03 artifacts must feed a given RV-19/RV-17 package.
4. RV-22 applicability of each RV-01–RV-21 item is unresolved despite the full candidate list being enumerated; the gate authority must decide and record applicability, exclusions and rationale.
5. A-U-01–A-U-05 are conditional domain decisions; exact applicability and immutable digest matching are not established by the matrix.
6. Identity, authority/delegation, expiry, revocation, trusted-time and signature-validation prerequisites are specified as required control content, but their actual authority records and digest-bound state nodes are not evidence in this graph.
7. P9/B-14 and ACT-TEST remain a distinct disposable-test path; A-U-09/ACT-PROD remains a distinct production path; A-U-08/ACT-IMPL remains a distinct implementation path.

No unsupported edge is invented to force a complete graph. The above gaps require a controlling-matrix amendment or explicit authoritative applicability records before a complete adoption-ready graph can be claimed.

## 6. State and non-execution boundary

No status changes: RV-01–RV-22 remain OPEN / NOT READY / BLOCKED as recorded; B-01–B-14 remain outstanding; all 18 canonical evidence IDs remain OPEN; A-U-01–A-U-07 remain OPEN; A-U-08/A-U-09 remain NOT AUTHORIZED; P0 remains NOT SATISFIED; P9/B-14 disposable-test authorization remains NOT GRANTED; 30L A-01 remains NOT PREPARED; 30L A-04 remains BLOCKED — F02 OPEN; 30N remains FAIL / NO-GO; T-01–T-10 remain blank.

No person was appointed; no authority/delegation was verified or granted; no access, evidence acquisition, evidence acceptance, testing, query, build, script, production activity, implementation, CI/database change, migration, merge or deployment was authorized or performed. Preserve the existing `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`; do not weaken or bypass it.

## 7. Next recommendation

Stage 2AZ.3.33F — prepare a proposed applicability-decision schema and row-by-row closure crosswalk for RV-17/RV-19/RV-22 and B/U/A/P mappings, explicitly identifying which fields require owner-reserved authority, independent verification, digest binding, expiry and revocation. Keep Stage 32N controlling until a competent authority approves any versioned amendment. No status or authorization changes.
