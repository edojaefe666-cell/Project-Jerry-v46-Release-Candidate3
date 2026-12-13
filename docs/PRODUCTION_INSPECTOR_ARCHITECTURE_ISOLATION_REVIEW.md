# Production Read-Only Inspector — Independent Architecture Isolation Review

Status: independent documentation review — no implementation approval and no production authorization.

Review stage: Stage 2AZ.3.29L  
Reviewed contract: `docs/PRODUCTION_INSPECTOR_ARCHITECTURE_ISOLATION_CONTRACT.md`  
Normative design: `docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md`  
Traceability baseline: `docs/PRODUCTION_INSPECTOR_IMPLEMENTATION_TRACEABILITY.md`  
Gap assessment: `docs/PRODUCTION_INSPECTOR_TRACEABILITY_GAP_ASSESSMENT.md`  
Branch: `work/wp-01-owner-isolation-stage-2ae`

## 1. Review scope and limitations

This review assesses the architecture/isolation contract for completeness, trust boundaries, dependency isolation, authorization bypass resistance, control ownership and acceptance evidence.

The review is documentation-only. It does not inspect or execute new source code, run tests or CI, contact a database, request credentials, inspect production data, or establish implementation behavior. It is not a penetration test, formal cryptographic review, DBA approval, implementation acceptance or production authorization.

## 2. Overall disposition

**CONDITIONAL ACCEPT — architecture direction is sound, but specified clarifications must be resolved in a subsequent detailed technical design before implementation is proposed.**

The contract establishes the critical separation between a future production inspector and the existing disposable-test migration tooling. It defines 12 logical boundaries, maps all 21 controls, describes a gated data flow, prohibits dangerous dependency edges and keeps design acceptance separate from production authorization.

The contract is not yet sufficiently precise to be treated as an implementation-ready interface specification. Several operational security properties are stated as goals but lack a binding validation protocol, failure semantics or independently testable acceptance criteria. These gaps should be resolved in the next documentation-only technical design stage.

No finding below authorizes code changes. All findings are requirements for future design work.

## 3. Positive findings

- **P-01 — Test-only boundary preserved:** the contract prohibits adding a production mode to `scripts/inspect-sql-migration-ledger.ts` and retains the `NODE_ENV=test` plus disposable database-name guard.
- **P-02 — Mutating paths excluded:** migration runner, bootstrap harness, schema mutation, repair, backup/restore and application startup paths are explicitly prohibited.
- **P-03 — Application pool side effects recognized:** `src/db/index.ts` is explicitly prohibited as a dependency.
- **P-04 — Query safety is layered:** static query registry, dependency review, no arbitrary SQL, read-only transaction verification and least privilege are treated as separate controls.
- **P-05 — Authorization is separated from engineering acceptance:** documentation, CI, implementation acceptance and production inspection authorization are distinct gates.
- **P-06 — Control accountability exists:** all 21 controls have a logical owner and independent counterpart.
- **P-07 — Evidence confidentiality is considered:** raw evidence and sanitized summary are separated, with encryption, access, retention, audit and integrity requirements.
- **P-08 — No automatic fallback:** target, role, endpoint, query-set or credential-source switching is prohibited.

## 4. Findings requiring resolution

### F-01 — Authorization lifecycle, revocation and replay protection
**Severity: High**

The contract requires a signed or independently verifiable authorization record, but does not define:
- Who is an authorized issuer for owner and DBA decisions.
- How issuer identity and authority are verified.
- How approvals are bound to a unique, non-reusable authorization ID and policy version.
- How revocation, cancellation, supersession and emergency stop are represented and checked.
- How replay of an expired or previously consumed authorization is prevented.
- Which trusted clock and maximum clock skew determine validity windows.

**Required design action:** define the authorization record schema and trust model, issuer/approver identity validation, distinct owner and DBA approval identities, nonce or unique execution ID, policy version, issue/expiry times, revocation check and cancellation behavior. The inspector must revalidate authorization immediately before credential retrieval and before connection. Any uncertainty must deny progression.

