# Production Read-Only Inspector — Exit-Gate Crosswalk Independent Documentation Verification

Stage: **2AZ.3.30Q — DOCUMENTATION-ONLY CROSSWALK VERIFICATION**
Subject: Stage 30P reconciliation addendum and its mapping to Stage 30O checks C-01–C-20.
Sources checked: 30P, 30O, 30N, 29T, 29R, 29U and the current implementation traceability record.
Branch: `work/wp-01-owner-isolation-stage-2ae`

**Verification disposition: PARTIAL COVERAGE — THE 30P C-01–C-20 MAPPING IS STRUCTURALLY COMPLETE AND PRESERVES THE GOVERNING SAFETY DECISIONS, BUT TWO ADDITIONAL SOURCE-RECONCILIATION DETAILS REQUIRE EXPLICIT MAPPING BEFORE THE CROSSWALK CAN BE CALLED FULLY COMPLETE.**

## 1. Authority, method and limitations

This is a separate documentation review of the committed 30P artifact against the fetched source documents. It checked the actual current branch contents, section references, source-of-truth hierarchy, finding states, evidence/approval IDs, compatibility boundaries, and whether 30P's summary requirements preserve the more detailed requirements in 29T, 29R and 29U.

This review is independent in the sense that it is a separately recorded comparison rather than relying on the 30P completion assertion. It is **not** an independent human security, PKI, DBA, legal, operational or implementation review. No human reviewer is appointed or represented as having approved these documents.

The 30P artifact, 30O audit, 30N report, 29T closure register, 29R design and 29U dossier were not modified by this review.

## 2. Verified alignments

### 2.1 Source authority and preservation

- 29T remains the detailed F01/F02/F03 closure requirements register.
- 29R remains the PostgreSQL/TLS compatibility and disposable test-design source.
- 29U remains the canonical evidence index, review sequence, approval register and closure record.
- 30P is a supplemental crosswalk; it does not replace the 29U evidence IDs, populate the evidence register or override normative requirements.
- 30N's evidence-acquisition **NO-GO** decision remains intact.
- F01, F02 and F03 remain **OPEN**.

### 2.2 Stage 30O check coverage

The 30P reconciliation contains an explicit C-01 through C-20 table. Each check is mapped to a specific section:
- C-01 → §2; C-02–C-05 → §§3.1–3.4;
- C-06–C-10 → §§4.1–4.5;
- C-11–C-16 → §§5.1–5.6;
- C-17–C-18 → §§6.1–6.2;
- C-19 → §7; C-20 → §8.

All 20 identifiers were found in both the 30O audit and the 30P reconciliation table. The associated sections exist and contain the mapped subject matter.

### 2.3 F01 alignment

30P preserves the approved-policy decision boundary, issuer/intermediate and indirect/partitioned applicability, freshness/trusted-time decisions, pre-connection validation order, exact CRL loading proof, protected staging/atomic replacement, emergency invalidation and fail-closed negative cases. This is consistent with the F01 requirements in 29T, the lifecycle contract and fixture set in 29R, and U-F01-01 through U-F01-06 in 29U. No policy values, CRL source or implementation are selected.

### 2.4 F02 alignment

30P preserves the exact runtime/TLS identity requirement, full chain and hostname/SAN identity verification, TLS-only/no-fallback behavior, prohibited downgrade/endpoint switching, GSS and Unix-socket boundaries, exact PostgreSQL candidate-version boundaries, primary-only source policy and one bounded SERIALIZABLE READ ONLY DEFERRABLE transaction. It also maps the major negative TLS fixture families from 29R §3.4 and 29U U-F02-04.

### 2.5 F03 alignment

30P preserves stable SQL IDs/hashes, version binding, dependency review, catalog coverage, SQL side-effect exclusions, dedicated non-owner role restrictions, privilege dimensions, identity and post-collection privilege checks, deterministic pagination and INDETERMINATE handling. It preserves the no-broad-grant/no-privilege-mutation boundary.

### 2.6 29U index and approvals

The following 29U evidence ID families were confirmed in the source dossier and are referenced by 30P:
- U-F01-01 through U-F01-06;
- U-F02-01 through U-F02-04;
- U-F03-01 through U-F03-06;
- U-ALL-01 and U-ALL-02.

The approval register contains A-U-01 through A-U-09, and 30P references that range. The underlying source states are not uniform: evidence rows are OPEN; A-U-01 through A-U-07 are OPEN; A-U-08 and A-U-09 are NOT AUTHORIZED. No row was changed by 30P or this review.

## 3. Additional reconciliation gaps

These are documentation crosswalk gaps, not evidence that a technical control failed. They are derived from direct comparison with 29T/29R/29U and should be added explicitly before treating 30P as a complete source-to-crosswalk mapping.

### Q-01 — Build lifecycle inputs are not fully explicit in the 30P runtime BOM

