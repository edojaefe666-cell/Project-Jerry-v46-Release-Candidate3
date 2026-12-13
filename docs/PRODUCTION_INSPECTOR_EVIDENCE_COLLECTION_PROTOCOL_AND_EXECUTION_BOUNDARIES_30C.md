# Production Read-Only Inspector — Evidence Collection Protocol and Execution Boundaries

Stage: **2AZ.3.30C — DOCUMENTATION-ONLY PROTOCOL**
Disposition: **PROTOCOL DEFINED — COLLECTION NOT AUTHORIZED OR PERFORMED; NO EVIDENCE SUBMITTED OR ACCEPTED; F01/F02/F03 OPEN**

## 1. Purpose and authority boundary

This protocol operationalizes the source inventory in 30A and the blank manifest/custody template in 30B. It defines prerequisites, permitted preparation, a controlled future collection sequence, execution boundaries, stop conditions and review hand-offs.

This document is not an execution authorization, change request, production runbook approval, or evidence acceptance. It does not select a provider, PKI/revocation mechanism, runtime, PostgreSQL minor, SQL registry, role, endpoint, evidence repository, custodian or production target. No such selection may be inferred from examples or candidate designs.

**Current authorization under this stage is limited to documentation review and repository documentation maintenance.** No application/source implementation, test execution, CI modification, live evidence collection, credential provisioning, production connection/query, database mutation, privilege change, merge or deployment is authorized.

## 2. Governing records and precedence

Apply this protocol together with, and subordinate to, the normative requirements in:

- `docs/PRODUCTION_INSPECTOR_COMPATIBILITY_FINDING_CLOSURE_REQUIREMENTS.md` — finding-level acceptance and rejection criteria.
- `docs/PRODUCTION_INSPECTOR_POSTGRES_TLS_COMPATIBILITY_DESIGN.md` — candidate compatibility profile and TLS/CRL/catalog constraints.
- `docs/PRODUCTION_INSPECTOR_CONSOLIDATED_EVIDENCE_AND_APPROVAL_DOSSIER.md` — evidence index, dependencies and approval record.
- `docs/PRODUCTION_INSPECTOR_EVIDENCE_ACQUISITION_READINESS_AND_SOURCE_INVENTORY_30A.md` — evidence sources, producers, authorities and readiness.
- `docs/PRODUCTION_INSPECTOR_EVIDENCE_MANIFEST_AND_CHAIN_OF_CUSTODY_TEMPLATE_30B.md` — artifact manifest, custody events and artifact lifecycle.

If records conflict, stop and obtain a documented owner/security/DBA resolution; do not choose the more permissive interpretation. This protocol does not amend the normative design or closure register.

## 3. Authorization model and separation of duties

Authorization is explicit, narrow, time-bounded and recorded before the relevant activity. Authorization for one activity does not authorize another.

| Activity | Required authority before start | Current state |
|---|---|---|
| Documentation review and blank-template preparation | Owner's approval for this documentation stage | Authorized only within Stage 2AZ.3.30C |
| Candidate selection and policy decisions | Explicit owner decision plus relevant DBA and PKI/security authority approval | Not authorized / not selected |
| Implementation or source-code changes | Separate explicit owner approval of exact scope and files | Not authorized |
| Disposable test execution or CI changes | Separate explicit owner approval, fixed test scope and isolated disposable environment | Not authorized |
| Evidence acquisition from any live system | Separate written authorization specifying source, exact scope, operator, reviewer, method, window and custody destination | Not authorized |
| Production connection or production metadata query | Separate production-specific owner and DBA authorization, with all normative preconditions satisfied | Not authorized |
| Finding closure | Complete accepted evidence and required independent human/owner/DBA/PKI approvals bound to exact digests and scope | Not authorized; F01/F02/F03 open |
| Merge, release or deployment | Separate explicit release authorization | Not authorized |

Required approvers must be verified natural persons acting within their authority. Owner and DBA approvals must be from distinct natural persons and bind to the same exact payload digest and scope. Operator and independent run reviewer must be distinct. An implementer cannot independently approve their own implementation. PKI/security authority must approve the revocation-policy decision. Delegation must be explicit, scoped and verifiable.

No approval may be inferred from chat continuity, a prior stage approval, repository commit, CI success, a draft PR, or an operator's possession of credentials.

## 4. Preconditions — all must be satisfied before any future acquisition

The accountable owner and designated reviewers must verify and record all applicable prerequisites:

