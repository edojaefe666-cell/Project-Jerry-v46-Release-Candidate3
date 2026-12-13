# Production Read-Only Inspector — Owner / DBA / PKI Decision Register

Stage: **2AZ.3.30I — DOCUMENTATION-ONLY DECISION REGISTER**
Disposition: **BLANK DECISION REGISTER PREPARED — NO DECISIONS MADE OR APPROVALS IMPLIED; F01/F02/F03 OPEN**

## 1. Purpose and authority boundary

This register identifies decisions that must be made by the accountable owner, database authority/DBA, PKI/security authority and other designated reviewers before the production read-only inspector can progress beyond documentation planning.

All decision fields are intentionally blank or marked **NOT SELECTED / NOT APPROVED**. This document does not make a decision, nominate a provider, select a technical candidate, authorize a test, approve a collection plan, accept evidence, or grant production access.

A role label in this register identifies the authority required for a decision; it does not assert that a particular person has been appointed or verified. Each actual decision must be recorded through the organization's approved approval process, with verified identity, authority, scope, version/digest, timestamp and signed approval reference.

## 2. Decision-state vocabulary

Use these states only for the decision record:

- **NOT SELECTED** — no candidate or option has been chosen.
- **DRAFT** — a proposal exists but has not received required approval.
- **PENDING APPROVAL** — submitted to the authorized decision-makers; approval is not yet recorded.
- **APPROVED** — all required authorized signatories approved the exact decision revision and scope.
- **REJECTED** — an authorized reviewer rejected the exact proposal; rationale and next owner action must be recorded.
- **SUPERSEDED** — replaced by a later decision revision; retain the prior record and link the replacement.

Do not use APPROVED for a verbal preference, an unverified identity, an incomplete signature set, an approval that does not bind to the exact revision, or an approval from someone lacking authority.

## 3. Decision register

| ID | Decision required | Required decision authority | Required consultation / review | Current state | Decision reference / rationale |
|---|---|---|---|---|---|
| D-01 | Confirm business purpose, exact inspector scope, exclusions and risk owner | Accountable owner | DBA, security reviewer | NOT SELECTED | [Blank] |
| D-02 | Identify environment class and target-selection policy; no endpoint or production target is selected here | Owner | DBA, operations/security | NOT SELECTED | [Blank] |
| D-03 | Select and approve F01 certificate revocation policy: explicit CRL-only or a specifically named supported alternative | PKI/security authority | Owner and DBA; independent security review | NOT SELECTED | [Blank] |
| D-04 | Approve trust-root/issuer hierarchy, authoritative trust and revocation sources, provenance and rotation authority | PKI/security authority | DBA, runtime/security reviewer | NOT SELECTED | [Blank] |
| D-05 | Approve CRL freshness threshold, clock-skew allowance, trusted-time source, outage behavior and fail-closed semantics | PKI/security authority | Owner, DBA, independent security reviewer | NOT SELECTED | [Blank] |
| D-06 | Identify exact candidate Node runtime, PostgreSQL driver and pure-JavaScript versus native/libpq TLS path | Runtime owner / technical authority | DBA, security reviewer; owner accepts scope | NOT SELECTED | [Blank] |
| D-07 | Pin OpenSSL/libpq/OS or image/build identity and effective TLS configuration for the selected runtime | Runtime owner / technical authority | PKI/security reviewer, DBA | NOT SELECTED | [Blank] |
| D-08 | Approve supported PostgreSQL major/minor versions and version/update policy | DBA | Owner, runtime owner, independent reviewer | NOT SELECTED | [Blank] |
| D-09 | Approve exact static SQL registry, query IDs/hashes, dependencies, output schemas, bounds and side-effect review | DBA and schema owner | Independent security reviewer; owner accepts scope | NOT SELECTED | [Blank] |
| D-10 | Approve dedicated non-owner role identity and exact effective privilege expectations | DBA | Schema owner, security reviewer; owner accepts scope | NOT SELECTED | [Blank] |
| D-11 | Review all nine privilege dimensions and approve query-to-privilege/version matrix, including justified N/A entries | DBA | Schema owner, independent security reviewer | NOT SELECTED | [Blank] |
| D-12 | Select protected evidence repository, access model, tamper-evidence controls, retention/deletion policy and audit arrangements | Accountable owner / evidence-governance authority | Security, DBA, privacy/records authority as applicable | NOT SELECTED | [Blank] |
| D-13 | Appoint evidence custodian and define trusted-time source and custody audit process | Accountable owner / evidence-governance authority | Independent reviewer, security | NOT SELECTED | [Blank] |
| D-14 | Approve any future disposable-test plan, exact scope and isolated environment | Owner | DBA, runtime/security owner, independent test reviewer | NOT SELECTED | [Blank] |
| D-15 | Approve any future live evidence-acquisition plan, source, scope, operator, reviewer, method, window and custody destination | Owner, with required DBA and PKI/security approvals for applicable scope | Independent reviewer and relevant source authority | NOT SELECTED | [Blank] |
| D-16 | Approve applicable production recovery-readiness, operational window, stop contacts and any exception | Owner and DBA, separately | Operations/recovery owner, independent reviewer | NOT SELECTED | [Blank] |
| D-17 | Decide whether the assembled evidence packages satisfy formal F01/F02/F03 closure criteria | Required independent human reviewer and designated owner/DBA/PKI authorities | Each authority approves only within its competence | NOT SELECTED | [Blank] |
| D-18 | Separately authorize any implementation, production inspection, merge or deployment proposal | Owner, by distinct activity-specific approval | Required technical/security/DBA/release authorities | NOT SELECTED | [Blank] |