**Source requirement:** 29U U-F02-02 explicitly includes the lockfile, transitive dependency graph, build inputs and lifecycle scripts. 29T F02 requires exact dependency/build provenance and immutable runtime identity.

**30P location reviewed:** §4.1 lists package-lock integrity, transitive dependency graph, install/build lifecycle inputs, runtime libraries, OS/container image, source commit and build/configuration digests. It does not explicitly name package install/build lifecycle scripts or require their exact identity/behavior to be retained in the immutable BOM.

**Required correction:** explicitly include package-manager lifecycle scripts (including install/prepare/build hooks where applicable), their source and execution policy, and relevant build inputs in the F02 provenance record. Unknown or unpinned lifecycle behavior must remain a blocker. Do not run any scripts as part of this documentation correction.

### Q-02 — Exact-role, per-query, per-version test obligation needs explicit wording

**Source requirement:** 29T §5.2 requires exact-role disposable tests for every query on every supported PostgreSQL major/minor, together with positive and negative tests for direct/inherited grants, PUBLIC privileges, role membership, elevated attributes, ownership and catalog visibility restrictions. 29R's compatibility and query review sections require every approved query to be validated on every supported server version. 29U U-F03-03 through U-F03-06 index the DBA role/grant manifest, query-to-privilege matrix, catalog completeness package and visibility/completeness negative tests.

**30P locations reviewed:** §§5.1–5.5 describe the versioned query contract, visibility under the exact role, role restrictions and privilege rechecks. These statements are directionally consistent but do not expressly require a test result for **each registered query × each supported PostgreSQL major/minor × the exact dedicated role**, nor explicitly enumerate the direct/inherited/PUBLIC/elevated/ownership negative-test dimensions in the crosswalk.

**Required correction:** state this exact test-matrix obligation and require per-query test IDs, exact server minor/version identity, exact role identity, expected schema/completeness, direct and inherited grants, PUBLIC contribution, role membership/admin options, elevated attributes, ownership and visibility restrictions. Every unsupported/unknown or incomplete case must remain INDETERMINATE/rejected. No tests are authorized or run by this correction.

### Q-03 — Evidence and approval state summary should distinguish the two approval classes

**Source requirement:** 29U evidence index rows are OPEN. Approval rows A-U-01 through A-U-07 are OPEN, while A-U-08 (future implementation proposal) and A-U-09 (production inspection) are NOT AUTHORIZED.

**30P location reviewed:** §10 groups the 29U evidence and approval rows as remaining in their existing “OPEN / NOT AUTHORIZED” states. This is not a change to the underlying state, but it is less precise than the source table.

**Required clarification:** state separately that all evidence rows are OPEN; A-U-01 through A-U-07 are OPEN; and A-U-08/A-U-09 are NOT AUTHORIZED. This avoids implying that evidence rows or every approval row share one state.

## 4. Verification matrix

| Area | Result | Notes |
|---|---|---|
| C-01–C-20 explicit mapping | PASS | All 20 IDs mapped to existing 30P sections |
| 29T source authority and finding state | PASS | F01/F02/F03 remain OPEN |
| 29R TLS and PostgreSQL boundaries | PASS | Candidate/version and fail-closed rules preserved |
| 29U evidence ID families | PASS | All listed evidence ID families exist |
| 29U approval ID range | PASS | A-U-01 through A-U-09 exist |
| 29U approval-state precision | CLARIFICATION REQUIRED | Q-03 |
| F02 dependency/build provenance completeness | CLARIFICATION REQUIRED | Q-01 |
| F03 exact-role per-query/version test mapping | CLARIFICATION REQUIRED | Q-02 |
| 30N NO-GO and no-authorization boundary | PASS | No gate or authority was advanced |

## 5. Status and non-authorization boundary

This review does not close or accept any technical finding. It does not convert a documentation mapping into implementation proof, disposable test evidence, human approval or production readiness.

- F01, F02 and F03 remain **OPEN**.
- Evidence rows U-F01/U-F02/U-F03/U-ALL remain **OPEN**.
- Approval rows A-U-01 through A-U-07 remain **OPEN**.
- A-U-08 and A-U-09 remain **NOT AUTHORIZED**.
- Evidence acquisition remains **NO-GO** under 30N.
- No candidate, policy value, runtime, server minor, SQL registry, role, operator, reviewer, custodian, source, target, method or window is selected or appointed.
- No evidence acquisition, credential provisioning, production connection/query, implementation, test execution, CI change, database change, migration, repair, role/grant change, merge or deployment is authorized.
- The existing disposable-test inspector guard must remain unchanged.

**Final disposition: STAGE 30Q VERIFICATION RECORDED — 30P C-01–C-20 STRUCTURAL MAPPING CONFIRMED; TWO MATERIAL SOURCE-DETAIL MAPPINGS AND ONE STATE-LABEL CLARIFICATION REMAIN; 30N NO-GO PRESERVED; F01/F02/F03 OPEN; NO EXECUTION AUTHORIZED.**
