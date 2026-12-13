# Production Read-Only Inspector — Independent Detailed Technical Security Contract Review

Review stage: Stage 2AZ.3.29N  
Reviewed contract: `docs/PRODUCTION_INSPECTOR_DETAILED_TECHNICAL_SECURITY_CONTRACT.md`  
Architecture contract: `docs/PRODUCTION_INSPECTOR_ARCHITECTURE_ISOLATION_CONTRACT.md`  
Prior independent architecture review: `docs/PRODUCTION_INSPECTOR_ARCHITECTURE_ISOLATION_REVIEW.md`  
Normative design: `docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md`  
Traceability: `docs/PRODUCTION_INSPECTOR_IMPLEMENTATION_TRACEABILITY.md`  
Branch: `work/wp-01-owner-isolation-stage-2ae`

## 1. Scope and limitations

This is an independent documentation-level review of the detailed technical security contract against the referenced architecture, design, threat-model and traceability materials. It assesses whether findings F-01 through F-09 have been translated into sufficiently precise, consistent and testable requirements for a future implementation proposal.

This review does not inspect or execute source code, run tests or CI, validate cryptographic implementations, contact a database, request credentials, inspect production data, or establish operational readiness. It is not a penetration test, formal cryptographic review, DBA approval, implementation acceptance or production authorization.

## 2. Overall disposition

**CONDITIONAL ACCEPT — the contract materially resolves the architecture review findings at the documentation level, but several high-impact details and normative ambiguities must be closed before it can be treated as an implementation-ready technical baseline.**

The contract is substantially stronger than the preceding logical architecture. It provides proposed record schemas, lifecycle states, gate ordering, target and credential constraints, abort handling, evidence lifecycle, role separation, dependency proof requirements and status precedence. It preserves the test-only inspector boundary and clearly prohibits production access and mutation.

The review does not find a basis to reject the architecture direction. It does find unresolved implementation-critical decisions that cannot safely be left to an implementer or operator to infer.

## 3. Confirmed strengths

- **S-01 — Scope and authority are bounded:** the document explicitly states it is subordinate to the normative design and grants neither implementation nor production authority.
- **S-02 — Authorization has a real lifecycle:** unique authorization ID, execution nonce, dual approvals over the same canonical payload, revocation, expiry, cancellation, consumption and revalidation are specified.
- **S-03 — Target identity is multi-factor:** independent DBA attestation, TLS peer validation, server/database identity and source-role comparison are required; DNS or server-reported name alone is insufficient.
- **S-04 — Credential scope is constrained:** audience, target, database, role, execution binding, short lifetime, revocation and secret non-disclosure requirements are specified.
- **S-05 — Abort behavior is explicit:** terminal states, no reconnect/fallback/resume, bounded cleanup and honest treatment of unconfirmed cleanup are required.
- **S-06 — Evidence integrity has lifecycle states:** staging, partial, pending-audit, final and rejected states prevent incomplete evidence from being represented as a completed report.
- **S-07 — Separation of duties is addressed:** owner and DBA approvals are distinct; operator, implementer and reviewers have defined incompatible responsibilities.
- **S-08 — Dependency proof is broader than text search:** static/transitive imports, dynamic loading, process execution, package scripts, DI, bundle graph and guard preservation are included.
- **S-09 — Status semantics preserve narrow claims:** PASS is limited to the authorized comparison and cannot establish historical execution, schema correctness or release readiness.

## 4. Findings requiring further clarification

### R-01 — Trusted authorization service, revocation freshness and nonce atomicity
**Severity: High**

The contract requires an authoritative authorization service or signed revocation/consumption feed, a trusted clock and an atomic one-time nonce claim. It does not yet specify the trust and availability contract for those mechanisms.

Required clarification:
- Identify the authoritative systems of record for issuer authority, approval status, revocation and nonce consumption; distinguish live service checks from signed-feed validation.
- Define maximum revocation-feed age, clock skew, cache policy and fail-closed behavior during partitions or stale responses.
- Define the atomic nonce-claim operation, its consistency guarantees, uniqueness scope, durable commit semantics and recovery behavior if the claim response is lost.
- Define whether a consumed nonce remains consumed after a crash before connection. The safe default is yes; a new attempt requires new owner/DBA authorization.
- Specify how approver key compromise, identity-provider outage and emergency stop propagation are verified and audited.

The contract's rule to deny on uncertainty is correct, but an implementation cannot be reviewed until these system-level guarantees are concrete.

### R-02 — TLS certificate revocation policy is not fully fail-closed
**Severity: High**

The technical contract says to reject revoked certificates “where revocation checking is required,” while the normative design says reject revoked certificates “where revocation checking is supported.” Neither establishes one deterministic policy for OCSP/CRL availability, stapling, soft-fail behavior or private trust roots.

