# Production Read-Only Inspector — Evidence Acquisition Plan Readiness and Authorization Matrix

Stage: **2AZ.3.30L — DOCUMENTATION-ONLY READINESS MATRIX**
Disposition: **BLANK PLAN AND AUTHORIZATION GATES PREPARED — NO COLLECTION ACTIVITY AUTHORIZED**

## 1. Purpose and boundary

This matrix defines the planning record required before any future evidence acquisition activity associated with F01, F02 or F03. It makes prerequisites, scope, accountable roles, independent review, domain approvals, stop conditions and authorization evidence explicit.

This is a blank planning and governance artifact. It does not approve a target, provider, technical candidate, evidence source, operator, reviewer, collection method, collection window or evidence transfer. It does not grant credentials, access, permission to connect, permission to execute queries, or permission to collect, copy, transform or submit evidence.

Every activity requires its own completed record and explicit written authorization from the authorities applicable to that activity. Approval of this document or another planning document is not activity authorization.

## 2. Status vocabulary

- **NOT IDENTIFIED:** required subject or authority has not been named.
- **NOT PREPARED:** required plan, proof or approval package is absent.
- **PENDING REVIEW:** package exists but has not received the required review.
- **APPROVED FOR PLANNING:** planning detail accepted only; no execution authority.
- **AUTHORIZED — EXACT SCOPE:** a separate, valid, signed authorization binds the exact activity, target, operator, reviewer, time window and evidence scope.
- **BLOCKED:** a required gate failed or is unresolved.
- **INDETERMINATE:** proof is incomplete, unavailable, ambiguous or unverifiable.
- **COMPLETED — PENDING EVIDENCE REVIEW:** an independently authorized activity occurred; artifacts remain unaccepted until separately reviewed.
- **CLOSED:** only after evidence integrity, completeness, technical review and finding-specific closure criteria are independently satisfied.

No row in this document is marked AUTHORIZED, COMPLETED or CLOSED.

## 3. Activity-by-activity readiness and authorization matrix