## 4. Required decision-record fields

For each decision that is eventually made, complete a separate controlled record containing:

- Decision ID and immutable revision identifier.
- Exact question, options considered and selected outcome.
- Scope, exclusions, assumptions and dependencies.
- Technical candidate identity and version/digest where applicable.
- Evidence references supporting the decision; do not copy protected evidence into Git.
- Risks, residual risks, limitations and rationale.
- Effective date/time, expiry or review date, and revalidation triggers.
- Verified approver identity, role, authority and distinct-person check.
- Approval decision, conditions and any rejection rationale.
- Exact decision payload digest and protected signed-approval reference.
- Supersedes / superseded-by links, preserving prior history.

Never include credentials, private keys, access tokens, production connection strings, personal identity documents or protected approval payloads in this repository.

## 5. Separation-of-duties rules

1. Owner and DBA approvals must come from distinct verified natural persons and bind to the same exact payload digest and scope.
2. PKI/revocation policy approval must come from the authorized PKI/security authority.
3. The operator and independent run reviewer must be distinct.
4. An implementer must not independently approve their own implementation.
5. Delegation must be explicit, scoped, time-valid and verifiable.
6. A decision in one domain does not substitute for another domain's approval.
7. No approval is inferred from chat continuity, prior stage approvals, repository commits, CI success, a draft PR or possession of credentials.

## 6. Dependency order and stop rules

The register is not permission to perform the listed activities. The following dependency order is a planning aid:

1. Owner confirms purpose, scope, exclusions and accountable risk ownership.
2. PKI/security authority and DBA resolve the F01 policy and source decisions.
3. Runtime authority identifies and pins the exact F02 stack; F01 enforcement claims depend on this identity.
4. DBA/schema owner/security reviewer define and approve F03 version scope, static SQL registry, dependencies and least-privilege matrix.
5. Owner and evidence-governance authority select protected custody and appoint a custodian.
6. Authorized parties prepare a versioned collection/test plan and obtain separate activity-specific approvals.
7. Only after all relevant gates pass may a separately authorized activity be considered.

If a decision is missing, conflicting, expired, unverifiable or outside the signatory's authority, mark it unresolved and stop the dependent work. Do not select the permissive option by default. Unknown technical or evidence state remains unresolved/INDETERMINATE, never PASS.

## 7. Current decision snapshot

- D-01 through D-18: **NOT SELECTED** in this register.
- F01 PKI/revocation policy and sources: **NOT SELECTED / NOT APPROVED**.
- F02 runtime/TLS/build identity: **NOT SELECTED / NOT APPROVED**.
- F03 PostgreSQL scope, SQL registry and role/privilege matrix: **NOT SELECTED / NOT APPROVED**.
- Protected evidence repository and custodian: **NOT SELECTED**.
- Required owner/DBA/PKI/independent approvals: **NOT RECORDED**.
- Technical evidence: **NOT SUBMITTED OR ACCEPTED**.
- F01/F02/F03: **OPEN**.
- Evidence acquisition, implementation, test execution and production access: **NOT AUTHORIZED**.
- Merge and deployment: **NOT AUTHORIZED**.

## 8. Stage disposition

**Stage 2AZ.3.30I complete — blank owner/DBA/PKI decision register prepared for authorized human completion. No decision, candidate selection, approval, evidence acquisition, implementation, test execution, production access, merge or deployment is implied or authorized.**