### F-02 — Target attestation must be cryptographically and operationally bound
**Severity: High**

The contract correctly says that DNS, URL and database name alone are not proof. However, it does not specify how the independently approved endpoint identity is bound to the actual TLS peer and PostgreSQL server identity across proxies, poolers, DNS changes and failover.

**Required design action:** define the attestation fields and authoritative issuer, expected DNS hostname/SNI, certificate identity/trust-root reference, permitted proxy/pooler identities, server-reported identity fields, database identity and source-role evidence. Specify how the observed peer identity is compared to the approved attestation and recorded. An unapproved proxy, unexpected certificate identity, endpoint change or unresolvable server identity must abort; no automatic re-resolution or fallback may broaden scope.

### F-03 — Credential broker needs a strict capability contract
**Severity: High**

The credential broker is described as short-lived and audience-restricted, but the contract does not define its exact permitted output or prevent a credential from being reused for another host, database, role or operation.

**Required design action:** specify a non-secret credential lease reference, exact audience/resource binding, database and role scope, expiration, one-run/use constraints where supported, rotation/revocation behavior, minimum privilege, and proof that the secret is not exposed to child processes, environment dumps, telemetry or error objects. Credential retrieval must occur only after authorization and recovery preflight and must be revalidated against the exact connection target. Credential retrieval failure must not trigger another provider or credential source automatically.

### F-04 — Cancellation, connection loss and partial-evidence lifecycle
**Severity: High**

The contract says that failures stop progression and partial evidence is preserved under policy, but it does not define cancellation signals, network interruption, process termination, transaction cleanup, orphaned sessions, or how incomplete artifacts are finalized without appearing complete.

**Required design action:** define an abort state machine for operator cancellation, timeout, connection reset, server termination, process crash, evidence-store failure and failed cleanup. Specify best-effort rollback/close, bounded termination, orphan-session alert/escalation, partial-evidence manifest status, hash finalization and prohibition on PASS. A connection interruption must not reconnect automatically or resume a partially collected snapshot.

### F-05 — Pre/post checks need explicit comparison semantics
**Severity: Medium**

The contract requires rechecking target, role, privileges, read-only state and operational changes, but does not define which fields are compared, canonicalization, acceptable changes, or how a change is detected during a long-running collection.

**Required design action:** produce a signed/versioned pre/post attestation schema and field-by-field comparison rules. Define which values must remain identical, which freshness values may advance within approved bounds, how role/grant/membership changes are detected, and what happens when a change cannot be observed. The default for unexplained difference or incomplete post-check must be abort/INDETERMINATE, never PASS.

### F-06 — Evidence-store failure and audit independence need deterministic behavior
**Severity: Medium**

The contract specifies protected storage and tamper-evident audit, but does not define the order and atomicity of evidence writes, audit writes, hash manifest finalization, or response when one store is unavailable.

**Required design action:** define an evidence package lifecycle with staged/incomplete/final states; independent audit event delivery; retry bounds that cannot reconnect to the database; and explicit behavior for storage failure. A report must not claim a completed inspection unless all required evidence and audit records are durably committed and independently verifiable. Do not fall back to local disk, chat, CI artifacts or another unapproved store.

### F-07 — Control ownership needs explicit separation-of-duties rules
**Severity: Medium**

The ownership map names logical owners and counterpart reviewers, but does not explicitly prohibit one person from occupying incompatible roles or approving their own work. The phrase “as applicable” in the independent acceptance boundary could be read too broadly.

**Required design action:** define required roles for each decision, minimum separation between requestor/operator, owner approver, DBA approver, implementer and independent security/code reviewer, conflict-of-interest handling, and substitution rules. For production access, owner and DBA approvals must remain distinct and independently verifiable. No self-approval.

### F-08 — Dependency isolation acceptance needs a reproducible proof bundle
**Severity: Medium**

