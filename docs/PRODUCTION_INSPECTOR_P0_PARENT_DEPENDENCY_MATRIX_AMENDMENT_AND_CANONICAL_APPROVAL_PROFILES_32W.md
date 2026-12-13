# Stage 2AZ.3.32W — P0 Parent Dependency Matrix Amendment Design, A-U-01–A-U-05 Canonical Role/Digest Profile Completion and Source Manifest Reconciliation

**Disposition: DESIGN PACKAGE RECORDED — PROPOSED AMENDMENT NOT ADOPTED.** This is documentary governance design only. It does not modify the controlling Stage 32N matrix, canonical dossier, status registers or authority.

## 1. Purpose and source basis

Stage 32V found that the controlling Stage 32N matrix still contains RV-13 → RV-16 and RV-16 → RV-13. Stage 32U supplied a component decomposition but expressly did not amend Stage 32N. This stage converts the design into an explicit proposed parent-matrix amendment, defines component-level acceptance semantics, completes A-U-01–A-U-05 role/digest/threshold requirements against the authoritative canonical dossier, and records exact source identities.

Sources re-fetched from branch `work/wp-01-owner-isolation-stage-2ae`:

| Source | Blob SHA | Controlling use |
|---|---|---|
| `docs/PRODUCTION_INSPECTOR_CONSOLIDATED_EVIDENCE_AND_APPROVAL_DOSSIER.md` | `c3b75383a0245f5130fdac1b0050f7bd7fa7ed2f` | Canonical evidence definitions and approval role/digest requirements |
| `docs/PRODUCTION_INSPECTOR_CANONICAL_EVIDENCE_APPROVAL_ID_CORRECTIVE_RECONCILIATION_30V.md` | `91f0eb61d0f2ae78124911f3341a276ea32741f3` | Confirms canonical dossier remains authoritative and unchanged |
| `docs/PRODUCTION_INSPECTOR_P0_REVIEWER_HANDOFF_GAP_DEPENDENCY_OWNERSHIP_AND_CLOSURE_CRITERIA_MATRIX_32N.md` | `6fad5932663e1608a9304f1f6868f191e3e93225` | Current documented RV parent dependencies pending authorized amendment |
| `docs/PRODUCTION_INSPECTOR_P0_INDEPENDENT_REVIEWER_APPOINTMENT_AND_EVIDENCE_HANDOFF_READINESS_GAP_REGISTER_32M.md` | `57cccdd385250dae56fe24a524b024087cb30324` | Historical per-RV baseline |
| `docs/PRODUCTION_INSPECTOR_P0_DEPENDENCY_CYCLE_CANONICAL_EVIDENCE_SEMANTICS_AND_APPROVAL_PROFILES_32U.md` | `3f34bdf26c0f4468e4313b0731af23d24752e0a7` | Prior proposed decomposition/profile design |
| `docs/PRODUCTION_INSPECTOR_P0_DEPENDENCY_GRAPH_CANONICAL_CROSSWALK_AND_APPROVAL_PROFILE_REVALIDATION_32V.md` | `90beaaf2fd4d391905bced3a4b3aff3fceed7333` | Prior internal audit and open findings |
| `docs/PRODUCTION_INSPECTOR_P0_REVIEWER_HANDOFF_CLOSURE_EVIDENCE_RECORD_TEMPLATES_AND_VERIFICATION_CHECKLIST_32O.md` before this addendum | `e028527ce5d7e6deb0700018b5aba5ea566bfec2` | Blank templates and previous addenda |

The canonical dossier defines U-F01-01 as the approved PKI/trust/revocation-mechanism decision, requiring owner + DBA + PKI/security approval. A-U-02 requires PKI/security authority + DBA + owner, distinct approvers and binding to the same canonical policy digest. The dossier defines mandatory role sets for A-U-01–A-U-05; the full role and criterion details are recorded below and in the Stage 32W template addendum.

## 2. Proposed Stage 32N parent-matrix amendment

