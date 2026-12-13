# Production Read-Only Inspector — Corrected Roadmap Execution-Entry and Outstanding Gate Register

Stage: **2AZ.3.31D — CONSOLIDATED DOCUMENTARY GATE REGISTER**
Branch: `work/wp-01-owner-isolation-stage-2ae`
Basis: 30Y blocker assessment; original 30Z roadmap; 31A audit; 31B corrective reconciliation; 31C independent documentary verification; canonical 29U dossier; 30N exit-gate report; 30L activity authorization matrix.
Disposition: **REGISTER RECORDED FOR PLANNING AND GOVERNANCE ONLY. 30N FAIL / NO-GO REMAINS ACTIVE. NO TEST, EVIDENCE ACQUISITION, CREDENTIAL PROVISIONING, PRODUCTION ACCESS, IMPLEMENTATION, MERGE OR DEPLOYMENT IS AUTHORIZED.**

## 1. Purpose and authority

This register consolidates the corrected roadmap's remaining gates, canonical evidence mappings, required approval decisions, activity controls, dependencies and conditions for any future reconsideration of the global NO-GO.

It is an index and planning aid. It does not replace or amend canonical 29U evidence definitions or approval roles, 30N's global exit-gate decision, 30L's A-01–A-14 activity matrix, or 31B's corrected P0–P10 dependency model. Where this register summarizes a controlling record, that record prevails.

Stage 31C closed 31A Q-01 and Q-02 only as documentary roadmap-sequencing defects. That closure does not satisfy P6/P7/P8/P9, close F01/F02/F03, complete evidence, appoint people, or lift 30N NO-GO.

## 2. Current decision snapshot

| Control | Current state | Meaning |
|---|---|---|
| Global evidence-acquisition exit gate (30N) | **FAIL / NO-GO** | No evidence-acquisition activity may proceed |
| F01 / F02 / F03 | OPEN | Technical findings remain unresolved |
| U-F01-01–U-F01-06 | OPEN | No canonical F01 evidence accepted |
| U-F02-01–U-F02-04 | OPEN | No canonical F02 evidence accepted |
| U-F03-01–U-F03-06 | OPEN | No canonical F03 evidence accepted |
| U-ALL-01 / U-ALL-02 | OPEN | No consolidated independent review or formal closure |
| A-U-01–A-U-07 | OPEN | Required canonical policy/technical/evidence approvals not recorded |
| A-U-08 | NOT AUTHORIZED | Future implementation proposal not approved |
| A-U-09 | NOT AUTHORIZED | Production inspection not approved |
| 30N B-14 / P9 | NOT GRANTED | No separate disposable-test authority |
| 30L A-07 / P6 | BLOCKED | Protected repository and custodian readiness not established |
| 30L A-08 / P8 | NOT PREPARED | Activity-specific runbook not prepared/approved |
| 30L A-09 / applicable P7 | NOT PREPARED | Operational readiness/window not established |
| 30L A-10–A-12 | NOT AUTHORIZED | Temporary access, acquisition and submission not authorized |
| 30L A-13 | NOT PREPARED | Independent evidence review not ready |
| 30L A-14 / P10 closure | NOT AUTHORIZED | No finding closure authority |

No candidate, target, source, operator, reviewer, custodian, approver, technical profile, evidence repository, procedure or activity window is appointed/selected by this register.

## 3. Outstanding blocker register

The B-01–B-14 identifiers and meanings remain those of 30Y/30Z. Package references reflect the corrected 31B interpretation.

