# Stage 2AZ.3.32V — P0 Dependency Graph Revalidation, Canonical Evidence/Approval Crosswalk Integrity Audit and Approval Profile Field-Level Validation

Status: independent internal documentary revalidation. Result: **NOT ACCEPTED — FURTHER CORRECTIONS REQUIRED**. This is a source-to-source documentary audit, not independent human assurance, authority approval or operational validation.

Branch: `work/wp-01-owner-isolation-stage-2ae`

## 1. Sources re-fetched and controlling precedence

| Source | Re-fetched blob | Audit use |
|---|---|---|
| Stage 32U correction/design report | `3f34bdf26c0f4468e4313b0731af23d24752e0a7` | Proposed component sequence, canonical-ID explanation, five profiles and precedence rules |
| Stage 32N dependency/closure matrix | `6fad5932663e1608a9304f1f6868f191e3e93225` | Controlling parent-gap dependency edges and closure criteria |
| Stage 32M reviewer/handoff gap register | `57cccdd385250dae56fe24a524b024087cb30324` | Historical RV gap definitions/status snapshot |
| Stage 32T re-review | `387803b30374be0f1ff82e8a57d9ef4902385931` | Findings requiring revalidation |
| Canonical consolidated evidence/approval dossier | `c3b75383a0245f5130fdac1b0050f7bd7fa7ed2f` | Operative canonical evidence definitions and approval roles |
| Stage 30V canonical ID reconciliation | `91f0eb61d0f2ae78124911f3341a276ea32741f3` | Confirms 29U dossier is authoritative and unchanged; confirms A-U-02 role/digest linkage |
| Stage 32S correction report | `758e176768d727a1df2a9318228d6522e00fb57c` | Earlier proposal/output distinction checked against canonical source |
| Stage 32O template package after 32U addendum | `e028527ce5d7e6deb0700018b5aba5ea566bfec2` | Blank template status and appended correction text |

Precedence applied: canonical dossier and the canonical approval/evidence registers control their respective meanings and decision roles; Stage 30V expressly records that the 29U dossier is unchanged and authoritative. Stage 32N controls the current documented RV dependency matrix unless formally revised by competent authority. Stage 32M remains a historical per-gap baseline. Stage 32U is a proposed design/addendum and cannot silently amend the Stage 32N dependency edges or canonical dossier.

## 2. Dependency graph revalidation

Stage 32N explicitly records:
- RV-13 depends on RV-16.
- RV-16 depends on RV-13.
- RV-02 and RV-05 also depend on RV-13; RV-05 additionally depends on RV-16.

This yields a direct parent-level cycle: **RV-13 → RV-16 → RV-13**.

Stage 32U introduces CRP-B0, RTE-B0, RTE-R1 and CRP-R1 as component labels and gives a sensible proposed order for baseline versus reviewer-specific work. However, Stage 32U expressly says component labels do not change the Stage 32N source matrix and that competent authority must approve the decomposition before adoption. It does not update the parent RV-13/RV-16 prerequisite rows or define which partial component state is sufficient to satisfy the RV-13 prerequisite used by RV-02/RV-05 and RV-16 prerequisite used by RV-05.

Therefore the controlling parent graph remains cyclic. The Stage 32U sequence is a proposed decomposition, not a verified DAG and not an adopted dependency correction.

**Graph result: FAIL — parent-level cycle remains in controlling Stage 32N.**

Required correction: prepare a formally versioned Stage 32N dependency-matrix amendment proposal with explicit parent-gap/component acceptance semantics, one-way prerequisite edges, closure criteria, authority/approval fields and impact analysis for RV-02, RV-05, RV-13, RV-16, RV-17–RV-20. Do not mark RV-13 or RV-16 closed merely because a baseline component exists. Adoption requires competent authority approval; no such approval is evidenced here.

## 3. Canonical U-F01-01 / A-U-02 integrity audit