| Activity ID | Planned activity (not an instruction to execute) | Mandatory prerequisites | Accountable operator | Independent reviewer | Required domain / owner approvals | Exact scope to bind in authorization | Stop conditions | Required authorization evidence | Current state |
|---|---|---|---|---|---|---|---|---|---|
| A-01 | Identify candidate source and authoritative owner | Source inventory; provenance; candidate identity; F01/F02/F03 mapping | NOT IDENTIFIED | NOT APPOINTED | Owner; relevant system owner; PKI/DBA as applicable | Source ID, environment, system boundary, finding, allowed metadata | Unknown ownership, ambiguous environment, unverified provenance | Signed source-identification decision and immutable references | NOT PREPARED |
| A-02 | Establish PKI trust and revocation evidence plan (F01) | Exact trust hierarchy and revocation-source candidates; freshness policy proposal; trusted-time basis | NOT IDENTIFIED | Independent PKI/security reviewer NOT APPOINTED | PKI authority; owner; security authority | Trust anchors, issuer chain, certificate roles, revocation objects, validity/freshness bounds, collection window | Untrusted issuer, unavailable/stale/invalid revocation data, unknown clock, scope mismatch | PKI-signed source and policy decision; reviewer disposition; owner scope approval | BLOCKED — F01 OPEN |
| A-03 | Establish runtime and TLS identity evidence plan (F02) | Runtime/client/build inventory template; exact TLS path and configuration provenance | NOT IDENTIFIED | Independent runtime/security reviewer NOT APPOINTED | Runtime/service owner; PKI authority; owner | Exact Node/runtime, driver, native libraries, build, TLS options, endpoint identity and versions | Unpinned or mismatched runtime; unverifiable TLS path; missing peer identity or revocation proof | Signed runtime/build inventory; PKI configuration attestation; reviewer disposition | BLOCKED — F02 OPEN |
| A-04 | Establish PostgreSQL compatibility evidence plan (F02) | Supported-version scope proposal; topology/source-role identification; disposable test plan | NOT IDENTIFIED | Independent PostgreSQL reviewer NOT APPOINTED | DBA; database owner; owner | Exact PostgreSQL version/build, primary/replica role, endpoint identity, approved compatibility profile | Unsupported version; standby when primary-only profile applies; failover/endpoint ambiguity | DBA-signed version/topology attestation and scope decision | BLOCKED — F02 OPEN |
| A-05 | Establish static SQL registry and dependency evidence plan (F03) | Fixed query inventory; stable IDs/hashes; dependency and side-effect review plan | NOT IDENTIFIED | Independent SQL/security reviewer NOT APPOINTED | DBA; schema/object owner; owner | Exact query IDs, text digests, dependencies, schema/object set, version profile | Dynamic/unreviewed SQL; unknown dependency; mutation/side-effect risk; query hash drift | DBA-approved query registry and dependency manifest; independent review | BLOCKED — F03 OPEN |
| A-06 | Establish exact inspector-role and effective-privilege evidence plan (F03) | Per-query privilege matrix; role graph and PUBLIC/inherited privilege review design | NOT IDENTIFIED | Independent privilege reviewer NOT APPOINTED | DBA; role/security administrator; owner | Exact role identity, membership, attributes, grants, ownership, object scope and query mapping | Superuser/elevated/write/ownership/admin capability; hidden or incomplete visibility; unexplained grants | DBA-signed role/grant manifest and independent least-privilege review | BLOCKED — F03 OPEN |
| A-07 | Establish protected repository and custodian | Candidate configuration evidence; data-location/privacy review; retention, access, key, audit and exit plan | NOT IDENTIFIED | Independent evidence-governance/security reviewer NOT APPOINTED | Owner; records/privacy/legal authority as applicable; security authority | Exact repository tenant/configuration/revision, region, evidence classes, custodian, access and retention | Unverified configuration, mutable audit trail, weak access, unresolved jurisdiction/retention, custodian conflict | Owner-approved repository decision; signed custodian appointment; independent readiness review | BLOCKED — 30K prerequisites open |
| A-08 | Prepare collection method and activity runbook | A-01 through applicable technical plans; fixed procedures; resource/time bounds; minimization; rollback-free stop procedure | NOT IDENTIFIED | Independent technical reviewer NOT APPOINTED | Owner; DBA; PKI; system owner; security as applicable | Exact steps, tools/versions, query hashes, endpoints, schema/object allowlist, data fields, limits and exclusions | Any unreviewed step, broadening, fallback, mutation path, missing prerequisite or ambiguous stop contact | Versioned runbook digest; role-specific approvals; reviewer acceptance | NOT PREPARED |
| A-09 | Confirm operational readiness and collection window | Backup/PITR/restore readiness as required; change freeze/coordination; monitoring; incident contacts; trusted time | NOT IDENTIFIED | Independent operations reviewer NOT APPOINTED | DBA; system owner; owner; operations/security as applicable | Exact environment, endpoint, window/time zone, operator identities, monitoring and abort contacts | Stale backup proof, active change/failover, incident, resource risk, missing contact, expired window | Current DBA/operations attestations and owner approval bound to window | NOT PREPARED |
| A-10 | Grant narrowly scoped temporary access, if separately approved | All prior applicable gates; verified identities; least privilege; expiry/revocation plan; credential-handling controls | NOT IDENTIFIED | Independent access reviewer NOT APPOINTED | Owner; DBA; security/identity authority | Exact principal, target, permissions, start/end, permitted channel and revocation trigger | Shared/overprivileged identity, missing MFA/control, scope mismatch, no expiry or revocation | Separate access approval and auditable grant/revocation record | NOT AUTHORIZED |
| A-11 | Conduct one evidence-acquisition activity | Completed runbook; all prerequisite approvals; valid activity-specific authorization; protected intake ready | NOT IDENTIFIED | Independent observer/reviewer NOT APPOINTED | Owner plus applicable DBA, PKI, system, security and records authorities | One activity ID, exact target, source, evidence IDs, query/tool hashes, operator, reviewer, window, limits | Any stop condition; target/role/cert/endpoint change; integrity/time/custody gap; unexpected data | Signed authorization payload and immutable approval reference; preflight checklist | NOT AUTHORIZED |
| A-12 | Seal and submit acquired artifacts to custody | Authorized activity; original-byte preservation; digest/signature/time process; restricted intake | NOT IDENTIFIED | Custodian and independent intake verifier NOT APPOINTED | Evidence custodian; owner/evidence-governance authority | Exact artifact IDs, digests, byte counts, source, versions, transfer channel and custody event | Digest/signature mismatch, missing artifact/page, untrusted time, unapproved transformation or custody gap | Signed intake receipt, immutable object/version IDs, custody event and digest manifest | NOT AUTHORIZED |
| A-13 | Independently review evidence and finding | Submitted artifacts; provenance; complete manifest; technical criteria; reviewer independence | NOT IDENTIFIED | Independent domain reviewer NOT APPOINTED | DBA for database findings; PKI for F01; runtime/security for F02; owner for risk/closure | Exact evidence versions/digests, finding, criteria, limitations and review scope | Incomplete/unverifiable evidence; conflict of interest; unresolved contradiction; criteria unmet | Signed review report, reproduced digests, finding disposition and owner decision | NOT PREPARED |
| A-14 | Close F01/F02/F03 or any related finding | All required technical criteria met; independent reviews; no open blocking issue; exact evidence retained | NOT IDENTIFIED | Independent closure reviewer NOT APPOINTED | Applicable PKI/DBA/system owner; independent security; accountable owner | Finding ID, acceptance criteria, evidence digest set, residual risk and closure decision | Any unmet criterion, unsupported claim, missing approval, evidence gap or residual risk not accepted | Signed finding-specific closure record; owner acceptance; traceability update | NOT AUTHORIZED |