| Blocker | Required resolution / corrected package | Canonical evidence mapping | Approval / activity dependency | Current gate |
|---|---|---|---|---|
| B-01 Governance, purpose, scope and risk | P0: signed purpose, environment class, boundaries, exclusions, risk ownership and residual-risk process | U-ALL-01/02 as applicable; governance decision record under 30L A-01 | Owner decision; 30L A-01 | OPEN / NOT ESTABLISHED |
| B-02 F01 trust and revocation policy | P2: issuer/trust-root decision, explicit CRL-only or named supported alternative/additional mechanism, source/freshness/time/rotation/fail-closed policy | U-F01-01, U-F01-02 | A-U-02; PKI/security authority + DBA + owner; distinct approvers and common policy digest | OPEN |
| B-03 F01/F02 exact-runtime enforcement | P3-design then gated P3 execution: pre-connection preflight and exact-runtime revocation enforcement proof | U-F01-03–06; U-F02-01–04 as cross-bound | A-U-02/A-U-03; P6 + applicable P7 + P8 + P9 and global 30N reconsideration before any test | OPEN / TEST NOT AUTHORIZED |
| B-04 Runtime, TLS and build identity | P1: exact Node, driver, TLS component, OpenSSL/libpq if applicable, OS/image, versions, digests and build provenance | U-F02-01, U-F02-02, U-F02-03 | A-U-03; runtime owner + independent security reviewer + DBA + owner | OPEN |
| B-05 PostgreSQL compatibility/topology | P1: exact supported PostgreSQL versions/builds, topology and source-role profile | U-F02-01/U-F02-04 where bound; relevant version-bound test evidence | A-U-01; owner + DBA; 30L A-04 | OPEN |
| B-06 SQL registry and dependencies | P4-design: fixed SQL IDs/text digests, dependencies, output schemas, per-version support and side-effect review | U-F03-01, U-F03-02 | A-U-04; schema owner + DBA + independent security reviewer + owner; 30L A-05 | OPEN |
| B-07 Role, privilege and visibility proof | P5-design then gated P5 execution: dedicated non-owner role, complete effective privilege matrix and catalog visibility/completeness tests | U-F03-03–06 | A-U-05; DBA + independent security reviewer + owner; P6 + applicable P7 + P8 + P9 and global 30N reconsideration before tests | OPEN / TEST NOT AUTHORIZED |
| B-08 Protected evidence repository | P6: approved protected repository/configuration, exact intake path, access, encryption/key controls, tamper evidence, immutable audit, trusted time, backup/restore and retention | Evidence custody records supporting all U-F01/U-F02/U-F03 and U-ALL artifacts | 30L A-07; owner and applicable records/privacy/legal/security authorities; independent readiness review | BLOCKED |
| B-09 Custodian and custody controls | P6: named custodian/deputy, separation, intake verification, digest/signature, trusted time, immutable custody events and retention | Custody manifests/receipts for every future evidence artifact | 30L A-07/A-12; signed appointments and independent intake readiness | BLOCKED |
| B-10 Activity collection plan/runbook | P8: exact activity procedure, tools/versions, target, query hashes, allowlists, data minimization, limits, stop/abort process | Runbook and activity package; binds relevant canonical evidence IDs | 30L A-08; owner, DBA, PKI, system/security authorities as applicable; independent technical reviewer | NOT PREPARED |
| B-11 Operational readiness | P7: current backup/PITR/restore readiness as required, change coordination, monitoring, trusted time, incident/abort contacts and exact window | Time-bound operational attestations | 30L A-09; DBA, system owner, operations/security and owner | NOT PREPARED |
| B-12 Distinct-person approvals and exact activity authorization | P8: verified identities, role separation, exact-scope signed decisions and authorization record | Approval references and immutable authorization payload; not a substitute for canonical 29U approvals | 30L A-08/A-09 and activity-specific controls; required distinct approvers | NOT PREPARED |
| B-13 Independent evidence review and finding closure | P10: verify artifact provenance, original bytes, digests, completeness, criteria, limitations, contradictions and residual risk | U-ALL-01, U-ALL-02 plus all relevant U-F01/U-F02/U-F03 evidence | 30L A-13 then A-14; independent domain reviewers and required finding authorities + owner | NOT PREPARED / NOT AUTHORIZED |
| B-14 Separate disposable-test authority | P9: separate written authorization for each exact disposable test; preserve test-only guard | Test plan/revision/digest, environment identity, operator/reviewer/custodian, destination, scope, stop conditions and window | Separate authority; all P6/P7/P8 prerequisites and global 30N gate reconsideration required | NOT GRANTED |

