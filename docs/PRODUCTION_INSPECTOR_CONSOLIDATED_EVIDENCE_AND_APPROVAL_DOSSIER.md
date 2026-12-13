# Production Read-Only Inspector — Consolidated Evidence and Approval Dossier

Stage: 2AZ.3.29U  
Branch: `work/wp-01-owner-isolation-stage-2ae`  
Status: **DOSSIER TEMPLATE — EVIDENCE NOT SUBMITTED; ALL APPROVALS OPEN**  
Parent requirements: `docs/PRODUCTION_INSPECTOR_COMPATIBILITY_FINDING_CLOSURE_REQUIREMENTS.md`  
Source review: `docs/PRODUCTION_INSPECTOR_POSTGRES_TLS_COMPATIBILITY_DESIGN_REVIEW.md`

## 1. Purpose and authority

This dossier is the consolidated index and review record for the three open compatibility findings from Stage 2AZ.3.29S. It provides one place to register evidence artifacts, bind them to exact candidate builds/configurations, record independent review and approvals, and determine whether each finding is eligible for formal closure.

It is a blank control template. No evidence artifact is asserted to have been supplied, tested, accepted or approved by this stage. Blank fields and OPEN states are intentional; they must not be filled by inference.

This dossier does not select a production provider, CA/PKI, trust root, CRL source, Node runtime, PostgreSQL driver, TLS library, server minor version, endpoint, query set or database role. It does not authorize implementation, tests, CI changes, credentials, production connections, production queries, migrations, role/grant changes, merge, release or deployment.

## 2. Authority and source-of-truth hierarchy

Use these records together without silently replacing the normative design:

1. `docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md` — normative inspector design and status semantics.
2. `docs/PRODUCTION_INSPECTOR_DETAILED_TECHNICAL_SECURITY_CONTRACT.md` — binding technical security contract.
3. `docs/PRODUCTION_INSPECTOR_COMPATIBILITY_FINDING_CLOSURE_REQUIREMENTS.md` — detailed 29S-F01/F02/F03 closure requirements.
4. This dossier — evidence index, review register and approval record.
5. `docs/PRODUCTION_INSPECTOR_IMPLEMENTATION_TRACEABILITY.md` — broader design-to-implementation mapping.

If a conflict is found, stop and record it for owner/DBA/security resolution; this dossier does not override a normative contract.

## 3. Evidence handling and integrity rules

Every submitted artifact must have a unique evidence ID and include, at minimum:

| Field | Required value |
|---|---|
| Evidence ID | Stable unique identifier |
| Finding/control | F01, F02, F03 and exact requirement subsection |
| Artifact name/type | Exact filename, report, test log, configuration or approval |
| Origin | Producing system/team and responsible person |
| Scope | Exact candidate runtime/build, PostgreSQL version, role and fixture where relevant |
| Created at | Timestamp with timezone and trusted-time basis |
| Digest | SHA-256 or stronger approved digest of the exact artifact |
| Provenance | Source commit/tree, lockfile/build/configuration IDs as applicable |
| Sensitivity | Classification and approved storage location; no secrets in this dossier |
| Reviewer | Distinct independent reviewer and review date |
| Disposition | OPEN / SUBMITTED / ACCEPTED / REJECTED / NOT APPLICABLE — APPROVED |

Rules:

- Preserve original artifacts; corrections create a new version and digest with a traceable supersession link.
- Never place credentials, private keys, raw secrets, production connection strings or sensitive database contents in this dossier or Git.
- Redact only under an approved process that preserves enough evidence to independently validate the claim; record the redaction and original artifact custody separately.
- A screenshot or narrative assertion alone is not proof where machine-readable configuration, logs, test output or signed approval is required.
- Evidence must identify the exact build/configuration under test. Evidence from a different runtime or fixture does not transfer.
- Keep evidence in an independently controlled, access-restricted, tamper-evident repository approved by the owner/DBA/security authority. A Git documentation commit is not a substitute for protected test evidence or an immutable audit receipt.
- Do not record evidence as ACCEPTED until its digest, provenance, scope, completeness and reviewer disposition have been checked.

## 4. Consolidated evidence index

All rows start OPEN. Add evidence IDs and digests only when actual artifacts are submitted and verified.