### 2.1 Replace cyclic parent prerequisites with component acceptance states

This is a **proposal for a future authorized Stage 32N revision**, not a current change to Stage 32N.

| Parent gap | Component states | Proposed prerequisite / closure rule |
|---|---|---|
| RV-13 — acceptance criteria and review protocol | RV-13A baseline criteria accepted; RV-13B reviewer-specific protocol conformance accepted | RV-13A requires RV-01, RV-04, RV-21 and defined technical scope. RV-13B requires RV-13A, RV-16B, effective RV-05 appointment, exact reviewer scope and frozen applicable evidence manifest. Parent RV-13 closes only when both component records are accepted. |
| RV-16 — review report/escalation route | RV-16A baseline reporting/escalation requirements accepted; RV-16B reviewer-specific route accepted | RV-16A requires RV-13A. RV-16B requires RV-16A, RV-13A, effective RV-05 appointment and RV-06 identity/authority verification. Parent RV-16 closes only when both component records are accepted. |
| RV-02 — competence | Candidate-specific competence assessment | RV-01, RV-05 scope definition and RV-13A baseline criteria; does not require reviewer-specific RV-13B or parent RV-13 closure. |
| RV-03 — independence | Candidate-specific independence/conflict assessment | RV-01, RV-04, defined RV-05 scope and conflict rules. |
| RV-05 — appointment | Effective signed appointment | RV-01, RV-02, RV-03, RV-04, RV-13A and RV-16A. Does not depend on parent RV-13/RV-16 closure, which would reintroduce the cycle. |
| RV-16B — reviewer-specific route | Instantiated report/escalation workflow | RV-16A, RV-13A, effective RV-05 and RV-06. |
| RV-13B — reviewer-specific protocol conformance | Confirm protocol/report route matches approved baseline | RV-13A, RV-16B, exact reviewer scope and frozen applicable evidence manifest. |

### 2.2 Directed acyclic sequence

1. RV-21 and RV-01/RV-04 governance foundations.
2. RV-13A baseline measurable criteria, evidence sufficiency/rejection rules and review method.
3. RV-16A baseline report/escalation requirements derived from RV-13A.
4. RV-02 and RV-03 candidate-specific competence/independence assessments.
5. RV-05 appointment after RV-01/RV-02/RV-03/RV-04/RV-13A/RV-16A.
6. RV-06 identity/authority verification and other existing appointment protections.
7. RV-16B reviewer-specific reporting/escalation route after appointment and identity verification.
8. RV-13B reviewer-specific protocol conformance after RV-16B and frozen scope/manifest.
9. RV-13 and RV-16 parent roll-up acceptance only after both component records pass.
10. Downstream access, review, approvals, findings and global gate remain subject to every other applicable Stage 32N prerequisite and separate authorization.

Edges in the proposed graph: RV-13A → RV-16A; RV-13A/RV-16A → RV-02; RV-13A/RV-16A plus RV-01/RV-02/RV-03/RV-04 → RV-05; RV-05/RV-06/RV-16A → RV-16B; RV-16B/RV-13A/frozen scope → RV-13B. Parent RV-13 and RV-16 are roll-up states, not prerequisites for their own components. There is no parent edge RV-13 → RV-16 or RV-16 → RV-13.

**Important dependency integrity note:** This proposed sequence is designed to be acyclic, but the current controlling Stage 32N remains unchanged. Adoption requires a competent-authority approved, versioned amendment and impact review of RV-02, RV-05, RV-13, RV-16, RV-17–RV-20 and any affected crosswalks. Until then, the original parent-level cycle is still a live unresolved defect. No gap status is changed.

### 2.3 Component acceptance semantics