The contract correctly states that grep alone is insufficient and lists static/dynamic imports, package scripts, child processes, DI registration and bundling. It does not specify the required tools, exact outputs or how generated/bundled artifacts are reconciled with source-level dependency results.

**Required design action:** define a reproducible dependency-isolation evidence bundle: source import graph, dynamic-load/call-site inventory, package-script and child-process inventory, dependency-injection registration graph, build/bundle module graph, prohibited-symbol checks and reviewer sign-off. Any unresolved dynamic loading or generic process execution path must block acceptance until bounded or removed. Preserve the existing test CLI guard and prove no production route can invoke the mutating test harness.

### F-09 — Status and stop-reason precedence must be bound to the normative contract
**Severity: Medium**

The contract assigns the five-state evaluator but does not restate a complete status/stop-reason mapping or specify how multiple simultaneous conditions are prioritized. The earlier design and traceability documents are normative, but a future implementation could still produce ambiguous mappings.

**Required design action:** include a versioned truth table referencing design section 8, including all five statuses, stop reasons, precedence for missing required objects, authorization/identity failures, incomplete evidence, discrepancies, collection errors and audit/storage failures. Define which conditions prohibit report finalization and which permit only an explicitly incomplete report. No discrepancy or status may invoke remediation.

## 5. Trust-boundary completeness assessment

| Boundary | Assessment | Review conclusion |
|---|---|---|
| Owner/DBA authorization | Present, lifecycle detail incomplete | Resolve F-01 and F-07 |
| Recovery-readiness preflight | Present, mandatory default and exception gate documented | Retain as pre-connection hard gate |
| Target identity and endpoint | Present, binding protocol incomplete | Resolve F-02 and F-05 |
| Credential and secret handling | Present, capability limits incomplete | Resolve F-03 |
| TLS and database session | Present, verification requirements established | Retain verify-full equivalent; bind to target attestation |
| Effective privileges | Present, full checks and pre/post intent documented | Resolve F-05 and F-07 |
| Static SQL/query execution | Present, no arbitrary SQL and dependency review required | Preserve exact query-set approval and hash binding |
| Read-only transaction/snapshot | Present, operational failure lifecycle incomplete | Resolve F-04 and F-05 |
| Repository evidence | Present, immutable commit and provenance limits established | Retain exact commit pinning and legacy non-claims |
| Evidence storage/integrity | Present, failure/atomicity details incomplete | Resolve F-06 |
| Audit/report/status | Present, precedence and durability details incomplete | Resolve F-06 and F-09 |
| Dependency isolation | Present, acceptance evidence not yet operationalized | Resolve F-08 |
| Independent acceptance | Present, role-separation rules incomplete | Resolve F-07 |

## 6. Required disposition before implementation proposal

The next documentation-only technical design must close F-01 through F-09 by adding:
1. Authorization schema, issuer trust, revocation/replay and trusted-time rules.
2. Target-attestation schema and cryptographic peer-binding protocol.
3. Credential lease/capability contract.
4. Cancellation, disconnect, cleanup and partial-evidence state machine.
5. Canonical pre/post attestation and comparison rules.
6. Evidence/audit durability and failure lifecycle.
7. Separation-of-duties and approval-role matrix.
8. Reproducible dependency-isolation proof bundle.
9. Five-state status/stop-reason precedence table.

After that design is reviewed, a separate owner authorization is still required before any implementation. Implementation acceptance, disposable CI success, DBA approval and production inspection authorization remain distinct.

## 7. Final review conclusion

**CONDITIONAL ACCEPT.**

The architecture contract is a sound and appropriately conservative logical architecture baseline. It successfully preserves the existing disposable-test boundary and prohibits the most dangerous dependency paths. It is not yet detailed enough to serve as a complete implementation contract. Findings F-01 through F-09 must be addressed in a subsequent documentation-only design stage before implementation is proposed.

No code was changed or executed. No tests or CI jobs were run. No credentials were requested, no database was contacted, no production data was accessed, and no migration, repair, merge or deployment occurred.

Production inspection remains unauthorized.
