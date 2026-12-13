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
| Disposition | OPEN / EVIDENCE SUBMITTED / ACCEPTED / REJECTED / NOT APPLICABLE — APPROVED |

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
| U-F01-01 | F01 | Approved PKI, trust and revocation-mechanism decision | Issuer hierarchy, trust roots, approved source, versions/digests; explicit signed/versioned choice of CRL-only or a specifically named additional/alternative mechanism; supported-stack evidence, policy scope, freshness/outage/fail-closed semantics, owner + DBA + PKI/security approval | OPEN |
| U-F01-02 | F01 | CRL lifecycle/freshness policy | Distribution, issuer coverage, max age, trusted time, skew, rotation and emergency revocation | OPEN |
| U-F01-03 | F01/F02 | Pre-connection preflight specification | Ordering proof; path/permissions/parse/signature/issuer/time checks before connection or credentials | OPEN |
| U-F01-04 | F01/F02 | Exact-runtime revocation configuration | Actual TLS component, effective CRL loading/enforcement, no fallback/cache ambiguity | OPEN |
| U-F01-05 | F01 | CRL negative-test package | Complete test-ID mapping to 29R §3.4: chain, hostname, SAN, validity interval, wrong trust root, revoked leaf and (where supported) intermediate, missing/stale/expired/malformed/wrong-issuer/unreadable CRL, CRL directory indexing/rehash, trust-root and server-certificate rotation, DNS/endpoint mismatch, TLS disabled, GSS preference, runtime/build/config mismatch; rejection before credentials/query | OPEN |
| U-F01-06 | F01 | Rotation/emergency response evidence | Existing session and authorization invalidation behavior; controlled tests | OPEN |
| U-F02-01 | F02 | Runtime bill of materials | Node, driver, TLS component, libpq if applicable, OpenSSL, OS/image, versions and digests | OPEN |
| U-F02-02 | F02 | Dependency/build provenance | Lockfile, transitive graph, build inputs, lifecycle scripts, immutable build identity | OPEN |
| U-F02-03 | F02 | Connection adapter security review | Effective CA, chain, hostname/SNI and revocation settings; unsupported-option fail-closed behavior | OPEN |
| U-F02-04 | F02 | TLS positive/negative test package | Complete test-ID mapping to 29R §3.4, including valid chain/hostname/SAN, validity interval, wrong trust root, revoked leaf/intermediate where supported, CRL source and directory handling, rotations, DNS/endpoint mismatch, TLS disabled, GSS preference, ignored/unsupported option, negotiated transport, and exact driver/libpq/OpenSSL/runtime/configuration mismatch; every result bound to exact build identity | OPEN |
| U-F03-01 | F03 | Exact SQL registry | Fixed SQL, IDs, digests, dependencies, output schema and per-version support | OPEN |
| U-F03-02 | F03 | Query dependency/side-effect review | Relations, views, functions, operators, types, extension/user-defined code and no hidden mutation | OPEN |
| U-F03-03 | F03 | DBA role/grant manifest | Exact dedicated non-owner role; CONNECT; schema USAGE/CREATE; table SELECT and all write privileges; sequence privileges; routine EXECUTE; direct/inherited memberships and admin options; ownership; PUBLIC grants; superuser and all elevated role attributes; exact PostgreSQL version and effective-grant evidence | OPEN |
| U-F03-04 | F03 | Query-to-privilege matrix | For every stable query ID and dependency: CONNECT; schema USAGE/CREATE; table SELECT and write privileges; sequence privileges; routine EXECUTE; role membership/admin options; ownership; PUBLIC grants; elevated attributes; effective privilege calculation, catalog visibility assumptions, exact role and PostgreSQL version | OPEN |
| U-F03-05 | F03 | Catalog completeness test package | Per-version fixtures and stable test IDs for partitioned objects, inheritance, ordinary/generated/dropped/identity columns, indexes, constraints, sequences, sequence ownership/dependencies, schemas, ownership and unrecognized catalog/object kinds; verify exact result shape and completeness | OPEN |
| U-F03-06 | F03 | Visibility and completeness negative tests | Hidden metadata, denied access, incomplete role visibility, unknown object/dependency, truncation, missing/duplicate pagination pages, row-count mismatch and hash drift => INDETERMINATE/reject. Prove no sequence mutation: prohibit nextval(), setval() and equivalent mutating sequence operations; no broad privilege grants to force visibility | OPEN |
| U-ALL-01 | All | Independent consolidated review | Scope, digests, completeness, dependencies, findings and unresolved risks | OPEN |
| U-ALL-02 | All | Formal finding closure record | Each criterion accepted, exceptions justified, distinct approvers signed | OPEN |