## 4. Required authorization record — blank template

Complete a separate record for each activity. A general project approval, chat acknowledgement, branch commit, CI result, design acceptance or approval of this matrix is not a substitute.

| Authorization field | Required value |
|---|---|
| Authorization ID and revision | NOT ISSUED |
| Activity ID and purpose | NOT SELECTED |
| Finding(s) addressed | NOT SELECTED |
| Environment and exact target identity | NOT IDENTIFIED |
| Source, endpoint, database, schema/object scope | NOT IDENTIFIED |
| Evidence IDs and permitted data fields | NOT DEFINED |
| Procedure/runbook version and digest | NOT PREPARED |
| Query/tool/runtime/build identities and digests | NOT PINNED |
| Operator identity and verified role | NOT APPOINTED |
| Independent reviewer / observer | NOT APPOINTED |
| Custodian and protected repository reference | NOT APPOINTED / NOT SELECTED |
| DBA approval reference | NOT RECEIVED |
| PKI approval reference, if applicable | NOT RECEIVED |
| System/security/records approval references | NOT RECEIVED |
| Owner approval reference | NOT RECEIVED |
| Start/end time, time zone and trusted-time basis | NOT DEFINED |
| Resource limits, data minimization and exclusions | NOT DEFINED |
| Stop conditions and abort contacts | NOT DEFINED |
| Access expiry and revocation method | NOT DEFINED |
| Signature, timestamp and immutable approval reference | NOT ISSUED |
| Final authorization state | **NOT AUTHORIZED** |

## 5. Approval and separation-of-duties rules