Required clarification:
- Define the certificate revocation policy for the selected client stack and trust environment.
- Specify whether OCSP/CRL is mandatory, how freshness and responder identity are verified, and whether unavailable or stale revocation information aborts.
- Explicitly prohibit soft-fail if revocation status is a required target-identity control.
- Define approved certificate rotation and trust-root rollover as a new attestation/authorization event; do not permit silent mid-run trust changes.

Until resolved, a trusted but revoked or uncheckable certificate could be treated inconsistently.

### R-03 — Credential capability and session privilege need an enforceable privilege model
**Severity: High**

The contract correctly requires database-enforced read-only privilege design and an execution-bound credential lease. However, a broker's audience/resource metadata does not itself constrain a PostgreSQL password or prove the actual session's effective capabilities.

Required clarification:
- Bind the credential lease to an independently approved role/privilege-matrix digest and exact server-side role identity.
- Define the database-side controls that prevent role membership inheritance, ownership, elevated attributes, unsafe routine execution and write-capable object privileges; prove these from the authenticated session.
- Specify how credential rotation/revocation affects an already authenticated session, including whether the session must be terminated by an independently controlled mechanism on cancellation.
- Prohibit reliance on client-side read-only flags as a substitute for database privilege restrictions and verified transaction read-only state.

This must remain consistent with normative design section 14.2 and the DBA-reviewed exact query-set privilege matrix.

### R-04 — Crash recovery and orphan-session handling require an external control boundary
**Severity: High**

The contract correctly prohibits reconnecting to clean up after a crash or network loss, but it does not define who detects an orphaned database session, how the session is identified safely, or who may terminate it.

Required clarification:
- Define a separately administered watchdog/operations procedure that detects stale sessions using a non-secret execution/session correlation identifier.
- Define the DBA-owned escalation and session termination process; it must not grant the inspector cancellation or administrative database privileges.
- Specify how an interrupted execution is permanently marked incomplete and how evidence/audit records are reconciled after process restart.
- Prohibit automatic inspector restart, resumption or session cleanup through a new database connection.

The inspector must not gain additional database privileges to solve its own cleanup problem.

### R-05 — Snapshot and concurrency guarantees need a concrete PostgreSQL model
**Severity: High**

The contract says snapshot identity and completeness must be compared and that intermediate privilege/operational changes must be monitored or prevented by an attested freeze. It leaves the actual isolation model and concurrency proof to a later design.

Required clarification:
- Select and justify the PostgreSQL transaction isolation/snapshot model for the exact catalog and ledger queries.
- Define whether all evidence must share one transaction snapshot, how snapshot identity is established, and what guarantees exist for catalog visibility during concurrent DDL.
- Identify which relevant changes are visible in the snapshot and which require external deployment/change-control monitoring or an operational freeze.
- Define how role/grant/ownership changes are detected across the collection interval without changing session identity.
- Treat unobservable intermediate changes, unavailable monitoring or unproven snapshot consistency as INDETERMINATE.

Pre/post equality alone is not sufficient if an intermediate event can invalidate evidence.

### R-06 — Evidence finalization and independent audit require crash-consistent reconciliation
**Severity: Medium-High**

The contract defines evidence states and requires independent audit durability, but the exact ordering between evidence finalization, audit receipt and report publication is not fully deterministic. It also does not define how a crash between writes is reconciled without producing duplicate or misleading audit records.

Required clarification:
- Define an idempotent execution/event identifier and append-only audit event sequence.
- Specify the authoritative commit point for FINAL and ensure report publication occurs only after evidence and audit durability are verified.
- Define recovery/reconciliation for STAGING and FINAL_PENDING_AUDIT packages after process restart, including who may reconcile and what evidence is needed.
- Require independent verification that artifact hashes, manifest, audit receipt and report all bind the same execution, authorization, target, query set and repository commit.
- Define how partial evidence is retained or securely deleted and how deletion is independently audited.

A storage outage or uncertain commit must never yield a completed report.

### R-07 — Separation of duties permits an ambiguous multi-role exception
**Severity: High**

Section 9.2 prohibits self-approval in general, but then allows a person holding multiple organizational roles to use separately attributable authority records. That wording could allow the same natural person to act as both owner and DBA, weakening the architecture review's explicit requirement for distinct, independent owner and DBA approval identities.

Required clarification:
- Require distinct natural persons for accountable-owner approval and DBA approval for every production inspection.
- Require distinct operator and independent reviewer identities; an implementer cannot independently approve their own implementation.
- If organizational emergency policy permits a narrowly defined exception, it must not be silently inferred here; it needs a separate owner-approved governance policy and explicit independent risk acceptance before any inspection authorization.
- Remove any implication that two role records from one person satisfy independent approval.