### Canonical test-matrix binding

The dossier evidence packages U-F01-05 and U-F02-04 are subordinate to, and must map every applicable case in, `docs/PRODUCTION_INSPECTOR_POSTGRES_TLS_COMPATIBILITY_DESIGN.md` §3.4 (TLS test fixtures). The evidence register is an index, not a narrowed replacement test plan.

Each test record must carry a stable test ID, case/expected result, exact PostgreSQL version and fixture, exact Node/driver/TLS/libpq/OpenSSL build identity as applicable, configuration and artifact digests, execution timestamp/trusted-time basis, result, reviewer and disposition. Use only local disposable CA/server certificates and isolated local/CI PostgreSQL services. Do not use production credentials, certificates or endpoints.

The F03 packages U-F03-05/U-F03-06 must map all applicable catalog and privilege cases in the closure requirements and 29R design, including partitioning, inheritance, ordinary/generated/dropped/identity columns, indexes, constraints, sequences and ownership/dependencies, unrecognized catalog shapes, role visibility, pagination and completeness. The SQL/dependency review must expressly prohibit `nextval()`, `setval()` and equivalent sequence mutation. An incomplete or hidden metadata result is INDETERMINATE; broadening grants to force visibility is not an acceptable test fix.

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

Approvers must be distinct natural persons where the separation-of-duties contract requires distinct people. Multiple accounts held by one person do not satisfy that rule. No identities are presumed or prefilled. The detailed role-specific requirements in the technical security contract §§15–16 govern if more stringent.

| Approval ID | Decision to be made | Required approver role(s) | Distinct-person check | State |
|---|---|---|---|---|
| A-U-01 | PostgreSQL major/minor support and update policy | Owner + DBA | Record actual people; distinct where required | OPEN |
| A-U-02 | Trust-root, revocation-mechanism choice, CRL source, freshness/time and rotation policy | PKI/security authority + DBA + owner; explicit signed/versioned CRL-only or named supported alternative/additional mechanism decision | Distinct approvers; bind same canonical policy digest | OPEN |
| A-U-03 | Node/driver/TLS/OpenSSL stack and update policy | Runtime owner + security reviewer + DBA + owner | Reviewer independent of implementer | OPEN |
| A-U-04 | Exact SQL registry and dependency scope | Schema owner + DBA + security reviewer + owner | Reviewer independent of authors | OPEN |
| A-U-05 | Dedicated role and effective privilege matrix | DBA + security reviewer + owner | Reviewer independent of grant author | OPEN |
| A-U-06 | Consolidated evidence package | Independent human security reviewer | Reviewer independent of implementers/authors | OPEN |
| A-U-07 | Formal closure of F01/F02/F03 | Required finding authorities + owner | Apply distinct-person rules | OPEN |
| A-U-08 | Future implementation proposal | Owner, separate explicit decision | Not implied by dossier | NOT AUTHORIZED |
| A-U-09 | Any production inspection | Owner + DBA, exact target and time window | Separate authorization | NOT AUTHORIZED |

For each approval, use a normalized approval record with these mandatory fields: approval ID; decision/control; named natural-person approver; verified organizational role and authority for this exact decision; identity-verification method/reference held in protected storage; exact scope and canonical payload/evidence digest; decision and rationale; timestamp with trusted-time basis; conditions, expiry and revocation/supersession status; signed-artifact evidence ID and digest; and distinct-person/separation-of-duties check.

For every production inspection, the accountable owner and DBA approver must be distinct natural persons; separate accounts, signatures, role labels or records held by one person do not satisfy this rule. The operator and independent run reviewer must also be distinct natural persons. An implementer cannot independently approve their own implementation; code/security reviewers must be independent of the authors/implementers for the reviewed work. Apply the technical contract's role-specific separation rules to each approval row. If a required role is not applicable, record the reason and the authority approving that disposition; never silently omit the role. Substitutions require documented authority delegation before approval, including identity, scope, expiry and audit trail. No emergency or multi-role exception is implied.

Owner and DBA approvals must bind the same canonical payload digest. Any scope change invalidates prior approval and requires a new record. Store signed approval artifacts and identity-verification material only in protected, access-controlled storage; this public dossier may contain non-secret references and digests only. Do not store signatures, identity documents, credentials or secrets in this repository.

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


## 12. Stage 2AZ.3.29W reconciliation record

The four documentation-only findings from Stage 2AZ.3.29V are reconciled in this revision:

