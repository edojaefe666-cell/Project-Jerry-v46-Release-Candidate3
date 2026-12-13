# Production Read-Only Inspector — Documentation-to-Evidence Readiness Handoff

Stage: **2AZ.3.30T — DOCUMENTATION-ONLY READINESS HANDOFF**
Branch: `work/wp-01-owner-isolation-stage-2ae`
Governing records: 29T finding closure requirements; 29R PostgreSQL/TLS compatibility design; 29U consolidated evidence and approval dossier; 30N consolidated evidence-acquisition exit gate; 30P/30R crosswalks; 30S final crosswalk verification.
Disposition: **HANDOFF STRUCTURED; EVIDENCE ACQUISITION REMAINS NO-GO; F01/F02/F03 OPEN; ALL EVIDENCE ROWS OPEN; A-U-01–A-U-07 OPEN; A-U-08/A-U-09 NOT AUTHORIZED; NO ACTIVITY AUTHORIZED.**

## 1. Purpose and authority boundary

This handoff translates the completed documentation crosswalk into an organized inventory of evidence still required, prerequisite dependencies, accountable authority roles, and the documentary conditions for a future readiness reconsideration. It is a planning and traceability aid only.

It does not collect, generate, submit, accept or validate technical evidence. It does not appoint a person, select a technical candidate, approve a policy, grant credentials, authorize a disposable test, permit a production connection/query, authorize implementation, or change the 30N NO-GO decision. Role labels below identify required authority categories only; no natural person is selected or presumed.

The 29U dossier remains the sole canonical evidence/approval register. This handoff does not create substitute evidence IDs, alter register states, or treat a document/commit/CI result as approval.

## 2. Current source-of-truth status

| Control/register | Current status | Meaning for this handoff |
|---|---|---|
| 30N evidence-acquisition gate | **NO-GO** | No evidence collection or credential provisioning |
| F01 — PKI / certificate revocation | **OPEN** | Policy, exact-runtime enforcement and independent proof outstanding |
| F02 — runtime / TLS / PostgreSQL compatibility | **OPEN** | Exact runtime/build, version policy and TLS proof outstanding |
| F03 — SQL registry / visibility / least privilege | **OPEN** | Query registry, role matrix and exact-role/version proof outstanding |
| U-F01-01–U-F01-06 | **OPEN** | No F01 evidence artifact submitted/accepted in the canonical register |
| U-F02-01–U-F02-04 | **OPEN** | No F02 evidence artifact submitted/accepted in the canonical register |
| U-F03-01–U-F03-06 | **OPEN** | No F03 evidence artifact submitted/accepted in the canonical register |
| U-ALL-01 and U-ALL-02 | **OPEN** | Consolidated review/closure artifacts outstanding |
| A-U-01–A-U-07 | **OPEN** | Required approval decisions remain unresolved/unrecorded |
| A-U-08 | **NOT AUTHORIZED** | Future implementation proposal is not authorized |
| A-U-09 | **NOT AUTHORIZED** | Production inspection is not authorized |

“OPEN” is not a PASS, submission or acceptance. “NOT AUTHORIZED” is an authorization state, not an evidence state. Evidence submission, independent acceptance, finding closure, implementation authorization and production-inspection authorization remain separate decisions.

## 3. Evidence handoff inventory

The following rows map the canonical 29U evidence IDs to their minimum content and prerequisite dependencies. These are requirements, not assertions that the artifacts exist.

