# Production Read-Only Inspector — Compatibility Finding Closure Requirements

Stage: 2AZ.3.29T  
Source review: Stage 2AZ.3.29S  
Status: **FORMAL CLOSURE REGISTER — ALL THREE FINDINGS OPEN**  
Branch: `work/wp-01-owner-isolation-stage-2ae`

## 1. Purpose and authority

This register converts findings 29S-F01, 29S-F02 and 29S-F03 into auditable closure requirements. It defines evidence, objective acceptance criteria, accountable review roles, stop conditions and closure records.

This is a planning and evidence-control document only. It does not choose a production provider, PKI, CA, client runtime, PostgreSQL minor version, endpoint, query set or production role. No production credentials, connection, queries, implementation, tests, CI, database changes, migrations, merge or deployment are authorized.

The current disposition of each finding remains OPEN until every mandatory requirement is evidenced and reviewed. A checklist being written or checked by an implementer is not closure by itself.

## 2. Closure state model

Each requirement uses one of these states:

- **OPEN:** evidence not supplied or not reviewed.
- **EVIDENCE SUBMITTED:** artifact exists but has not passed independent review.
- **ACCEPTED:** required evidence has been reviewed and approved by the named authority for the exact scope.
- **REJECTED:** evidence fails an acceptance criterion; remediation and resubmission required.
- **NOT APPLICABLE — APPROVED:** only when the responsible authority documents why the control is genuinely inapplicable and the independent reviewer accepts the rationale. A control may not be waived merely because it is difficult to implement.

Finding status may become CLOSED only when every required item is ACCEPTED or has a specifically approved NOT APPLICABLE disposition, no blocking issue remains, and the closure record is signed by the required distinct approvers.

## 3. Finding 29S-F01 — Pre-connection CRL validation and runtime revocation enforcement

**Severity:** High  
**Current status:** OPEN  
**Required accountable roles:** PKI/security authority; DBA; independent security reviewer; owner.

### 3.1 Required decisions

- [ ] Identify the certificate authority/issuer hierarchy and approved trust-root bundle source.
- [ ] Identify the exact CRL distribution source(s), retrieval/staging process and permitted local paths.
- [ ] Set an explicit maximum CRL age and clock-skew/uncertainty limit; values must be approved, not inferred.
- [ ] Define required issuer/intermediate coverage and how indirect or partitioned CRLs are handled, if relevant.
- [ ] Define trusted-time source and behavior when time confidence is unavailable.
- [ ] Define CRL rotation, emergency revocation, rollback prevention and invalidation of existing sessions/authorizations.
- [ ] Explicitly decide whether CRL-only is the approved mechanism or whether a separately supported OCSP/other mechanism is proposed. Do not assume client support.

### 3.2 Required evidence

- [ ] PKI/DBA-approved trust-root and CRL policy with version identifiers and digests.
- [ ] A pre-connection preflight specification proving path, permissions, parsing, signature, issuer applicability, thisUpdate/nextUpdate, maximum age and trusted-time checks complete before database connection creation or credential transmission.
- [ ] Evidence that no implicit default path, stale cache, fallback endpoint or alternate CRL can be used.
- [ ] Exact runtime configuration and evidence that the selected TLS implementation consumes and enforces the approved revocation material.
- [ ] Disposable negative-test results for missing, unreadable, stale, expired, malformed, wrong-issuer, invalid-signature, revoked leaf and applicable revoked intermediate cases.
- [ ] Evidence that every negative case fails before database authentication/query.
- [ ] Defined behavior for CRL rotation/emergency revocation during a run, including session invalidation and execution authorization invalidation.
- [ ] Independent reviewer report with tested runtime/build identity and artifact hashes.

### 3.3 Objective acceptance criteria

1. CRL and trust material are authenticated, applicable, current within the approved threshold and bound by digest/version to the target/execution record.
2. All required validation completes before any database connection or credential transmission.
3. The exact candidate runtime demonstrably rejects revoked peers and all required malformed/missing/stale states without soft-fail.
4. No unapproved default, cached, alternate or silently substituted revocation source is used.
5. Emergency update/rotation behavior is explicit and tested.
6. PKI/security authority and DBA approve; an independent security reviewer validates the evidence; owner accepts the residual risk and policy.

### 3.4 Automatic rejection / stop conditions

Missing or stale CRL; invalid signature; issuer/chain mismatch; unverifiable status; untrusted or uncertain time; runtime path ambiguity; unsupported revocation option; ignored option; successful connection to a revoked peer; negative test after authentication; undocumented cache/fallback; or any soft-fail behavior.

**Closure record:** exact policy version, trust/CRL digests, runtime build, test case IDs/results, reviewer disposition, approver identities/roles and date.  
**Current disposition:** OPEN — no implementation proof submitted.

