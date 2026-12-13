# Production Read-Only Inspector — Prioritized Blocker-Resolution Roadmap

Stage: **2AZ.3.30Z — DOCUMENTATION-ONLY ROADMAP**
Branch: `work/wp-01-owner-isolation-stage-2ae`
Inputs: 29U canonical evidence/approval dossier; 30N readiness NO-GO; 30Y consolidated gap assessment; 30L activity readiness/authorization matrix.
Disposition: **ROADMAP RECORDED; NO BLOCKER CLOSED; 30N NO-GO UNCHANGED; NO EXECUTION AUTHORIZED.**

## 1. Purpose and authority boundary

This roadmap sequences the 14 outstanding blockers B-01–B-14 from Stage 30Y into dependency-based work packages. It identifies required outputs, responsible authority roles, acceptance criteria and explicit hold points. It is a planning aid, not a project authorization, appointment, technical selection, evidence acceptance or readiness certification.

The canonical 29U dossier remains the sole evidence/approval index. Its exact evidence definitions and approval states control. The 30N report remains the readiness decision. The 30L A-01–A-14 activity matrix remains the activity-specific planning/authorization structure. This roadmap does not replace or amend those records.

No individual is selected or appointed. Role labels below identify accountable authority categories only. No PKI mechanism, trust root, revocation source, Node/driver/TLS stack, PostgreSQL major/minor, endpoint, SQL registry, database role, evidence repository, source, target, method, operator, reviewer, custodian or time window is selected.

## 2. Roadmap rules

1. **Dependency order is mandatory:** a later work package cannot be treated as ready while its prerequisites are unresolved.
2. **Documentary work is not technical proof:** plans, templates, repository commits and AI-authored records do not satisfy technical evidence or human approval requirements.
3. **Exact identity binding:** evidence must bind to the precise candidate build, configuration, PostgreSQL version, role, query and fixture applicable to the claim.
4. **Independent human review:** the author/implementer cannot independently approve their own work. Required approvers must be verified natural persons with authority; distinct-person requirements remain applicable.
5. **Fail closed:** missing, stale, conflicting, unsupported, incomplete or unverifiable proof is BLOCKED or INDETERMINATE, never PASS.
6. **Separate activity authorization:** planning approval does not authorize testing, credential provisioning, evidence collection, access, production connection/query or implementation.
7. **No automatic progression:** completion of one package permits only review of its exit criteria, not automatic commencement of the next package.

## 3. Prioritized roadmap