| Evidence ID | Finding | Required artifact | Minimum content / binding | State |
|---|---|---|---|---|
| U-F01-01 | F01 | Approved PKI and trust policy | Issuer hierarchy, trust roots, source, versions/digests, owner and DBA approval | OPEN |
| U-F01-02 | F01 | CRL lifecycle/freshness policy | Distribution, issuer coverage, max age, trusted time, skew, rotation and emergency revocation | OPEN |
| U-F01-03 | F01/F02 | Pre-connection preflight specification | Ordering proof; path/permissions/parse/signature/issuer/time checks before connection or credentials | OPEN |
| U-F01-04 | F01/F02 | Exact-runtime revocation configuration | Actual TLS component, effective CRL loading/enforcement, no fallback/cache ambiguity | OPEN |
| U-F01-05 | F01 | CRL negative-test package | Missing, unreadable, stale, expired, malformed, wrong issuer/signature, revoked peer; rejection before auth | OPEN |
| U-F01-06 | F01 | Rotation/emergency response evidence | Existing session and authorization invalidation behavior; controlled tests | OPEN |
| U-F02-01 | F02 | Runtime bill of materials | Node, driver, TLS component, libpq if applicable, OpenSSL, OS/image, versions and digests | OPEN |
| U-F02-02 | F02 | Dependency/build provenance | Lockfile, transitive graph, build inputs, lifecycle scripts, immutable build identity | OPEN |
| U-F02-03 | F02 | Connection adapter security review | Effective CA, chain, hostname/SNI and revocation settings; unsupported-option fail-closed behavior | OPEN |
| U-F02-04 | F02 | TLS positive/negative test package | Valid peer; wrong hostname, untrusted, expired/not-yet-valid, revoked, TLS disabled, ignored option, build mismatch | OPEN |
| U-F03-01 | F03 | Exact SQL registry | Fixed SQL, IDs, digests, dependencies, output schema and per-version support | OPEN |
| U-F03-02 | F03 | Query dependency/side-effect review | Relations, views, functions, operators, types, extension/user-defined code and no hidden mutation | OPEN |
| U-F03-03 | F03 | DBA role/grant manifest | Exact non-owner role, direct/inherited/PUBLIC grants, attributes, ownership and membership | OPEN |
| U-F03-04 | F03 | Query-to-privilege matrix | Per-query effective privilege requirements and catalog visibility assumptions | OPEN |
| U-F03-05 | F03 | Catalog completeness test package | Per-version fixtures for partitions, inheritance, columns, indexes, constraints, sequences and unknown kinds | OPEN |
| U-F03-06 | F03 | Visibility and completeness negative tests | Hidden metadata, denied access, truncation, pagination gaps and hash drift => INDETERMINATE/reject | OPEN |
| U-ALL-01 | All | Independent consolidated review | Scope, digests, completeness, dependencies, findings and unresolved risks | OPEN |
| U-ALL-02 | All | Formal finding closure record | Each criterion accepted, exceptions justified, distinct approvers signed | OPEN |

## 5. Finding-by-finding review and approval gates

### 5.1 F01 — CRL preflight and revocation enforcement

Required evidence: U-F01-01 through U-F01-06 and the relevant exact-runtime evidence U-F02-01/U-F02-03.

Review sequence:
1. PKI/security authority approves trust and revocation policy values and issuer coverage.
2. DBA confirms compatibility with the intended PostgreSQL endpoint/certificate profile without exposing credentials.
3. Runtime evidence proves preflight ordering and effective revocation enforcement for the exact candidate build.
4. Independent human security reviewer inspects artifact digests, negative tests, no-fallback behavior and emergency rotation semantics.
5. Owner accepts the documented policy/residual risk; DBA and PKI/security approvals remain distinct.

Acceptance: every 29S-F01 criterion in the closure requirements is supported by scoped evidence and accepted review. Otherwise F01 remains OPEN or REJECTED.

**Current state: OPEN — no policy or implementation evidence registered.**

### 5.2 F02 — Exact Node/TLS runtime

Required evidence: U-F02-01 through U-F02-04, with runtime binding to all F01 and F03 tests.

Review sequence:
1. Runtime/application owner submits the exact immutable bill of materials and build provenance.
2. Security reviewer verifies the TLS implementation path and effective options, not just declared configuration.
3. DBA confirms the candidate driver/runtime is compatible with the declared PostgreSQL support scope.
4. Independent human reviewer evaluates positive/negative tests and fail-closed behavior.
5. Owner accepts the exact candidate stack and its update policy.

Acceptance: one pinned runtime path is unambiguous, all security semantics are demonstrated for that exact build, and unsupported options/build drift fail closed.

**Current state: OPEN — no runtime selected or evidence registered.**

### 5.3 F03 — SQL, catalog visibility and least privilege

Required evidence: U-F03-01 through U-F03-06.

Review sequence:
1. Schema owner defines the facts required and submits exact fixed SQL templates.
2. DBA reviews catalog compatibility, effective role privileges, visibility and grant manifest.
3. Security reviewer inspects every query dependency and side-effect risk.
4. Exact-role disposable tests establish expected behavior for each supported server version.
5. Independent reviewer checks completeness behavior, including INDETERMINATE outcomes for hidden/unknown metadata.
6. Owner accepts the inspection scope and residual risk.

Acceptance: exact SQL and privilege matrices are immutable, complete, version-bound and approved; all required metadata is demonstrably visible under the dedicated non-owner role without broadening privileges.

**Current state: OPEN — no SQL registry, role manifest or matrix approved.**

## 6. Cross-finding compatibility gate

Do not accept findings independently in a way that breaks their dependencies:

- F02 must identify the actual TLS stack before F01 can claim revocation enforcement.
- F01's approved CRL/trust policy must be exercised through that exact F02 stack.
- F03 SQL and role evidence must be tied to the same declared PostgreSQL version/support matrix and candidate runtime.
- Any change to runtime, driver, TLS library, trust bundle, CRL policy, server version, SQL digest or role grants invalidates the affected evidence until impact is reviewed and retested.
- A test passing on a different build, version, role or certificate fixture cannot be substituted.
- All uncertainty affecting required evidence completeness yields OPEN/INDETERMINATE, never PASS by omission.