## 4. Canonical evidence completion register

The following mappings are exact index references to canonical 29U. All remain **OPEN**; this register does not assert that any artifact exists or has been accepted.

| Canonical IDs | Required evidence package | Gate / dependency |
|---|---|---|
| U-F01-01 | Signed/versioned PKI trust and revocation mechanism decision, supported-stack basis, source, scope, freshness/outage/fail-closed semantics | P2; A-U-02 |
| U-F01-02 | CRL lifecycle/freshness, issuer coverage, maximum age, trusted time/skew, rotation and emergency revocation policy | P2; A-U-02 |
| U-F01-03 | Pre-connection preflight ordering and path/permission/parse/signature/issuer/time checks before connection or credentials | P3; P6/P7/P8/P9 before tests |
| U-F01-04 | Exact runtime TLS component and effective revocation loading/enforcement; no fallback/cache ambiguity | P3; A-U-03; P6/P7/P8/P9 before tests |
| U-F01-05 | Full canonical TLS negative-test package, including 29R §3.4 cases and rejection before credentials/query | P3; exact disposable test authorization and global gate |
| U-F01-06 | Rotation/emergency response evidence, including session and authorization invalidation behavior | P3; exact disposable test authorization and global gate |
| U-F02-01 | Runtime bill of materials: Node, driver, TLS, libpq/OpenSSL if applicable, OS/image, versions/digests | P1; A-U-03 |
| U-F02-02 | Lockfile, transitive dependencies, lifecycle scripts, build inputs and immutable build identity | P1; A-U-03 |
| U-F02-03 | Exact connection adapter security review: CA, chain, hostname/SNI, revocation and unsupported-option fail-closed behavior | P1/P3; A-U-03 |
| U-F02-04 | Full TLS positive/negative fixture matrix bound to exact runtime/build identity | P3; P6/P7/P8/P9 and global gate before tests |
| U-F03-01 | Fixed SQL registry, stable IDs/digests, dependencies, output schema and version support | P4; A-U-04 |
| U-F03-02 | Query dependency and side-effect review, including views/functions/operators/types/extensions/user code | P4; A-U-04 |
| U-F03-03 | DBA role/grant manifest: exact dedicated non-owner role, all grants/memberships/ownership/PUBLIC/elevated attributes and effective grants | P5; A-U-05 |
| U-F03-04 | Per-query/dependency privilege matrix for exact role and PostgreSQL version | P5; A-U-05 |
| U-F03-05 | Per-version catalog completeness fixtures for partitioning, inheritance, column types/states, indexes, constraints, sequences and unknown kinds | P5; gated tests |
| U-F03-06 | Visibility/completeness negative tests; hidden/denied/truncated/missing/duplicate/drift => INDETERMINATE; prohibit nextval/setval/equivalent mutation and broad grants | P5; gated tests |
| U-ALL-01 | Independent consolidated review of scope, digests, completeness, dependencies, findings and unresolved risks | P10 after valid custody intake; A-U-06 |
| U-ALL-02 | Formal finding-specific closure record with accepted criteria, justified exceptions and distinct signed approvers | P10 after independent review; A-U-07 |

The canonical 29R §3.4 TLS fixture matrix and F03 catalog/privilege completeness requirements remain controlling; this condensed table does not narrow them.

## 5. Approval and activity gate mapping

### 5.1 Canonical 29U approvals

| Approval | Decision | Required roles | Current state |
|---|---|---|---|
| A-U-01 | PostgreSQL major/minor support and update policy | Owner + DBA | OPEN |
| A-U-02 | Trust roots, revocation mechanism/source, freshness/time/rotation | PKI/security authority + DBA + owner; distinct approvers, same policy digest | OPEN |
| A-U-03 | Node/driver/TLS/OpenSSL stack and update policy | Runtime owner + independent security reviewer + DBA + owner | OPEN |
| A-U-04 | Exact SQL registry and dependency scope | Schema owner + DBA + independent security reviewer + owner | OPEN |
| A-U-05 | Dedicated role and effective privilege matrix | DBA + independent security reviewer + owner | OPEN |
| A-U-06 | Consolidated evidence package | Independent human security reviewer, independent of implementers/authors | OPEN |
| A-U-07 | Formal closure of F01/F02/F03 | Required finding authorities + owner; distinct-person rules | OPEN |
| A-U-08 | Future implementation proposal | Separate explicit owner decision | NOT AUTHORIZED |
| A-U-09 | Production inspection | Owner + DBA; exact target and time window | NOT AUTHORIZED |