- **29V-A01 — CLOSED (documentation normalization only):** the disposition vocabulary now uses the exact token EVIDENCE SUBMITTED, matching the 29T closure register. Submission is not acceptance or closure.
- **29V-A02 — CLOSED (documentation mapping only):** U-F01-05 and U-F02-04 explicitly bind to the complete canonical TLS fixture matrix in 29R §3.4, including chain/hostname/SAN, validity, trust, revocation, CRL file/directory handling, rotation, endpoint, TLS/GSS and exact-runtime cases. The canonical matrix remains authoritative.
- **29V-A03 — CLOSED (documentation mapping only):** F03 catalog coverage explicitly includes generated/dropped/identity columns, sequence ownership/dependencies, unknown catalog shapes, role visibility and completeness; sequence mutation via nextval(), setval() or equivalent is prohibited.
- **29V-A04 — CLOSED (documentation normalization only):** approval records now require verified natural-person identity/authority, exact scope and digest, trusted timestamp, decision, protected signed-artifact reference, conditions/expiry, and explicit distinct-person checks under the technical contract.

These closures are limited to documentation completeness and consistency. They do not establish test execution, evidence acceptance, human approval, closure of 29S-F01/F02/F03, implementation authorization or production authorization.


## 13. Stage 2AZ.3.29Y — Reconciliation of 29X-A01 and 29X-A02

This addendum closes the two dossier-completeness findings from the 29X acceptance review at the documentation level only. It does not select a real-world mechanism, grant set, runtime, provider, role or production target.

### 13.1 29X-A01 — Explicit revocation-mechanism decision (documentation requirement)

U-F01-01 and approval A-U-02 require a signed, versioned policy decision that explicitly selects one of these dispositions for the future candidate design:

- **CRL-only**, with the applicable issuer/intermediate coverage, distribution and staging source, freshness/max-age and trusted-time thresholds, signature/issuer applicability, rotation, emergency revocation, rollback prevention, session/authorization invalidation and fail-closed outage behavior defined; or
- **A specifically named additional/alternative mechanism**, only if the exact candidate TLS stack demonstrably supports it. The policy and evidence must identify the mechanism and its implementation component, validate responder/issuer identity as applicable, define freshness and outage behavior, establish equivalent revocation semantics, and include disposable positive/negative tests proving fail-closed enforcement before database authentication/query.

No OCSP capability is assumed. A mechanism unsupported by the exact selected runtime cannot be approved by policy wording alone. The decision must bind to exact policy version/digest and candidate runtime/build identity and receive distinct PKI/security authority, DBA and owner approvals. If the decision has not been made, the evidence row remains OPEN; do not infer CRL-only from the presence of CRL test cases.

### 13.2 29X-A02 — Complete F03 privilege-dimension traceability

U-F03-03 and U-F03-04 require the DBA role/grant manifest and query-to-privilege matrix to enumerate, at minimum, every privilege dimension in 29T §5.2:

1. Database CONNECT.
2. Schema USAGE and CREATE.
3. Table SELECT and all write privileges (INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES and TRIGGER, where applicable).
4. Sequence privileges (USAGE, SELECT and UPDATE).
5. Routine EXECUTE.
6. Role membership, inherited membership and admin options.
7. Object ownership and ownership-derived capabilities.
8. PUBLIC grants.
9. Superuser and all other elevated role attributes/capabilities.

For each stable query ID and each relation, schema, sequence, routine or other dependency, record the exact PostgreSQL version, dedicated role, direct and inherited grants, PUBLIC contribution, ownership, effective privilege result, required privilege, visibility assumption and source/evidence reference. Record unsupported or not-applicable privilege dimensions with an explicit technical rationale and reviewer disposition; do not silently omit them.

The exact-role disposable test matrix must include positive and negative cases for direct/inherited grants, PUBLIC privileges, membership/admin options, elevated attributes, ownership and catalog visibility restrictions. Unexpected write, ownership, administrative or privilege-escalation capability; hidden metadata; or inability to establish effective privileges must not produce PASS and must preserve the normative INDETERMINATE/rejection behavior. Do not broaden grants merely to force catalog visibility.

### 13.3 Verification and disposition

The U-F01-01, U-F03-03, U-F03-04 and A-U-02 index descriptions above are the operative expanded requirements for this dossier revision. All evidence rows and approvals remain OPEN until actual artifacts are submitted, independently reviewed and approved for their exact scope.

**29X-A01 — CLOSED (documentation requirement reconciled only). 29X-A02 — CLOSED (documentation mapping reconciled only). 29S-F01, 29S-F02 and 29S-F03 remain OPEN. No evidence accepted; no implementation or production access authorized.**
