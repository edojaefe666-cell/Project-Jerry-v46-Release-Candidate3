# Production Read-Only Inspector — Security Findings Closure Package

Stage: 2AZ.3.29O  
Branch: `work/wp-01-owner-isolation-stage-2ae`  
Independent review: `docs/PRODUCTION_INSPECTOR_DETAILED_TECHNICAL_SECURITY_CONTRACT_REVIEW.md`

## 1. Scope and disposition

This documentation-only package resolves R-01 through R-09 by updating the normative status model, correcting the separation-of-duties ambiguity and adding binding technical requirements for authorization trust, TLS revocation, database privileges, orphan sessions, PostgreSQL snapshot consistency, evidence/audit crash recovery and dependency-proof provenance.

**Owner-review disposition: DOCUMENTATION FINDINGS ADDRESSED — INDEPENDENT VALIDATION REQUIRED.** This is not independent acceptance, implementation approval or production authorization.

## 2. R-01 — Authorization trust and nonce atomicity

The future design must identify authoritative systems of record for human identity/role authority, approval/revocation and nonce consumption. Define trusted issuer/key registry, authority freshness, key rotation/compromise, maximum signed revocation-feed age, cache policy, trusted UTC clock/skew, outage and emergency-stop propagation. Stale feeds, partitions, unavailable services or ambiguous responses deny progression. Nonce claim must be atomic, durable and bound to authorization/execution IDs. A lost/ambiguous claim response consumes the nonce conservatively, including after a crash before connection; retry requires new owner/DBA approval and nonce.

## 3. R-02 — TLS revocation

Certificate chain, exact hostname/SNI, approved trust root and current certificate revocation status are mandatory. The selected client/PKI profile must enforce a reviewed revocation mechanism and maximum status age; missing, stale, unavailable, revoked or unverifiable status is a hard abort and soft-fail is prohibited. PostgreSQL libpq documents CRL configuration through `sslcrl` / `sslcrldir` or `PGSSLCRL` / `PGSSLCRLDIR`; exact build enforcement and freshness behavior must be validated. Do not assume libpq supports OCSP. Use OCSP only if the chosen client stack explicitly supports and validates responder identity and freshness. Certificate/trust-root rotation requires a new DBA target attestation and new owner/DBA authorization; no silent mid-run trust update.

## 4. R-03 — Credential and privilege binding

Authorization and credential lease bind exact target/database, server-side role identity, query-set digest and DBA-approved privilege-matrix digest. Session checks prove role attributes, inherited memberships, ownership and relevant object/routine privileges, with no write/ownership/administrative capability. No SET ROLE or client-only read-only flag substitutes. Credential revocation does not prove an established PostgreSQL session ended; cancellation/expiry requires independently controlled DBA/watchdog termination or verified natural closure. Inspector receives no administrative termination privilege.

## 5. R-04 — Orphan-session control

A separately administered watchdog detects stale sessions using a non-secret execution correlation ID. DBA owns escalation and any termination through an independently authorized channel. Inspector never reconnects for cleanup, restarts or resumes. Crash/interruption permanently marks execution incomplete; evidence reconciliation is performed only by a separately authorized custodian. Unconfirmed cleanup is INDETERMINATE.

## 6. R-05 — PostgreSQL snapshot and concurrency

The initial supported consistency profile is primary-only and uses one bounded `SERIALIZABLE READ ONLY DEFERRABLE` transaction for the complete approved catalog/ledger collection. PostgreSQL 16 documentation states that SERIALIZABLE is unavailable in hot standby; REPEATABLE READ is the strictest available level there. Hot standby is therefore out of scope; no automatic downgrade is permitted. A future standby profile requires a separate technical design, explicit limitations and acceptance semantics, exact version/query validation, and owner/DBA approval. Failure to obtain a safe snapshot within the approved bound aborts. Deterministic keyset pagination stays within the one transaction. MVCC does not prove absence of transient grants, role, DDL, deployment or failover events; DBA-approved external change-control/role-grant monitoring or enforceable freeze must cover the interval. Unobservable changes mean INDETERMINATE.

## 7. R-06 — Evidence and audit crash consistency

Use unique execution IDs and monotonic idempotent event IDs in an append-only independently administered audit service. FINAL requires all artifacts durably stored and hash-verified, a manifest binding authorization/target/query set/commit/snapshot, durable audit acknowledgement of the complete event sequence and manifest digest, and independent verification before report publication. Crash between writes leaves STAGING or FINAL_PENDING_AUDIT; no automatic promotion. Only separately authorized custodian may reconcile from immutable receipts. Uncertain state is INDETERMINATE. Partial retention/deletion follows pre-approved policy and deletion is audited. No local/GitHub/CI/chat fallback.

## 8. R-07 — Distinct-person separation of duties

Owner and DBA approvers are distinct natural persons; distinct accounts or role records held by one person are insufficient. Operator and independent run reviewer are distinct. Implementer cannot independently accept own implementation. No multi-role exception is implied.

## 9. R-08 — Dependency-proof provenance

Proof binds exact source commit/tree, lockfile, build configuration, generated-code inputs, lifecycle scripts, native/optional dependencies, conditional exports, build plugins, runtime configuration, tool versions and clean-environment identity. Preserve machine-readable graph outputs and independent reviewer disposition in immutable/tamper-evident storage with digests. Unknown modules, unresolved dynamic loading, unbounded process execution or source/bundle mismatch block acceptance. Document exclusions and residual risks.

## 10. R-09 — Normative status model

The normative design section 8 now provides mutually exclusive statuses, precedence, partial-package rules and a gate/stop-reason matrix. INDETERMINATE applies to uncertainty in authorization, target, TLS, privileges, read-only state, snapshot, completeness, evidence, audit or cleanup. ERROR applies only to a known technical failure with identity, retained-evidence integrity and cleanup confirmed. FAIL requires a supported discrepancy with valid evidence. WARN is limited to complete-enough valid evidence with a non-fatal limitation. PASS requires all controls, evidence and audit finalization. Partial packages cannot be PASS/WARN or completed reconciliations.

## 11. Authority and non-authorization

The updated design section 8 is the sole normative status contract. The technical contract contains the binding R-01–R-09 addendum and a corrected distinct-person rule. This package records owner-review closure only.

No source code or tests were changed or executed. No CI job was run. No credentials were requested. No database was contacted. No production data was accessed. No migration, repair, backup, restore, PITR, merge or deployment occurred. The disposable-test inspector guard remains untouched.

**Independent acceptance remains pending. Implementation and production inspection remain unauthorized.**


## Stage 2AZ.3.29T — Compatibility review finding closure requirements

The follow-on review findings 29S-F01, 29S-F02 and 29S-F03 remain open. Their formal evidence requirements, objective acceptance criteria, stop conditions, approval roles and closure records are maintained in:

`docs/PRODUCTION_INSPECTOR_COMPATIBILITY_FINDING_CLOSURE_REQUIREMENTS.md`

This 29T register is a planning/evidence-control artifact only. It does not close any finding, validate an implementation, select a production provider/runtime/PKI/query set, authorize tests or CI changes, or grant production access. Independent human review and the required owner/DBA/PKI approvals remain outstanding.