1. **Scope and authority:** exact finding/requirement IDs, environment class, source, target identity, schema/object scope, exclusions, purpose, operator, independent reviewer, authorized method and time window are explicit.
2. **Policy decisions:** the required signed/versioned F01 revocation-policy choice is made by the authorized PKI/security authority. No CRL-only or alternative mechanism is presumed; no OCSP support is assumed.
3. **Runtime/build identity:** the exact candidate Node runtime, driver, TLS path, libpq/OpenSSL/OS build and effective configuration are identified and pinned for the claim being evaluated. F01 runtime-enforcement evidence depends on F02.
4. **SQL and catalog scope:** for F03, the exact static SQL registry, hashes, dependencies, output schema, bounds, supported PostgreSQL versions and side-effect review are fixed and approved. The nine privilege dimensions from 30A and the formal closure register are all mapped; N/A requires rationale.
5. **Identity and least privilege:** the dedicated non-owner role and exact effective privilege expectations are approved by the DBA. No broad grant may be introduced to make catalog data visible.
6. **Disposable test boundary:** any test execution is separately authorized and isolated to controlled disposable infrastructure. The existing `NODE_ENV=test` and disposable database-name guard for `scripts/inspect-sql-migration-ledger.ts` must remain unchanged and cannot be bypassed or repurposed.
7. **Recovery and operational safety:** any future production proposal must satisfy the normative backup/PITR/retention/restore-readiness gates and exact operational-window/stop-contact requirements. This protocol itself grants no production connection.
8. **Evidence custody:** an approved protected, access-restricted, tamper-evident evidence store, custodian, retention policy, access audit and trusted-time basis are selected and reviewed. Git, chat, public CI artifacts and ordinary issue attachments are not the protected evidence store.
9. **Collection plan:** every planned artifact has a stable Evidence ID, source/producer, collection method, expected content, digest/signature plan, scope, dependencies, completeness criteria, reviewer and stop conditions.
10. **Approval record:** the written authorization and all required approvals are valid, unexpired and bound to the exact plan/version/digest. Missing, conflicting or ambiguous approval means DO NOT START.

No credential is to be requested, created, copied or used as part of this documentation stage.

## 5. Controlled future collection sequence

This is an ordered planning sequence, not permission to execute it now.

### Gate 0 — authorize the plan, not the result
- Freeze the exact plan revision, requirements, target class, collection window, operator, reviewer and evidence IDs.
- Verify distinct-person approvals and authority.
- Confirm protected custody and trusted-time services are ready.
- If any field is unresolved, remain PLANNED and stop.

### Gate 1 — establish immutable identities
- Record source authority and producer identity through the approved protected process.
- Record exact commit/build/runtime/configuration and relevant version identities.
- For any future database-scoped evidence, bind the approved target attestation and exact PostgreSQL version/minor/image; do not rely on aliases alone.
- Record scope and exclusions before collection.

### Gate 2 — prepare family-specific evidence
- **F01:** obtain only the approved PKI/security policy artifacts and controlled trust/issuer/CRL provenance. Record source, issuer applicability, authenticity, freshness policy and trusted-time basis. Pre-connection and runtime enforcement claims require exact-runtime evidence; a configuration statement alone is insufficient.
- **F02:** obtain exact build provenance and effective runtime/client/TLS configuration from the authoritative producer. Bind driver, TLS implementation, libpq/OpenSSL and OS identities. Do not transfer evidence across different builds or runtime paths.
- **F03:** use only the fixed, reviewed SQL registry and approved dedicated non-owner role under the approved version profile. Preserve all nine privilege dimensions, direct/inherited/PUBLIC contributions, ownership and elevated attributes. Demonstrate catalog visibility and completeness; unknown or hidden metadata remains INDETERMINATE.

### Gate 3 — execute only if separately authorized
- Execute only the exact approved method, scope, version and window, in the environment class authorized for that activity.
- Any disposable tests must use isolated disposable fixtures and contain no production credentials/endpoints.
- Any future production inspection requires a distinct production authorization and every normative production precondition; this protocol is not that authorization.
- Do not add queries, expand schemas, change role privileges, switch endpoints, retry against another target, weaken TLS/revocation checks, lower transaction isolation, or change the collection method without stopping and obtaining fresh review/authorization.

### Gate 4 — capture and seal each artifact
- Capture the original artifact and required run metadata without editing the source artifact.
- Compute SHA-256 over the exact bytes; record byte size, media type, UTC timestamp and trusted-time basis.
- Record signature/attestation verification, exact source/producer, method/tool version, scope, build/runtime identity, completeness, pagination/counts and limitations.
- Place the artifact only in the approved protected evidence store; record its opaque object/version reference.
- Create the 30B manifest record and append custody events for receipt, transfer, verification, access, redaction or other handling.
- Never place secrets, private keys, tokens, credentials, production connection strings or raw sensitive database contents in Git, chat or public artifacts.