| Priority / package | Blockers | Dependency and required work product | Responsible authority roles (not appointed) | Exit criteria / evidence mapping | Hold point |
|---|---|---|---|---|---|
| P0 — Governance and scope | B-01 | Define purpose, environment class, exact scope, exclusions, risk ownership, residual-risk process and target-selection rules in a signed immutable owner decision | Accountable project/service owner; delegated authority only if documented | Approved, versioned, digest-bound scope decision with verified signer and exact boundaries; informs all later approvals | No candidate selection or activity planning beyond templates until approved |
| P1 — Candidate/version governance | B-04, B-05 | Establish and review candidate identity records for runtime/build/TLS path and PostgreSQL support/topology; record update policy and exact identity. No candidate is chosen by this roadmap | Runtime/service owner; DBA/database owner; owner; independent security reviewer | U-F02-01, U-F02-02; A-U-01, A-U-03. Exact Node, driver, TLS/native library, OS/image, lockfile, lifecycle scripts, build/config digests and PostgreSQL major/minor/topology support record | Do not begin exact-stack tests or version-bound F03 work until identity and support scope are approved |
| P2 — F01 policy decision | B-02 | Resolve trust hierarchy, trust roots, authoritative revocation source, explicit CRL-only or specifically named supported alternative/additional mechanism, freshness, trusted time, skew, outage/fail-closed and rotation policy | PKI/security policy authority; DBA; owner | U-F01-01, U-F01-02; A-U-02. Signed/versioned policy and provenance; exact stack compatibility and distinct approvals | No policy assumption or revocation evidence acceptance before explicit decision |
| P3 — F01/F02 enforcement proof | B-03 | Produce pre-connection ordering proof, exact-runtime revocation configuration and complete applicable negative/rotation tests on the approved exact candidate; map every applicable 29R §3.4 case | Runtime technical authority; PKI/security authority; DBA; independent human security reviewer | U-F01-03–06; U-F02-03/U-F02-04; exact build/config digests, test IDs, results, reviewer disposition; A-U-02/A-U-03 | No credentials/query or evidence collection based on unproven revocation behavior; any fallback or ambiguity blocks |
| P4 — F03 query contract | B-06 | Define stable fixed SQL registry, exact text digests, dependencies, output schema/bounds, per-version support and side-effect review; exclude dynamic/unreviewed SQL and mutation | Schema/object owner; DBA; independent SQL/security reviewer; owner | U-F03-01/U-F03-02; A-U-04. Approved query/dependency manifest and independent no-side-effect review | No query execution or privilege matrix sign-off while registry/dependencies are unstable |
| P5 — F03 role and visibility proof | B-07 | Define dedicated non-owner role and complete effective privilege matrix; assess direct/inherited grants, admin options, ownership, PUBLIC and elevated attributes; exact-role disposable tests for each supported version; verify catalog completeness and INDETERMINATE behavior | DBA/database security administrator; schema owner; independent privilege/security reviewer; owner | U-F03-03–06; A-U-05. All nine privilege dimensions enumerated; exact role/version/query binding; positive/negative tests; hidden metadata never PASS; no broad grants or sequence mutation | No privilege expansion to force visibility; no live access or role/grant change under this roadmap |
| P6 — Evidence governance and custody | B-08, B-09 | Select and approve protected repository configuration/data location; establish access, encryption/key management, tamper evidence, immutable audit, trusted time, backup/restore, retention/legal hold/deletion/export; appoint custodian and deputy with separation-of-duties checks | Owner/evidence-governance or records authority; security; privacy/legal as applicable | Approved repository decision, configuration evidence, access/retention/audit proof, signed custodian/deputy appointments, custody SOP; supports U-ALL-01 and all evidence provenance | No evidence intake/transfer until repository and custody controls are approved |
| P7 — Operational readiness | B-11 | Establish current backup/PITR/restore readiness as applicable, monitoring, resource limits, change/failover coordination, incident contacts, trusted time and valid operational window | DBA; system/operations owner; owner; independent operations reviewer | Current signed operational attestations, restore-readiness proof, monitoring/abort contacts and time-bounded readiness record | Any stale backup, active incident/change/failover, missing contact or expired window blocks activity |
| P8 — Activity runbook and authorization package | B-10, B-12 | Prepare a versioned activity-specific plan/runbook and bind exact source/target/environment, endpoint, query/tool/runtime/build hashes, data minimization, limits, method, window, operator, independent reviewer, custodian, stop/abort conditions and approvals | Owner; DBA; PKI/runtime/system authorities as applicable; appointed operator/reviewer/custodian only after verified appointment | 30L activity-specific records; signed distinct-person approvals bound to exact immutable plan/digests, activity, scope and time window | Still NOT AUTHORIZED until separate activity authorization is issued and validated |
| P9 — Disposable-test gate | B-14 | If disposable tests are proposed, obtain separate written authorization for exact disposable environment, test plan, identities, scope and window; preserve the existing test-only guard unchanged | Owner; DBA; runtime/security authorities as applicable | Activity-specific authorization record; exact test boundary; verified identities; guard-preservation confirmation | No scripts/builds/tests run until the separate authorization exists; no production endpoints/credentials |
| P10 — Evidence review and finding closure | B-13 | Only after independently authorized activity and artifact submission: verify digests, provenance, custody, completeness, exact scope, reproduce/inspect results, record exceptions and make finding-specific decisions | Independent human domain/security reviewer; PKI/DBA/runtime authorities; owner and required finding authorities | U-ALL-01/U-ALL-02; A-U-06/A-U-07; each U-F01/U-F02/U-F03 row reviewed and separately dispositioned; formal signed finding closure | No evidence acceptance or F01/F02/F03 closure by roadmap completion or AI assessment |

### 3.1 Dependency graph

`P0 → P1 → (P2 → P3) and (P4 → P5) → P6 → P7 → P8`

P9 is a separate gate before any disposable test activity; it does not automatically follow P8 and does not authorize production work. P10 follows only after an activity has been separately authorized and artifacts have been submitted through approved custody. The technical branches P2/P3 and P4/P5 may be planned in parallel only where their exact candidate/version dependencies and governance scope are already fixed; neither branch can be declared complete from planning documents alone.

## 4. Canonical evidence and approval cross-reference

### Evidence rows — all remain OPEN

- F01: U-F01-01, U-F01-02, U-F01-03, U-F01-04, U-F01-05, U-F01-06.
- F02: U-F02-01, U-F02-02, U-F02-03, U-F02-04.
- F03: U-F03-01, U-F03-02, U-F03-03, U-F03-04, U-F03-05, U-F03-06.
- Consolidated: U-ALL-01, U-ALL-02.