The re-fetched canonical consolidated dossier defines U-F01-01 as **“Approved PKI, trust and revocation-mechanism decision”**, requiring issuer hierarchy, trust roots, approved source, versions/digests, explicit signed/versioned CRL-only or specifically named alternative/additional mechanism choice, supported-stack evidence, policy scope, freshness/outage/fail-closed semantics, and owner + DBA + PKI/security approval.

The canonical A-U-02 row separately defines the trust-root/revocation/CRL source/freshness/time/rotation policy approval, requires PKI/security authority + DBA + owner, distinct approvers, and binding to the same canonical policy digest. Stage 30V confirms the 29U dossier remains authoritative and unchanged.

Stage 32U correctly restores U-F01-01's approved-decision meaning and rejects a draft proposal as a substitute. However, its conditional statement that the same signed instrument may satisfy both U-F01-01 and A-U-02 does not explicitly preserve the canonical distinct-approver requirement, bind every approval to the same immutable policy digest, or state the required CRL-only versus named supported alternative/additional mechanism decision in the A-U-02 profile. A single consolidated signed instrument may only be considered if it demonstrably contains every distinct required approval and binds all sign-offs to the identical canonical policy digest; this cannot be presumed by the Stage 32U wording.

Stage 32S's contrary description of U-F01-01 as a proposal awaiting A-U-02 remains a superseded documentary statement that must be explicitly marked as non-controlling in the source trail. A draft proposal may be a working input, but it is not the canonical U-F01-01 evidence artifact.

**Canonical semantic result: PARTIAL — canonical name/meaning restored in Stage 32U, but approval-role and digest-binding mechanics require explicit reconciliation against the authoritative dossier.** U-F01-01 and A-U-02 remain OPEN.

## 4. A-U-01–A-U-05 profile field-level validation

The Stage 32U profiles identify the correct five subject areas and useful technical inputs. Revalidation against the authoritative dossier finds the following omissions or insufficiently explicit mandatory fields:

| Approval | Canonical required approver roles / independence | Stage 32U profile coverage | Result |
|---|---|---|---|
| A-U-01 PostgreSQL major/minor support/update | Owner + DBA; distinct where required | Subject, versions, lifecycle, topology, compatibility and evidence inputs covered; mandatory Owner + DBA approval and distinct-person check not explicit in this profile | PARTIAL |
| A-U-02 trust/revocation/CRL/time/rotation | PKI/security authority + DBA + owner; distinct approvers; same canonical policy digest | Technical policy topics covered; explicit required distinct approvers, same-digest binding and CRL-only or specifically named supported alternative/additional mechanism decision are not fully stated | PARTIAL |
| A-U-03 Node/driver/TLS/OpenSSL stack/update | Runtime owner + security reviewer + DBA + owner; reviewer independent of implementer | Exact runtime stack, compatibility, patching and evidence inputs covered; named mandatory roles and independence from implementer are not explicit | PARTIAL |
| A-U-04 exact SQL registry/dependency scope | Schema owner + DBA + security reviewer + owner; reviewer independent of authors | SQL registry, dependencies, outputs, side effects and evidence inputs covered; named mandatory roles and reviewer independence from authors are not explicit | PARTIAL |
| A-U-05 dedicated role/effective privilege matrix | DBA + security reviewer + owner; reviewer independent of grant author | Roles, grants, inheritance, privileges and evidence inputs covered; named mandatory roles and reviewer independence from grant author are not explicit | PARTIAL |

The common Stage 32U fields (competent authority, evidence references, criterion findings, decision outcomes, signature, trusted time, exceptions, expiry/revocation) are useful but do not replace the per-approval role matrix, distinct-person constraints, exact decision choice and evidence-to-policy-digest binding required by the canonical dossier.

Decision alternatives must be recorded as APPROVE / REJECT / DEFER / CONDITIONAL, with rationale and conditions, but each profile must also define its own criterion-level acceptance/rejection thresholds and required evidence sufficiency. No approval is evidenced or implied.

**Profile result: PARTIAL — five subject-specific profiles exist, but canonical role, independence, digest and acceptance-threshold fields are not fully instantiated.** A-U-01–A-U-05 remain OPEN.

## 5. Source-precedence and version-binding audit