Distinct credentials or role labels do not by themselves create independence.

### R-08 — Dependency proof needs signed provenance and explicit coverage boundary
**Severity: Medium**

The proof bundle is appropriately comprehensive, but reproducibility and reviewer sign-off are not yet tied to a tamper-evident, independently retained artifact. Its scope also needs to include generated code and tool/plugin resolution inputs, not just the apparent inspector entry point.

Required clarification:
- Bind all outputs to the exact source commit, lockfile, build configuration, generated-code inputs, tool versions and clean-environment identity.
- Preserve machine-readable outputs and reviewer disposition in an immutable or tamper-evident evidence store with digests and independent sign-off.
- Define how code-generation, package lifecycle scripts, native modules, optional dependencies, conditional exports, build plugins and runtime configuration are covered.
- Define explicit exclusions and residual risks; unknown/unresolved modules or dynamic loading block acceptance.
- Verify the production bundle and runtime entrypoint actually match the analyzed source graph.

### R-09 — Status truth table remains partly conditional
**Severity: Medium-High**

The technical contract improves precedence, but several rows still say “ERROR or INDETERMINATE according to normative section 8,” and the normative design section 8 does not provide a full mapping for audit-store failure, cleanup uncertainty, process interruption or evidence-finalization failure. The technical document also distinguishes technical error from uncertain validity without mapping every failure mode to one result.

Required clarification:
- Keep design section 8 as the single normative authority, but update it through a separately reviewed documentation change to include a deterministic status/stop-reason matrix for every gate and terminal state.
- Define exactly when cleanup failure changes an otherwise valid result to ERROR or INDETERMINATE.
- Define whether partial reports have an overall status and ensure none can be interpreted as PASS/WARN or completed reconciliation.
- Provide one precedence table that is exhaustive, mutually exclusive at finalization, and covered by negative tests.
- Do not leave status selection to operator discretion or implementation interpretation.

## 5. Cross-document consistency assessment

| Area | Result | Required action |
|---|---|---|
| Disposable-test CLI and prohibited paths | Consistent | Preserve unchanged |
| Separate entry point and application-pool isolation | Consistent | Prove in future dependency bundle |
| Static SQL allowlist and no unsafe dependencies | Consistent | Bind exact query-set and privilege-matrix digests |
| Owner/DBA authorization | Substantially consistent | Close R-01 and R-07 |
| Target/TLS identity | Substantially consistent | Close R-02 |
| Effective privileges and credential scope | Substantially consistent | Close R-03 |
| Snapshot/concurrency controls | Incomplete technical selection | Close R-05 |
| Cancellation and partial evidence | Consistent in principle | Close R-04 and R-06 |
| Evidence and audit durability | Incomplete crash-recovery protocol | Close R-06 |
| Five-state status | Normative hierarchy stated, edge mapping incomplete | Close R-09 |
| Dependency isolation | Comprehensive scope, provenance incomplete | Close R-08 |
| Production authorization boundary | Consistent | Preserve as a permanent separate gate |

No contradiction was found that requires abandoning the architecture. The multi-role wording in R-07 and revocation/TLS ambiguities in R-01/R-02 are material and must not be carried into implementation unchanged.

## 6. Required closure package

Before an implementation proposal is prepared, a documentation-only follow-up must:
1. Define authorization-service trust, revocation freshness, nonce atomicity and crash semantics.
2. Make certificate revocation and trust-root rotation deterministic and fail-closed.
3. Bind the credential lease to the approved server-side role and privilege-matrix digest.
4. Define DBA-owned orphan-session detection and cleanup escalation.
5. Select and document the PostgreSQL snapshot/isolation and concurrency-observation model.
6. Specify crash-consistent evidence/audit finalization and reconciliation.
7. Require distinct natural persons for owner and DBA approvals and independent operator/reviewer roles.
8. Make dependency-analysis evidence tamper-evident and complete across generated/build/runtime inputs.
9. Update the normative five-state contract with an exhaustive gate/terminal-state truth table.

Then perform a separate independent review of the closure package. Even after documentation acceptance, implementation requires its own explicit authorization, exact file/test scope, disposable-only verification and independent acceptance. Production inspection requires a separate exact-target owner authorization and DBA attestation.

## 7. Final conclusion

**CONDITIONAL ACCEPT.**

The detailed technical security contract successfully translates the nine prior architecture findings into a substantially more precise design baseline. It is not yet implementation-ready because R-01 through R-09 contain unresolved trust, failure, concurrency, independence, evidence or status details. These should be closed in a follow-up documentation stage, not left to implementation discretion.

No code was changed or executed. No tests or CI jobs were run. No credentials were requested. No database was contacted. No production data was accessed. No migration, repair, merge or deployment occurred.

Production inspection remains unauthorized.