## 7. Approval register

Approvers must be distinct natural persons where the separation-of-duties contract requires distinct people. Multiple accounts held by one person do not satisfy that rule. No identities are presumed or prefilled.

| Approval ID | Decision to be made | Required approver role(s) | Distinct-person check | State |
|---|---|---|---|---|
| A-U-01 | PostgreSQL major/minor support and update policy | Owner + DBA | Record actual people; distinct where required | OPEN |
| A-U-02 | Trust-root, CRL source, freshness/time and rotation policy | PKI/security authority + DBA + owner | Distinct approvers | OPEN |
| A-U-03 | Node/driver/TLS/OpenSSL stack and update policy | Runtime owner + security reviewer + DBA + owner | Reviewer independent of implementer | OPEN |
| A-U-04 | Exact SQL registry and dependency scope | Schema owner + DBA + security reviewer + owner | Reviewer independent of authors | OPEN |
| A-U-05 | Dedicated role and effective privilege matrix | DBA + security reviewer + owner | Reviewer independent of grant author | OPEN |
| A-U-06 | Consolidated evidence package | Independent human security reviewer | Reviewer independent of implementers/authors | OPEN |
| A-U-07 | Formal closure of F01/F02/F03 | Required finding authorities + owner | Apply distinct-person rules | OPEN |
| A-U-08 | Future implementation proposal | Owner, separate explicit decision | Not implied by dossier | NOT AUTHORIZED |
| A-U-09 | Any production inspection | Owner + DBA, exact target and time window | Separate authorization | NOT AUTHORIZED |

For each completed approval, attach or reference the signed record with evidence ID, digest, scope, decision, rationale, approver natural-person identity/role, timestamp and any expiry/conditions. Do not store signatures, identity documents or secrets in this public repository.

## 8. Consolidated status dashboard

| Item | Current state | Closure blocker |
|---|---|---|
| 29S-F01 | OPEN | PKI/CRL policy, exact-runtime preflight and enforcement evidence |
| 29S-F02 | OPEN | Runtime selection, pinned build and TLS test evidence |
| 29S-F03 | OPEN | Exact SQL/dependency registry, role matrix and catalog tests |
| Evidence index | TEMPLATE / OPEN | No artifacts submitted |
| Independent human review | OPEN | No independent reviewer report |
| Owner/DBA/PKI approvals | OPEN | No approval records supplied |
| Implementation authorization | NOT AUTHORIZED | Separate owner decision required |
| Production inspection authorization | NOT AUTHORIZED | Separate owner + DBA authorization for exact target/window |

## 9. Closure decision record template

Complete only after evidence is submitted and reviewed.

- Dossier version:
- Review date/time and trusted-time basis:
- Evidence index version/digest:
- Candidate runtime/build digest:
- PostgreSQL version/support scope:
- SQL registry digest:
- Role/privilege matrix digest:
- Finding F01 disposition and rationale:
- Finding F02 disposition and rationale:
- Finding F03 disposition and rationale:
- Unresolved risks/exceptions and expiry:
- Independent human security reviewer and disposition:
- DBA approver and disposition:
- PKI/security approver and disposition:
- Owner decision and disposition:
- Distinct-person separation-of-duties check:
- Conditions/revalidation triggers:
- Final decision: OPEN / REJECTED / CLOSED
- Explicit statement: implementation authorization granted? NO unless separately recorded.
- Explicit statement: production inspection authorized? NO unless separately recorded for exact target/window.

No blank field may be interpreted as approval. No approval may be inferred from silence, prior stage approval, a successful disposable CI job or an AI-generated document.

## 10. Revalidation triggers

Reopen affected evidence and approvals when any of these changes:
- Node/runtime, driver, TLS library, OpenSSL, OS/container image or dependency lock.
- PostgreSQL major/minor support scope, server build or endpoint identity.
- Trust roots, certificate chain, CRL source/content, freshness threshold, trusted-time source or revocation policy.
- SQL text, digest, dependencies, query bounds, catalog semantics or expected result schema.
- Role identity, role attributes, memberships, ownership, direct/inherited/PUBLIC grants or catalog visibility.
- Test harness, fixtures, build process, evidence store or audit controls.
- A security advisory, compromise, incident or reviewer finding affects a previously accepted assumption.

A revalidation trigger does not permit an in-place silent update. Record new evidence, digest and approval for the changed scope.

## 11. Final boundary

This dossier records a review process, not completed proof. At creation, all evidence rows and approval decisions are OPEN; F01, F02 and F03 remain OPEN. Implementation and production inspection remain NOT AUTHORIZED. The existing disposable-test inspector guard must remain unchanged.

**Disposition: CONSOLIDATED EVIDENCE AND APPROVAL DOSSIER CREATED — TEMPLATE ONLY; NO EVIDENCE ACCEPTED, NO FINDING CLOSED, NO IMPLEMENTATION OR PRODUCTION ACCESS AUTHORIZED.**