| Canonical IDs | Required artifact/content | Required source authority / review | Dependencies before artifact can be meaningfully produced |
|---|---|---|---|
| U-F01-01 | Signed/versioned revocation policy: explicit CRL-only or specifically supported alternative; issuer hierarchy, source, applicability, freshness/max-age, trusted time/clock skew, outage/fail-closed behavior, rotation and emergency invalidation | PKI/security authority; DBA and owner approval as applicable | Owner scope/risk; exact candidate TLS/runtime capability identified before selecting a mechanism |
| U-F01-02 | Trust-anchor/issuer and authoritative revocation-source inventory, provenance, ownership and rotation records | PKI/security authority; independent security review | U-F01-01 policy direction; source/provider and custody authority identified |
| U-F01-03 | Protected revocation-material retrieval/staging/validation/lifecycle procedure, exact loaded-material proof and session/authorization invalidation behavior | PKI/security and runtime/service owner; independent review | U-F01-01/02; protected storage, trusted time, access and operational ownership |
| U-F01-04 | Exact-runtime pre-connection enforcement design and configuration proof; ordering before authentication/credential transmission | Runtime/service owner and PKI/security authority; DBA review | F02 runtime/TLS identity and approved F01 policy |
| U-F01-05 | Positive/negative certificate, chain, hostname/SAN, validity, trust, revocation and CRL fixture evidence | Authorized independent security reviewer; runtime/PKI authorities | Exact immutable runtime/build; approved policy; separate written disposable-test authorization |
| U-F01-06 | Freshness, outage, rotation, emergency revocation, rollback and no-fallback/negative-test evidence; independent F01 assessment | PKI/security authority and independent reviewer; owner decision | U-F01-01–05; exact runtime and approved test scope |
| U-F02-01 | Immutable runtime BOM: source commit, OS/container/image, Node, package manager, driver, native/bundled libpq, OpenSSL/TLS linkage and build identity | Runtime/service owner; independent security/build review | Candidate identity and owner-approved compatibility scope |
| U-F02-02 | Dependency/build provenance: lockfile and integrity, transitive graph, lifecycle scripts/content digests, allow/deny/execution policy, build inputs/toolchain and output digest binding | Runtime/build owner; independent reviewer | U-F02-01; exact package manager/build process; scripts not executed as part of this handoff |
| U-F02-03 | Connection-adapter security review: TLS-only, peer chain and hostname identity, SNI/trust-root behavior, no downgrade/fallback/endpoint switching, GSS/socket considerations | Runtime/service owner and security/PKI authority; DBA review | U-F02-01/02; F01 policy and exact TLS implementation identity |
| U-F02-04 | Exact-build TLS/CRL positive and negative fixture results, including mismatch, trust, validity, revocation, configuration and runtime identity cases | Independent security reviewer; runtime/PKI authority | U-F01 policy and U-F02-01–03; separate disposable-test authorization |
| U-F03-01 | Versioned fixed SQL registry: stable query IDs, exact SQL hashes, dependencies, supported-version scope, output schema, bounds and completeness contract | DBA/schema owner; independent SQL/security reviewer | Approved database/object scope and PostgreSQL compatibility policy |
| U-F03-02 | Per-query dependency, side-effect and SQL safety review; prohibited constructs and helper/view/function dependency disposition | Independent SQL/security reviewer; DBA/schema owner | U-F03-01 exact query text and dependency manifest |
| U-F03-03 | Dedicated non-owner inspector role manifest: identity, memberships/admin options, direct/inherited/PUBLIC grants, elevated attributes, ownership and effective privileges | DBA; owner approval; independent reviewer | U-F03-01/02; exact server/version scope; no role or grant changes by inspector |
| U-F03-04 | Query × object/dependency × PostgreSQL version × exact role privilege matrix, including all applicable privilege dimensions | DBA/schema owner; independent reviewer | U-F03-01–03; approved role and object scope |
| U-F03-05 | Per-version catalog fixtures and completeness/visibility coverage, stable test IDs and expected schemas | DBA and test authority; independent reviewer | Exact supported PostgreSQL versions/minor policy; U-F03-01/04 |
| U-F03-06 | Exact query × version × exact-role disposable positive/negative test results for privileges, PUBLIC, membership, elevated attributes, ownership, catalog visibility and completeness | Separate test authority; DBA/runtime/security approvals as applicable; independent reviewer | U-F03-01–05; exact-role test plan; separate written disposable-test authorization |
| U-ALL-01 | Consolidated evidence manifest/index with immutable artifact digests, provenance, custody history and completeness/reproducibility accounting | Evidence-governance/records authority and appointed custodian; independent reviewer | All relevant F01/F02/F03 evidence submitted; approved protected repository and trusted-time/audit controls |
| U-ALL-02 | Consolidated independent review, cross-finding dependency assessment and finding-specific closure decision package | Independent domain reviewers; DBA/PKI/security authorities; owner | U-ALL-01 complete; all finding-specific evidence accepted; distinct-person approvals |