30L A-01–A-14 are activity gates, not replacements or renumberings of A-U-01–A-U-09.

### 5.2 30L activity gates

| Activity | Required state/role in corrected path | Current state |
|---|---|---|
| A-01 owner scope/risk decision | Governance foundation before scoped planning | Not established in current 30N decision |
| A-02 PKI trust/revocation plan | F01 policy planning and approvals | BLOCKED — F01 OPEN |
| A-03 runtime/TLS identity plan | Exact runtime/build profile | BLOCKED — F02 OPEN |
| A-04 PostgreSQL compatibility plan | Exact version/topology | BLOCKED — F02 OPEN |
| A-05 SQL registry/dependency plan | Fixed query and dependency contract | BLOCKED — F03 OPEN |
| A-06 role/privilege plan | Exact least-privilege/effective-grant design | BLOCKED — F03 OPEN |
| A-07 protected repository/custodian | P6 must be ready before evidence generation | BLOCKED |
| A-08 collection method/runbook | P8 activity-specific preparation and review | NOT PREPARED |
| A-09 operational readiness/window | Applicable P7 current and time-bound | NOT PREPARED |
| A-10 temporary access | Separate narrowly scoped access decision, expiry/revocation | NOT AUTHORIZED |
| A-11 evidence acquisition | Separate activity-specific authorization; not permitted under current NO-GO | NOT AUTHORIZED |
| A-12 seal/submit artifacts | Authorized activity and protected intake required | NOT AUTHORIZED |
| A-13 independent evidence review | Complete custody package and independent reviewer | NOT PREPARED |
| A-14 finding closure | Evidence acceptance and signed finding-specific closure | NOT AUTHORIZED |

## 6. Corrected execution-entry logic

The 31B dependency correction, independently verified in 31C, is binding for roadmap interpretation:

1. **Planning only:** P0/P1 and the P2/P3-design and P4/P5-design work may prepare specifications and decision packages without invoking scripts, builds, tests, databases, credentials, external systems or operational procedures.
2. **Custody first:** P6 must be fully approved, configured and independently checked before any activity expected to generate canonical evidence. This includes exact protected repository/intake path, custodian/deputy, access separation, trusted time, integrity/digest/signature, immutable audit, retention and intake readiness.
3. **Operational readiness:** applicable P7 must be current for the exact environment/activity/window.
4. **Runbook and approvals:** P8 must be exact-activity, versioned, reviewed and carry all required domain/owner approvals and distinct-person checks.
5. **Separate test authority:** P9 must be a separately signed, exact-scope disposable-test authorization for each test. It binds environment, activity, plan/revision/digest, identities, candidate/configuration and applicable version/role/query/fixture, reviewer, custodian, protected destination, scope, limits, stop conditions and time window. A-U-08, chat approval, roadmap approval, branch commit or CI history is not P9.
6. **Global gate:** even a complete P6/P7/P8/P9 package does not bypass 30N. No test may begin while the controlling global NO-GO remains active. A formal reconsideration must be performed by the required authorities using current, verifiable evidence and explicit decision record.
7. **Evidence lifecycle:** only after separately authorized activity may artifacts enter protected custody under 30L A-12; then independent review under A-13/P10; then finding-specific closure under A-14 with canonical A-U-06/A-U-07 as applicable.
8. **Production separation:** production access/inspection remains separately prohibited absent A-U-09 and the applicable 30L authorizations for exact target/window. Disposable-test authority never grants production authority.