Each component requires its own versioned record, unique component reference, exact criterion set, owner role, scope, prerequisites, immutable evidence references/digests, criterion-by-criterion result, limitations, exceptions/dissent, decision (ACCEPT/REJECT/DEFER/CONDITIONAL), competent decision-maker/delegation, signature/trusted time, expiry/revocation and source-register update reference. Drafts and templates do not satisfy acceptance. Parent RV-13/RV-16 remain OPEN/BLOCKED unless both their components are accepted. Rejected, deferred, expired or revoked components keep the parent open. No downstream approval can self-close a parent gap.

## 3. Canonical A-U-01–A-U-05 role, digest and threshold completion

Common mandatory fields: canonical approval ID/subject; exact policy version and immutable digest; environment/scope/exclusions; criteria/version and measurable acceptance thresholds; evidence IDs/source versions/digests and sufficiency rules; per-criterion results; APPROVE/REJECT/DEFER/CONDITIONAL outcome; rationale/conditions/exceptions/residual-risk owner; competent authority/delegation proof; each signer's verified identity, role, distinct-person check and signature; trusted time; effective/expiry/review trigger; revocation/supersession; change-control triggers; canonical register update reference.

| Approval | Canonical mandatory roles | Independence / digest rule | Minimum acceptance thresholds |
|---|---|---|---|
| A-U-01 PostgreSQL major/minor support and update policy | Owner + DBA | Record actual verified identities and authority; satisfy distinct-person rules where applicable; any reviewer independent of author/implementer | Every candidate/deployed major/minor explicitly supported/unsupported/conditional; authoritative lifecycle/EOL basis; topology and compatibility evidence; patch cadence, emergency update, rollback, deprecation and exception/expiry rules. Unknown versions cannot be treated as supported. Bind evidence to exact runtime/version manifest. |
| A-U-02 trust root/revocation/CRL/time/rotation policy | PKI/security authority + DBA + owner | Distinct approvers as required by canonical dossier; all sign-offs bind the identical immutable canonical policy digest | Explicit signed/versioned choice of CRL-only or specifically named supported additional/alternative mechanism; issuer hierarchy/trust roots/source; CRL authenticity/freshness/max-age/next-update; trusted-time source/tolerance; fail-closed/outage behavior; rotation/emergency compromise/revocation; exact-stack compatibility and negative-case thresholds. U-F01-01 is the approved decision artifact and carries owner + DBA + PKI/security approval bound to the same digest. A draft proposal is not U-F01-01. |
| A-U-03 Node/driver/TLS/OpenSSL stack/update policy | Runtime owner + security reviewer + DBA + owner | Security reviewer independent of runtime implementer and policy author | Exact immutable Node/driver/libpq/TLS/OpenSSL/OS/container/image/build identity; supported combination matrix; minimum versions; provenance; vulnerability/patch cadence; TLS downgrade rejection; positive/negative compatibility evidence; expiry/retest triggers. Unknown components fail acceptance. |
| A-U-04 exact SQL registry/dependency scope | Schema owner + DBA + security reviewer + owner | Security reviewer independent of SQL authors and implementers | 100% in-scope query IDs/text digests registered; direct/transitive dependencies, parameter/output schema, catalog reads, side effects, transaction/resource/timeout behavior and exclusions explicit; no unregistered/ad hoc query; change/reapproval triggers. U-F03-01/U-F03-02 complete and cross-consistent; unmatched query/dependency fails acceptance. |
| A-U-05 dedicated role/effective privilege matrix | DBA + security reviewer + owner | Security reviewer independent of grant author/role implementer | Exact role identity, memberships/inheritance, grants, ownership/default privileges, PUBLIC/object privileges enumerated; effective privilege and role-chain assessment for every registered query; visibility/RLS/catalog completeness and negative cases; no superuser/owner leakage; least-privilege exceptions expressly approved and bounded. U-F03-03–U-F03-06 reconcile without unexplained privilege/visibility gaps. |

A consolidated decision instrument is acceptable only if it records every mandatory distinct approval and binds every sign-off to the same immutable policy digest. No person may fill multiple signatory roles where the canonical dossier requires distinct persons. No exception may override a canonical distinct-person requirement. These profiles do not authorize A-U-08/A-U-09, P9/B-14, testing, evidence acquisition, production access or implementation.