Stage 32U correctly states that each current canonical register controls its own domain, that Stage 32M is historical, Stage 32N supplies dependency/closure criteria, and derivative crosswalks/templates cannot redefine identifiers or statuses.

The Stage 32U source-precedence table is not yet a complete auditable source manifest: it does not name the exact canonical dossier path and source blob, the canonical approval/evidence register revision identifiers, or the competent authority/version metadata for the controlling RV matrix. This audit has now identified the current dossier and Stage 30V reconciliation source and recorded their blobs in §1, but the permanent precedence table should do so as well.

**Precedence result: PARTIAL — domain rules correct; exact source manifest and authority/version binding need to be made durable in the governing template/crosswalk.**

## 6. Stage 32T finding disposition

| Stage 32T finding | Stage 32V revalidation |
|---|---|
| 32T-F01 RV-13/RV-16 cycle | NOT RESOLVED — parent-level cycle remains in Stage 32N |
| 32T-F02 U-F01-01 canonical meaning | PARTIAL — canonical meaning restored, but A-U-02 distinct approver and same-digest semantics need explicit alignment |
| 32T-F03 A-U-01–A-U-05 decision profiles | PARTIAL — subject profiles exist; canonical role/independence/threshold fields incomplete |
| 32T-F04 source precedence | PARTIAL — precedence principles correct; exact canonical source/version/authority manifest incomplete |

## 7. Template package acceptance decision

**NOT ACCEPTED — FURTHER CORRECTIONS REQUIRED.**

The Stage 32U work materially improves the documentary design, but it has not yet resolved the controlling dependency cycle or fully reconciled all approval-profile requirements with the authoritative canonical dossier. The package must not be described as semantically accepted or ready for formal reviewer handoff.

## 8. Status and authorization preservation

No governing status changed:
- P0 NOT SATISFIED.
- RV-01–RV-22 retain their controlling individual states; RV-13/RV-16 remain unclosed.
- All 18 canonical evidence items remain OPEN.
- B-01–B-14 remain outstanding.
- A-U-01–A-U-07 remain OPEN.
- A-U-08/A-U-09 remain NOT AUTHORIZED.
- P9/B-14 disposable-test authorization remains NOT GRANTED.
- 30L A-01 remains NOT PREPARED.
- 30L A-04 remains BLOCKED — F02 OPEN.
- 30N remains FAIL / NO-GO.

All T-01–T-10 remain blank. No reviewer, appointing authority, custodian, deputy or approver was appointed. No identity/delegation was verified; no access or handoff occurred; no evidence was acquired, accepted or independently reviewed. No test, script, build, query, production connection, implementation, CI/database change, migration, merge or deployment was performed or authorized. Preserve the existing `NODE_ENV=test` and disposable-database-name guard in `scripts/inspect-sql-migration-ledger.ts`.

## 9. Recommended next stage

**Stage 2AZ.3.32W — P0 Parent Dependency Matrix Amendment Design, A-U-01–A-U-05 Canonical Role/Digest Profile Completion and Source Manifest Reconciliation.**

Prepare a proposed Stage 32N amendment that breaks the parent-level cycle only through explicit component acceptance states and one-way dependencies; reconcile U-F01-01/A-U-02 against the authoritative 29U dossier including distinct approver roles and same canonical policy digest; complete the five approval profiles with exact required roles, independence rules and criterion-level thresholds; and add exact source paths/blob/version/authority metadata. Keep the proposal unadopted until competent authority approves it. Then conduct another documentary DAG and crosswalk re-review.

**STAGE 2AZ.3.32V COMPLETE — DEPENDENCY GRAPH FAILS PARENT-LEVEL ACYCLICITY; U-F01-01/A-U-02 PARTIAL; FIVE APPROVAL PROFILES PARTIAL; SOURCE PRECEDENCE PARTIAL; TEMPLATE PACKAGE NOT ACCEPTED; ALL FORMS BLANK; NO GOVERNANCE STATUS OR AUTHORITY CHANGED; 30N FAIL / NO-GO REMAINS ACTIVE.**