The P6 + applicable P7 + P8 + P9 conditions are conjunctive pre-execution prerequisites, not a self-executing permission. Unknown, missing, stale, conflicting, incomplete or unverifiable items mean BLOCKED/INDETERMINATE.

## 7. Conditions for any future 30N NO-GO reconsideration

A future review may consider changing the global decision only after current, verifiable records demonstrate all applicable conditions in 30N §6, including:

- [ ] Accountable owner, purpose, environment class, exact scope, exclusions and risk decision are formally recorded.
- [ ] Required technical candidate/version/topology decisions and canonical A-U-01–A-U-05 approvals are completed for the exact proposed scope.
- [ ] F01/F02/F03 planning artifacts and dependencies are complete and independently reviewable; no unsupported stack, query, role or policy assumptions remain.
- [ ] P6/30L A-07 protected evidence repository, intake, custodian/deputy, trusted time, integrity, immutable audit and retention are established and independently checked before any evidence-producing activity.
- [ ] Applicable P7/30L A-09 operational readiness and exact window are current.
- [ ] P8/30L A-08 activity-specific runbook, scope, limits, data minimization, stop conditions and distinct-person approvals are complete.
- [ ] Separate P9/30N B-14 written authorization is issued for the exact proposed disposable test; the existing test-only guard is unchanged.
- [ ] The accountable authorities formally reconsider and explicitly disposition the global 30N NO-GO; this register or a prepared package cannot do so.
- [ ] Any access, evidence acquisition and submission have their own required 30L A-10/A-11/A-12 decisions; none is inferred from test authorization.
- [ ] Evidence is independently reviewed under A-13 and only then considered for finding-specific A-14 closure and canonical A-U-06/A-U-07 approval.

These are conditions for a future decision review, not a claim that they are currently satisfied. This register itself does not change any state.

## 8. Explicit prohibitions and preservation requirements

Until separately authorized by the required decision-makers:
- No scripts, builds, tests, database queries, evidence generation/acquisition/submission, credential provisioning, certificates, production access/connections, implementation, CI/database changes, migrations, role/grant changes, merge or deployment.
- Do not weaken, bypass, repurpose or route around the existing `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`.
- Do not treat a local log, Git commit, CI result, documentation PASS or AI-generated review as canonical protected evidence, human approval or production assurance.
- Do not infer that a disposable test permits production inspection.
- Preserve original 30Z, 31A, 31B, 31C, canonical 29U, 30N and 30L as historical/controlling records; future changes must be additive and explicitly reconciled.

## 9. Stage 31D completion criteria

This stage is complete only as a documentary register if:
- all B-01–B-14 blockers are represented without silently closing any;
- canonical 18 evidence IDs and 9 approval IDs are mapped without changing definitions or states;
- 30L activity controls are kept distinct from canonical approvals;
- corrected P6/P7/P8/P9 execution-entry conjunction and P10 evidence lifecycle are explicit;
- 30N NO-GO and all prohibitions are preserved; and
- source records remain unchanged.

No technical test, evidence acquisition, human approval or readiness decision is part of this stage.

## 10. Final disposition

**STAGE 2AZ.3.31D COMPLETE — CONSOLIDATED CORRECTED ROADMAP EXECUTION-ENTRY AND OUTSTANDING GATE REGISTER RECORDED. B-01–B-14 REMAIN OUTSTANDING; ALL 18 CANONICAL EVIDENCE ITEMS REMAIN OPEN; A-U-01–A-U-07 REMAIN OPEN; A-U-08/A-U-09 REMAIN NOT AUTHORIZED; 30L ACTIVITY GATES RETAIN THEIR EXISTING STATES; 30N FAIL / NO-GO REMAINS ACTIVE. 31A Q-01/Q-02 ARE CLOSED ONLY AS DOCUMENTARY ROADMAP-SEQUENCING DEFECTS. NO TEST, EVIDENCE ACQUISITION, CREDENTIAL PROVISIONING, PRODUCTION ACCESS, IMPLEMENTATION, MERGE OR DEPLOYMENT IS AUTHORIZED.**