29U's complete artifact descriptions control. U-F01-05 and U-F02-04 must map every applicable 29R §3.4 TLS fixture and exact build/config identity. U-F03-03/U-F03-04 must cover CONNECT; schema USAGE/CREATE; table SELECT and write privileges; sequence privileges; routine EXECUTE; direct/inherited memberships and admin options; ownership; PUBLIC grants; and superuser/elevated attributes. U-F03-05/U-F03-06 must establish catalog visibility/completeness and INDETERMINATE outcomes for unknown/hidden/incomplete metadata. No broad grants or mutating sequence operations are acceptable.

### Approval rows

| Approval | Decision | State | Roadmap dependency |
|---|---|---|---|
| A-U-01 | PostgreSQL major/minor support and update policy | OPEN | P1 |
| A-U-02 | Trust-root/revocation/source/freshness/time/rotation policy | OPEN | P2/P3 |
| A-U-03 | Node/driver/TLS/OpenSSL stack and update policy | OPEN | P1/P3 |
| A-U-04 | Exact SQL registry and dependency scope | OPEN | P4 |
| A-U-05 | Dedicated role and effective privilege matrix | OPEN | P5 |
| A-U-06 | Consolidated evidence package | OPEN | P10 |
| A-U-07 | Formal closure of F01/F02/F03 | OPEN | P10 |
| A-U-08 | Future implementation proposal | NOT AUTHORIZED | Separate future decision; outside roadmap authority |
| A-U-09 | Any production inspection | NOT AUTHORIZED | Separate owner + DBA authorization for exact target/window; outside roadmap authority |

Approvals A-U-01–A-U-07 must be genuine human approvals from the roles specified in 29U, with verified authority, distinct-person checks, exact revision/digest and scope. No roadmap row supplies or implies an approval.

## 5. 30L activity controls remain independent

The 30L A-01–A-14 matrix remains the controlling activity-planning structure. The following distinctions must be preserved:
- A-01–A-09 are planning/readiness work items and remain subject to their own prerequisites and status.
- A-10 temporary access, A-11 evidence acquisition and A-12 evidence submission are **NOT AUTHORIZED** without separate exact-scope approvals.
- A-13 independent review is not performed until valid evidence exists and is in custody.
- A-14 finding closure is not authorized by this roadmap and requires all criteria, independent review and formal approvals.
- The 30L authorization template must be completed separately for each activity; no blanket authorization is valid.

## 6. Roadmap completion criteria

This roadmap itself is complete when the sequence, dependencies, authority roles, canonical evidence/approval mappings and hold points are recorded and fetch-back verified. That documentary completion does not close B-01–B-14.

A future roadmap-progress review should update each blocker only from its required source evidence and signed human disposition. Do not change OPEN/NOT SELECTED/NOT APPOINTED/NOT AUTHORIZED labels because a task was discussed, drafted, committed or approved for planning.

## 7. Current state and non-execution statement

| Item | State |
|---|---|
| 30Y blockers B-01–B-14 | Outstanding; no closure asserted |
| P0–P10 roadmap packages | Sequenced for planning; none authorized for execution |
| F01/F02/F03 | OPEN |
| All canonical U-F01/U-F02/U-F03/U-ALL rows | OPEN |
| A-U-01–A-U-07 | OPEN |
| A-U-08/A-U-09 | NOT AUTHORIZED |
| Evidence-acquisition exit gate 30N | FAIL / NO-GO |
| Human appointments/approvals | Not made or inferred |
| Evidence repository/custody | Not selected/appointed |
| Disposable tests | No new authorization; existing test-only guard must remain unchanged |
| Production credentials/access/connections/queries | NOT AUTHORIZED |
| Implementation, CI/database changes, migration, merge, deployment | NOT AUTHORIZED |

No evidence was acquired, submitted or accepted. No scripts, builds, lifecycle hooks, tests, database queries or operational procedures were run. No credentials/certificates were provisioned; no production endpoint/data was accessed. No candidate, person, policy, source, target, method, role, repository or window was selected. No implementation, CI/database change, migration, role/grant change, merge or deployment was performed or authorized.

## 8. Final disposition

**STAGE 30Z COMPLETE AS A DOCUMENTATION-ONLY PRIORITIZED ROADMAP. P0–P10 SEQUENCE AND DEPENDENCIES RECORDED; B-01–B-14 REMAIN OUTSTANDING; F01/F02/F03 AND ALL CANONICAL EVIDENCE ROWS REMAIN OPEN; A-U-01–A-U-07 OPEN; A-U-08/A-U-09 NOT AUTHORIZED; 30N EVIDENCE-ACQUISITION NO-GO UNCHANGED. NO PERSON/CANDIDATE APPOINTED/SELECTED AND NO ACTIVITY AUTHORIZED.**