## 4. Finding 29S-F02 — Exact Node/TLS client runtime selection and validation

**Severity:** High  
**Current status:** OPEN  
**Required accountable roles:** application/runtime owner; security reviewer; DBA; owner.

### 4.1 Required decisions

- [ ] Select exact Node.js version/build and supported update policy.
- [ ] Select exact PostgreSQL client driver and package version; identify lockfile integrity and transitive dependency graph.
- [ ] Identify whether TLS is handled by Node TLS, native libpq, bundled libpq or another specific component.
- [ ] Identify exact OpenSSL/TLS library version, build options and runtime linkage.
- [ ] Map each required security option to the exact component that implements it, including chain validation, hostname/SNI verification, trust roots and revocation.
- [ ] Define startup rejection behavior for unknown, unsupported or ignored security configuration.
- [ ] Define supported OS/container image and immutable build identity.

### 4.2 Required evidence

- [ ] Approved runtime bill of materials: Node, driver, libpq if applicable, OpenSSL/TLS library, OS/container image, package lock and build digests.
- [ ] Reviewed connection-adapter configuration and evidence of effective—not merely requested—TLS options.
- [ ] Positive tests for trusted chain, exact hostname and expected server identity.
- [ ] Negative tests for wrong hostname/SAN, wrong trust root, expired/not-yet-valid certificate, revoked certificate, TLS disabled, option ignored and runtime/build mismatch.
- [ ] Tests prove invalid peer identity/revocation is rejected before metadata queries and no insecure retry occurs.
- [ ] Evidence of exact runtime identity included in test output and execution attestation.
- [ ] Independent source/configuration and test review.

### 4.3 Objective acceptance criteria

1. One exact runtime stack is selected and pinned for the candidate implementation.
2. Each required security behavior maps to a documented component and supported configuration.
3. Runtime tests prove chain, hostname and revocation behavior using the exact build.
4. Unsupported/ignored settings fail closed.
5. No TLS-to-plaintext fallback, target switching or option downgrade exists.
6. Runtime owner, DBA and independent security reviewer approve the exact build and configuration; owner accepts the design.

### 4.4 Automatic rejection / stop conditions

Unknown driver/runtime version; ambiguous native versus bundled TLS path; undocumented TLS option semantics; unverifiable hostname validation; missing revocation enforcement; build drift; unpinned dependency; silent ignored option; or any insecure retry/fallback.

**Closure record:** runtime bill of materials, package/build digests, adapter configuration, positive/negative test evidence, reviewer disposition and approver identities/roles.  
**Current disposition:** OPEN — no runtime selected or tested.

## 5. Finding 29S-F03 — Exact catalog SQL, visibility and least-privilege matrix

**Severity:** Medium  
**Current status:** OPEN  
**Required accountable roles:** database owner/DBA; application/schema owner; independent security reviewer; owner.

### 5.1 Required decisions

- [ ] Define the exact inspection scope and facts that must be proven.
- [ ] Define each catalog/ledger query as a fixed, versioned template with stable ID and digest.
- [ ] Define supported PostgreSQL major/minor versions for each query.
- [ ] Identify every relation, view, function, operator, type and other dependency for each query.
- [ ] Define expected output schema, deterministic ordering, row/page/byte/time limits and completeness proof.
- [ ] Define the dedicated non-owner role and every direct/inherited privilege needed by each query.
- [ ] Define catalog visibility limits and the required INDETERMINATE behavior when metadata is hidden or incomplete.
- [ ] Explicitly account for partitioning, inheritance, dropped/generated/identity columns, indexes, constraints, sequences, ownership and PUBLIC grants.
- [ ] Exclude dynamic SQL, caller-provided identifiers, unreviewed views, SECURITY DEFINER routines, extension/user-defined functions and mutating sequence operations unless a separately reviewed exception is approved.

### 5.2 Required evidence

- [ ] Immutable SQL registry containing exact SQL, stable IDs, hashes, dependencies and version compatibility.
- [ ] Per-query privilege matrix covering CONNECT, schema USAGE/CREATE, table SELECT and write privileges, sequence privileges, routine EXECUTE, role membership/admin options, ownership, PUBLIC grants and elevated role attributes.
- [ ] DBA-signed grant/role manifest for the dedicated non-owner role.
- [ ] Exact-role disposable tests for every query on every supported PostgreSQL major/minor.
- [ ] Positive and negative tests for direct/inherited grants, PUBLIC privileges, role membership, superuser/elevated attributes, ownership and catalog visibility restrictions.
- [ ] Tests for partitioned objects, inheritance, generated/dropped columns, indexes, constraints, sequences and unrecognized catalog shapes.
- [ ] Tests prove unknown objects, hidden metadata, result truncation, pagination gaps and query-hash drift cannot produce PASS.
- [ ] Independent SQL dependency/side-effect review and DBA review.