### Gate 5 — independent review and disposition
- Reviewer verifies source authority, exact digest, signature/attestation, trusted time, identity, scope, completeness, custody continuity, redactions, dependencies and requirement mapping.
- Record ACCEPTED, REJECTED or INDETERMINATE for the artifact only, with rationale and signed approval bound to the exact digest/scope.
- EVIDENCE SUBMITTED means received for review, not accepted. Artifact ACCEPTED does not close a finding.
- Finding closure requires every applicable criterion and all required independent human/owner/DBA/PKI approvals under the formal closure register and consolidated dossier.

### Gate 6 — preserve history and revalidate
- Never overwrite historical artifacts or custody events. Corrections and replacements receive new versions, digests and linked records.
- Revalidation is required after relevant changes to policy, PKI/trust/CRL, runtime/build, driver/TLS path, SQL/query/dependencies, PostgreSQL version, role/grants/ownership, endpoint, evidence store, collection method or scope.
- Revalidation does not silently inherit prior acceptance; reviewer decides whether earlier evidence is still applicable.

## 6. Mandatory stop / abort conditions

Stop before collection, or abort immediately if already in an independently authorized future run, when any of the following occurs:

- Missing, expired, conflicting, unverifiable or scope-mismatched authorization or approval.
- Source, producer, target, endpoint, environment, runtime/build, PostgreSQL version or role identity cannot be established.
- Evidence store, custodian, trusted-time basis, signature verification or custody audit is unavailable or unreliable.
- Missing, stale, expired, malformed, wrong-issuer, unverifiable or revoked certificate/revocation evidence; unsupported TLS option; hostname/SAN/chain mismatch; or any attempted soft-fail/fallback.
- Unknown, unreviewed, caller-controlled or changed SQL; dependency or query-hash drift; unsupported catalog shape; hidden/incomplete catalog visibility; unknown privilege contribution; unexpected PUBLIC/inherited/elevated grant or ownership.
- Standby/recovery state, failover/switchover, endpoint change, ambiguous source role, or inability to prove the required primary-only source profile.
- Transaction is not the approved bounded SERIALIZABLE READ ONLY DEFERRABLE profile; read-only state cannot be verified; timeout/lock/result limit is exceeded; cleanup fails.
- Concurrent migration, deployment, DDL, grant/role/privilege change or other relevant state transition occurs or cannot be ruled out.
- Truncation, pagination gap, duplicate/missing records, snapshot inconsistency, count mismatch, incomplete output or unexplained omission.
- Digest/signature mismatch, custody gap, unexplained transformation, secret exposure, unauthorized access or evidence leakage.
- Request to repair, mutate, widen privileges, switch target, retry outside the approved plan, bypass a guard, continue after a stop condition, or convert uncertainty into PASS.

On abort: cease activity without attempting a fix; do not switch target or resume automatically; preserve only authorized partial artifacts in protected custody; append an abort event with reason, time basis, scope and partial-evidence references; classify the result according to the normative status contract (including INDETERMINATE where completeness or trust is uncertain); notify the designated stop contacts through the approved channel. A fresh plan and authorization are required before any restart.

## 7. Status and decision boundaries

- **PLANNED:** source and intended evidence identified; no artifact received.
- **EVIDENCE SUBMITTED:** artifact entered protected custody for review; no acceptance implied.
- **UNDER REVIEW:** authorized review is in progress.
- **ACCEPTED / REJECTED / SUPERSEDED / WITHDRAWN:** artifact lifecycle disposition only, recorded under 30B.
- **Finding OPEN:** remains the status of F01/F02/F03 until every formal closure criterion and required approval is satisfied.
- **INDETERMINATE:** use whenever required identity, scope, integrity, visibility, completeness, source role or other proof cannot be established. Never coerce uncertainty to PASS.
- **No production readiness inference:** design acceptance, documentation completion, artifact acceptance, disposable CI success or finding-level documentation reconciliation does not independently authorize implementation, production connection, production query, merge or deployment.

## 8. Stage 2AZ.3.30C disposition

**Protocol and execution boundaries documented only.** This stage has not collected, received, submitted, reviewed or accepted technical evidence; has not executed tests; has not accessed production; and has not changed application code, CI, credentials, database roles or infrastructure.

- 30A source inventory: recorded.
- 30B blank manifest and custody template: recorded.
- 30C controlled collection protocol: recorded by this document.
- Actual F01/F02/F03 technical evidence: NOT SUBMITTED.
- Protected evidence store/custodian: NOT SELECTED.
- Independent human/DBA/PKI approvals: NOT OBTAINED.
- F01/F02/F03: OPEN.
- Implementation, tests, production access, merge and deployment: NOT AUTHORIZED.

**Stage 2AZ.3.30C complete — documentation-only protocol established; no execution or evidence acceptance implied.**