1. The accountable owner authorizes purpose, risk, exact scope and the activity window; the owner does not replace domain approvals.
2. The DBA approves database target/topology, query registry, privilege matrix, operational limits and database collection window.
3. The PKI authority approves trust/revocation sources, certificate identity and revocation policy for F01 and applicable F02 evidence.
4. The relevant system/runtime owner attests exact runtime, build and TLS configuration for F02.
5. The evidence-governance/records authority approves repository, data location, retention and custodian appointment.
6. An independent reviewer verifies plan completeness and later independently reviews evidence; the operator must not approve their own work.
7. A custodian preserves and records evidence but does not determine technical correctness or close the finding.
8. Every approval must bind the exact revision/digest, activity, target, scope and time window. Expired, unsigned, ambiguous or scope-mismatched approvals are invalid.
9. Any material change to target, endpoint, certificate, runtime, query, role, scope, operator, repository or window invalidates the affected authorization and requires fresh review.
10. No approval may authorize mutation, migration, repair, privilege escalation, schema changes, merge or deployment under this evidence plan.

## 6. Global preflight gate

An activity cannot move to AUTHORIZED unless every applicable item is complete and independently checked:

- [ ] F01/F02/F03 technical prerequisites for the activity are resolved and approved.
- [ ] Exact source, environment, endpoint and target identity are attested.
- [ ] Query/tool/runtime/build versions and digests are pinned.
- [ ] Fixed scope, permitted fields, exclusions and minimization are approved.
- [ ] Effective privileges are proven least-privilege and non-mutating.
- [ ] TLS peer identity and mandatory revocation controls are proven where applicable.
- [ ] Backup/PITR/restore readiness and operational change controls are current.
- [ ] Protected repository, retention, trusted time and custodian are approved and ready.
- [ ] Operator, independent reviewer, custodian and abort contacts are appointed.
- [ ] Runbook, resource limits, stop conditions and incident process are reviewed.
- [ ] Owner and all applicable DBA/PKI/system/security/records approvals are signed.
- [ ] Activity-specific authorization is valid, time-bounded and digest-bound.

A blank, stale, contradictory, unverifiable or inapplicable-without-justification item blocks the activity. Unknown state is INDETERMINATE, not PASS.

## 7. Mandatory stop conditions

Stop before or during the affected activity if:
- target, endpoint, environment, source role or identity differs from authorization;
- certificate chain, hostname, revocation status, trusted time or runtime/build identity is missing or invalid;
- query text/hash, dependency, privilege, role membership or object visibility differs from approved scope;
- the target changes role, fails over, changes endpoint, or experiences an unapproved migration/deployment/change;
- backup/PITR/restore evidence is stale or the operational window is no longer safe;
- output is truncated, incomplete, unexpectedly sensitive, unbounded or outside the approved fields;
- the evidence repository, custodian, signature, digest, audit trail or custody process is unavailable or unverifiable;
- any required approval is missing, expired, withdrawn or scope-mismatched;
- any mutation, repair, privilege change, fallback, retry to another target or scope expansion is proposed.

Preserve any already-authorized partial artifacts under the approved custody procedure and record an aborted/INDETERMINATE disposition. Do not resume automatically; fresh review and authorization are required.

## 8. Current status and explicit non-authorization

- F01 PKI/revocation: **OPEN**.
- F02 runtime/TLS/PostgreSQL compatibility: **OPEN**.
- F03 SQL registry/effective privilege/visibility: **OPEN**.
- Candidate identities and technical decisions: **NOT IDENTIFIED / NOT APPROVED**.
- Protected repository and custodian: **NOT SELECTED / NOT APPOINTED**.
- Activity runbooks and authorization records: **NOT PREPARED / NOT ISSUED**.
- Evidence submitted or accepted: **NONE**.
- Evidence acquisition, credential provisioning, production connection/access, query execution, implementation, test execution, merge and deployment: **NOT AUTHORIZED**.
- Existing disposable-test inspector guard: **MUST REMAIN UNCHANGED**.

## 9. Stage disposition

**Stage 2AZ.3.30L complete only as a blank readiness and authorization-planning matrix. No operator, reviewer, custodian, source, target, collection method or window was selected. No approval or execution authority is granted.**