### 5.3 Objective acceptance criteria

1. The exact query registry is fixed, hashed, versioned and approved.
2. Every query's dependencies and side-effect properties are reviewed.
3. Every query is proven compatible with each declared PostgreSQL version.
4. The exact dedicated role has only the approved effective privileges; no superuser, ownership, write, administrative or privilege-escalation path exists.
5. Required catalog visibility and completeness are demonstrated; uncertainty produces INDETERMINATE.
6. Query output bounds and deterministic completeness checks are validated.
7. DBA, schema owner and independent security reviewer approve the exact SQL and privilege matrix; owner accepts the scope and residual risk.

### 5.4 Automatic rejection / stop conditions

Unreviewed query/dependency; dynamic or caller-controlled SQL; unknown object kind; hidden or incomplete catalog visibility; unexpected PUBLIC/inherited privilege; ownership/elevated capability; privilege change during collection; unsupported catalog shape; unbounded result; pagination gap; hash mismatch; or inability to prove completeness.

**Closure record:** SQL registry digest, query-to-dependency matrix, privilege matrix digest, supported-version test evidence, DBA approval, independent review and owner acceptance.  
**Current disposition:** OPEN — no production query set or privilege matrix approved.

## 6. Cross-finding dependencies and closure order

1. **F02 runtime selection** must identify the actual TLS implementation before F01 can claim runtime CRL enforcement.
2. **F01 PKI/CRL policy** must be approved and then exercised through the exact F02 runtime.
3. **F03 query/privilege matrix** must bind to the approved server-version matrix and exact runtime, and be tested using the exact dedicated role.
4. All three require disposable test evidence and independent human review before a consolidated closure decision.
5. Closing these design findings does not itself authorize code changes, implementation tests, production credentials, or production access. Each requires separate explicit approval.

## 7. Approval and evidence register

No named approver or provider is assumed. Record the natural person, organizational role, approval scope, evidence digest, decision and date when actual approvals occur.

| Approval/evidence | Required authority | Current state |
|---|---|---|
| PostgreSQL version/minor policy | Owner + DBA | OPEN |
| Trust-root/CRL and freshness policy | PKI/security authority + DBA | OPEN |
| Runtime/driver/TLS stack | Runtime owner + security reviewer + DBA | OPEN |
| Exact SQL registry and dependencies | DBA + schema owner + security reviewer | OPEN |
| Dedicated role/privilege matrix | DBA + security reviewer | OPEN |
| Disposable positive/negative test evidence | Independent reviewer | OPEN |
| Consolidated finding closure | Independent human security reviewer + owner/DBA approvals | OPEN |
| Implementation authorization | Owner, separate explicit decision | NOT AUTHORIZED |
| Production inspection authorization | Owner and DBA, exact target/window, separate explicit decision | NOT AUTHORIZED |

## 8. Completion checklist

- [ ] F01 decisions and evidence complete.
- [ ] F01 independent review accepted.
- [ ] F02 decisions and evidence complete.
- [ ] F02 independent review accepted.
- [ ] F03 decisions and evidence complete.
- [ ] F03 independent review accepted.
- [ ] Cross-finding dependencies reconciled.
- [ ] All three findings formally closed by required approvers.
- [ ] Separate implementation proposal reviewed and explicitly authorized.
- [ ] Disposable implementation validation separately authorized and completed.
- [ ] Independent implementation acceptance separately recorded.
- [ ] Production access separately authorized for exact target and window.

## 9. Final boundary

All three findings remain OPEN at creation of this register. No actual production provider, PKI, driver, server minor, query set or role has been selected. No test has been executed by this stage. The existing test-only inspector guard remains unchanged.

**Disposition: FORMAL CLOSURE REQUIREMENTS RECORDED — NO FINDING CLOSED; IMPLEMENTATION AND PRODUCTION ACCESS NOT AUTHORIZED.**


## Stage 2AZ.3.29U — Consolidated evidence and approval dossier

The single evidence index and approval record for F01/F02/F03 is maintained in `docs/PRODUCTION_INSPECTOR_CONSOLIDATED_EVIDENCE_AND_APPROVAL_DOSSIER.md`. That dossier provides artifact provenance/digest requirements, review order, distinct-person approval checks, cross-finding dependencies, revalidation triggers and a blank closure decision template.

This index does not replace the detailed acceptance criteria in this document. All evidence and approvals remain OPEN; no finding is closed and no implementation or production access is authorized.