## 4. Approval and authorization handoff

Approval IDs remain exactly as defined in 29U. The following role mapping is descriptive; it does not identify or appoint individuals.

| Approval IDs | Required decision category | Minimum decision boundary | Current state |
|---|---|---|---|
| A-U-01 | Owner purpose, scope, risk and exclusions | Exact objective, environment, scope, exclusions, risk owner and window | OPEN |
| A-U-02 | PKI/security revocation-policy decision | Explicit mechanism, trust/issuer/source, freshness, trusted time and fail-closed rules | OPEN |
| A-U-03 | Runtime/service identity and security configuration | Exact runtime/build/TLS stack and configuration attestation | OPEN |
| A-U-04 | DBA/database scope and operational approval | Exact PostgreSQL scope/version/topology, SQL registry, role/privilege matrix and transaction boundaries | OPEN |
| A-U-05 | Evidence repository, records and custody approval | Protected repository, location, access, integrity/audit, retention, backup/restore, custodian | OPEN |
| A-U-06 | Activity/runbook and operational readiness | Exact activity plan, operator/reviewer, source/target, method, limits, abort/incident and window | OPEN |
| A-U-07 | Independent review / evidence acceptance and finding decision as specified by 29U | Independent domain review, accepted evidence and explicit finding-specific disposition | OPEN |
| A-U-08 | Future implementation proposal | Separate owner decision after required reviews; not granted by this handoff | NOT AUTHORIZED |
| A-U-09 | Production inspection authorization | Separate owner + DBA authorization bound to exact target, scope, operator, reviewer, method and time window | NOT AUTHORIZED |

Required separation of duties remains in force: accountable owner and DBA approver must be distinct natural persons; operator and independent run reviewer must be distinct; implementers cannot independently approve their own work; signed approvals must bind the same canonical payload digest and exact scope. Delegation, if permitted by the governing dossier, must be documented before approval. No approval is inferred from silence, a prior stage approval, a commit or an AI-generated record.

A-U-08 and A-U-09 are not prerequisites to perform this documentation handoff; they remain explicitly unauthorized and cannot be inferred from completion of Stage 30T.

## 5. Ordered prerequisite and dependency sequence

The documentary dependency order is:

1. **Owner scope and risk (A-U-01):** establish the purpose, environment class, exclusions, accountable owner and scope before candidate selection.
2. **Candidate identity and policy decisions:** identify candidate PKI/trust/revocation, runtime/build/TLS, PostgreSQL version/topology, SQL registry, inspector role, evidence repository and trusted-time mechanisms. No candidate is selected by 30T.
3. **F02 exact runtime identity:** pin source, package manager, lifecycle scripts/policy, dependency graph, native/TLS libraries, OS/image and immutable build identity. The exact TLS implementation must be known before F01 enforcement can be meaningfully proven.
4. **F01 policy and enforcement design:** approve the revocation mechanism and policy against the exact runtime; define pre-connection validation, freshness, outage, rotation and emergency invalidation.
5. **F03 version/query/role contract:** approve exact PostgreSQL scope and update policy, static SQL registry/dependencies, exact dedicated role, privilege matrix and expected catalog visibility/completeness.
6. **Evidence repository and custody:** approve storage, data location, encryption/key management, access, immutable audit, trusted time, backup/restore, retention/exit and named custodian/deputy.
7. **Activity-specific test/collection plan:** define exact disposable environment, fixture/image digests, queries/tests, identities, bounds, method, window, logs/artifacts, abort conditions and cleanup. This is still a plan, not permission to execute.
8. **Separate written disposable-test authorization:** only after relevant owner, DBA, runtime and security approvals; exact test scope and window must be bound. Existing test-only guard must remain unchanged.
9. **Independent evidence review and acceptance:** verify provenance, completeness, exact scope, positive/negative results and custody. EVIDENCE SUBMITTED is not ACCEPTED; ACCEPTED is not finding closure.
10. **Finding-specific closure and owner decision:** close F01/F02/F03 only through the distinct review and approval process in 29T/29U.
11. **Separate implementation proposal decision (A-U-08):** not authorized by evidence acceptance or this handoff.
12. **Separate production inspection authorization (A-U-09):** requires its own exact-target/window owner + DBA authorization and all operational/recovery prerequisites. No production activity follows automatically from any earlier step.