## 4. Source-of-truth precedence and manifest

1. Canonical consolidated evidence/approval dossier controls evidence IDs, definitions, required artifacts and approval-role requirements.
2. Current authorized blocker register controls B-01–B-14 statuses.
3. Current authorized evidence register controls U-* status and canonical artifact mapping.
4. Current authorized approval register controls A-U-01–A-U-09 subjects, roles and statuses.
5. Current authorized roadmap/gate record controls P0–P10 and 30N status.
6. Stage 32N controls RV dependency criteria until an authorized revision is adopted; Stage 32M remains historical per-RV status baseline unless superseded by an authorized RV revision.
7. Stage 30V is a canonical-ID reconciliation record confirming the 29U dossier's authority; Stage 32U/32V/32W are derivative proposals/audits and cannot override canonical sources.
8. Conflicts remain CONFLICT/UNRESOLVED. Never choose a more permissive status. Every future snapshot records branch, commit, blob, retrieval time, source version and competent authority.

Exact source paths/blob SHAs are listed in §1 and in the Stage 32W addendum to the blank template package. Re-fetch current branch head before any later decision; a blob change invalidates this snapshot.

## 5. Stage 32V finding disposition

| Finding | Stage 32W design result |
|---|---|
| 32V parent-level RV-13/RV-16 cycle | PROPOSED AMENDMENT DEFINED; NOT ADOPTED; controlling cycle remains |
| 32V U-F01-01/A-U-02 alignment | Canonical meaning, mandatory roles and same-digest binding stated explicitly |
| 32V A-U-01–A-U-05 profile gaps | Canonical roles, independence constraints and criterion-level thresholds specified |
| 32V source manifest gap | Exact source paths and blob SHAs recorded; version/authority metadata rules defined |

These are documentary design results, not formal closure of the Stage 32V findings. Independent re-review and competent-authority adoption remain outstanding.

## 6. Status and safety boundary

- Stage 32N remains controlling; RV-13/RV-16 parent cycle remains unresolved pending approval/adoption.
- RV-01–RV-22 retain their existing controlling statuses; no gap is closed.
- U-F01-01 and all other 18 canonical evidence items remain OPEN.
- B-01–B-14 remain outstanding.
- A-U-01–A-U-07 remain OPEN; A-U-08/A-U-09 remain NOT AUTHORIZED.
- P0 NOT SATISFIED; P9/B-14 disposable-test authorization NOT GRANTED.
- 30L A-01 NOT PREPARED; 30L A-04 BLOCKED — F02 OPEN.
- 30N remains FAIL / NO-GO.
- T-01–T-10 remain blank; no component record or approval is instantiated or signed.
- No reviewer, appointing authority, custodian, deputy or approver was appointed. No access, handoff, evidence acquisition/acceptance, testing, production activity, implementation, CI/database change, migration, merge or deployment occurred or was authorized.
- Preserve the existing `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`.

## 7. Next stage

**Stage 2AZ.3.32X — Independent Proposed-DAG Proof, Canonical Approval Profile Crosswalk Revalidation and Amendment Adoption-Readiness Audit.**

The next stage should independently enumerate every proposed RV edge and prove acyclicity, verify all five profiles against the canonical dossier role and evidence rows, inspect the exact source manifest, and decide whether the proposed amendment is internally complete for submission to competent authority. It must not adopt the amendment or alter 30N.

**STAGE 2AZ.3.32W COMPLETE — PROPOSED PARENT DEPENDENCY AMENDMENT DEFINED; NOT ADOPTED; A-U-01–A-U-05 ROLE/DIGEST/THRESHOLD PROFILES COMPLETED AT SCHEMA LEVEL; SOURCE MANIFEST RECORDED; ALL STATUSES UNCHANGED; ALL FORMS BLANK; 30N FAIL / NO-GO REMAINS ACTIVE.**