The dependencies are not permission to start the next activity. Each execution activity requires its own separate authorization and current prerequisite verification.

## 6. Blocking conditions and stop rules

A future readiness review must preserve NO-GO if any applicable item is absent, stale, ambiguous, unsigned, unverifiable or scope-mismatched, including:

- owner purpose/risk/scope/exclusions or required domain authority decisions;
- exact candidate runtime, package manager, lifecycle script set/policy, build inputs or immutable artifact identity;
- approved revocation mechanism, issuer/source applicability, freshness/trusted-time policy or fail-closed behavior;
- exact PostgreSQL major/minor/update policy, primary/topology identity or bounded transaction design;
- fixed SQL registry/hash/dependencies/schema/bounds or exact-role privilege and visibility matrix;
- protected evidence repository, records policy, custodian, trusted time, audit integrity or recovery controls;
- distinct-person approvals, exact digest/scope binding, activity-specific authorization or independent reviewer;
- any missing query × supported version × exact role test cell, hidden catalog metadata, unknown dependency, privilege drift, truncation, pagination gap or incomplete artifact;
- any proposed use of production credentials/endpoints/data before separate production authorization.

No uncertainty may be promoted to PASS. Unknown/incomplete evidence remains OPEN, rejected or INDETERMINATE according to the governing source. Do not weaken, bypass or repurpose the existing disposable-test inspector guard.

## 7. Readiness reconsideration checklist

This is a checklist of documentary prerequisites for a future review only. It is not an execution checklist.

- [ ] A-U-01 owner purpose, scope, exclusions and risk decision recorded.
- [ ] Required candidate families identified and exact candidate identities pinned.
- [ ] A-U-02 signed/versioned PKI revocation policy recorded.
- [ ] F02 runtime BOM and lifecycle/build provenance bound to immutable output digest.
- [ ] A-U-03 runtime/TLS identity and security configuration attested.
- [ ] F01 exact-runtime positive/negative enforcement evidence produced under separate authorization and independently reviewed.
- [ ] PostgreSQL major/minor/update policy and source/topology scope approved.
- [ ] F03 fixed SQL registry, dependencies, schema, bounds and side-effect review accepted.
- [ ] A-U-04 DBA-approved exact-role manifest and complete privilege matrix recorded.
- [ ] Exact query × supported version × exact role test matrix fully populated and independently reviewed.
- [ ] A-U-05 protected repository, retention, audit, recovery and custodian approval recorded.
- [ ] A-U-06 activity-specific runbook and operational readiness evidence approved.
- [ ] A-U-07 independent evidence review and finding-specific decisions recorded.
- [ ] U-ALL-01/U-ALL-02 consolidated artifacts completed and accepted.
- [ ] A separate documentary review explicitly reconsiders 30N NO-GO; this handoff alone does not change it.

## 8. Preservation and non-authorization

This record is additive. It does not modify 29T, 29R, 29U, 30N, 30O, 30P, 30Q, 30R or 30S. It does not change the canonical evidence or approval register.

No evidence was acquired, created, submitted or accepted. No person was appointed. No policy, runtime, PostgreSQL minor, query, role, repository, custodian, operator, reviewer, source, target, method or window was selected. No lifecycle script, build hook, database query or test was run. No credential was provisioned. No production endpoint, certificate or data was accessed. No implementation, CI/database change, migration, repair, role/grant change, merge or deployment occurred or is authorized.

**Final disposition: STAGE 30T DOCUMENTATION-TO-EVIDENCE READINESS HANDOFF RECORDED; CANONICAL 29U IDS AND STATES PRESERVED; ALL PREREQUISITES AND DEPENDENCIES ORGANIZED; 30N NO-GO UNCHANGED; F01/F02/F03 OPEN; ALL EVIDENCE ROWS OPEN; A-U-01–A-U-07 OPEN; A-U-08/A-U-09 NOT AUTHORIZED; NO EVIDENCE ACQUISITION, TEST, IMPLEMENTATION OR PRODUCTION ACTIVITY AUTHORIZED.**
