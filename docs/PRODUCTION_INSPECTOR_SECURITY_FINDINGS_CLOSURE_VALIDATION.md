# Production Read-Only Inspector — Security Findings Closure Validation

Stage: 2AZ.3.29P  
Branch: `work/wp-01-owner-isolation-stage-2ae`  
Repository: `edojaefe666-cell/Project-Jerry-v46-Release-Candidate3`

## 1. Review method, scope and limitations

This stage performs a fresh cross-document validation of the Stage 2AZ.3.29O closure package against the exact branch versions of:

- `docs/PRODUCTION_INSPECTOR_DETAILED_TECHNICAL_SECURITY_CONTRACT_REVIEW.md`
- `docs/PRODUCTION_INSPECTOR_DETAILED_TECHNICAL_SECURITY_CONTRACT.md`
- `docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md`
- `docs/PRODUCTION_INSPECTOR_SECURITY_FINDINGS_CLOSURE.md`
- `docs/PRODUCTION_INSPECTOR_ARCHITECTURE_ISOLATION_CONTRACT.md`
- `docs/PRODUCTION_INSPECTOR_IMPLEMENTATION_TRACEABILITY.md`

The review re-traced R-01 through R-09 to their claimed closure text, checked cross-document precedence and role rules, and checked the proposed PostgreSQL isolation model against the official PostgreSQL 16 documentation.

**Review-method disclosure:** this is a separately performed, AI-assisted cross-document and public-documentation validation. It is not an independent human security assessment, formal audit, penetration test, cryptographic review, DBA sign-off or operational verification. No human reviewer identity is represented or fabricated.

No source code, tests, CI, credentials, database connections, production data or runtime infrastructure were used.

## 2. Overall disposition

**CONDITIONAL ACCEPT — the closure package materially addresses the nine findings at the documentation level, but two material closure issues remain before the package can be accepted as internally consistent and technically ready to inform an implementation proposal.**

- **V-01 / R-02 — TLS revocation wording remains inconsistent.**
- **V-02 / R-05 — the selected SERIALIZABLE READ ONLY DEFERRABLE baseline is incompatible with the documented hot-standby inspection option on supported PostgreSQL versions.**

These are documentation/design blockers, not permission to implement a workaround. The owner-review disposition from Stage 29O must not be upgraded to unconditional acceptance.

## 3. R-01 through R-09 validation matrix

| Finding | Validation result | Evidence and remaining boundary |
|---|---|---|
| R-01 Authorization trust and nonce atomicity | **Addressed at documentation level** | Closure package §§2 and technical contract §15 require authoritative identity/authority/revocation/nonce systems, freshness, trusted time, fail-closed outage handling, durable atomic nonce claim and conservative consumption after ambiguous response/crash. Actual provider, trust registry, freshness thresholds and atomic service are not selected or verified. |
| R-02 TLS certificate revocation | **Partially addressed — V-01 remains** | Closure package §3 and contract §15 require mandatory CRL/OCSP or equivalent checks, responder identity/freshness, hard abort and no soft-fail. However, contract §4.2 still says reject revoked certificates “where revocation checking is required,” and design §14.3 still says “revoked where revocation checking is supported.” Those conditional phrases conflict with the new mandatory rule. No client stack, PKI profile or concrete freshness thresholds have been selected. |
| R-03 Credential and effective privilege binding | **Addressed at documentation level** | Closure package §4 and contract §15 bind target/database, server role, query-set digest and DBA-approved privilege-matrix digest; require effective role/membership/ownership/object privilege checks; prohibit SET ROLE/client-only read-only substitution; and place session termination outside inspector privileges. No actual database role or privilege matrix has been provisioned or validated. |
| R-04 Orphan-session control | **Addressed at documentation level** | Closure package §5 and contract §15 require a separately administered watchdog, non-secret execution correlation, DBA-owned termination, no inspector reconnect/resume, permanent incomplete status after interruption, and INDETERMINATE for unconfirmed cleanup. No watchdog or operational procedure is selected or proven to exist. |
| R-05 Snapshot and concurrency model | **Partially addressed — V-02 remains** | Closure package §6 and contract §15 select one bounded SERIALIZABLE READ ONLY DEFERRABLE transaction, no weaker fallback, and external monitoring/freeze for transient grants, DDL, deployment and failover. This is not compatible with the design's permitted hot-standby path: PostgreSQL 16 documentation says SERIALIZABLE is unavailable in hot standby and REPEATABLE READ is the strictest supported isolation level there. The current contract therefore cannot apply its single selected baseline to both primary and standby. |
| R-06 Evidence/audit crash consistency | **Addressed at documentation level** | Closure package §7 and contract §15 specify unique execution/event IDs, append-only independent audit, durable/hash-verified artifacts, FINAL_PENDING_AUDIT, no automatic promotion, custodian-only reconciliation and independent verification before publication. No evidence or audit service is selected, configured or tested. |
| R-07 Separation of duties | **Addressed at documentation level** | Closure package §8 and contract §9.2/§15 explicitly require distinct natural persons for owner/DBA and operator/reviewer; distinct accounts or role labels held by one person do not qualify; no implied multi-role exception. Actual approvers and organizational policy remain unverified. |
| R-08 Dependency-proof provenance | **Addressed at documentation level** | Closure package §9 and contract §10/§15 cover source/tree, lockfile, build config, generated inputs, lifecycle scripts, native/optional dependencies, conditional exports, build plugins, runtime config, tool versions, clean environment, tamper-evident evidence and unresolved dynamic-loading blockers. No proof bundle has been generated or independently reviewed. |
| R-09 Five-state status truth table | **Addressed at documentation level** | Design §8 now defines mutually exclusive statuses, precedence, partial/terminal rules and gate/stop-reason matrix. Contract §11 and closure package §10 defer to design §8. The normative rule correctly reserves ERROR for known technical failure with identity, retained evidence integrity and cleanup confirmed; uncertainty is INDETERMINATE. No implementation or negative tests have validated the truth table. |

## 4. Material validation findings

### V-01 — Mandatory TLS revocation policy is not synchronized across normative documents

**Severity: High — documentation closure required.**

The new closure package and contract addendum require certificate revocation checking and prohibit soft-fail. However:

- Technical contract §4.2 retains the qualifier “where revocation checking is required.”
- Normative design §14.3 retains the qualifier “where revocation checking is supported.”
- The newer closure text requires the selected client stack to implement approved CRL/OCSP or equivalent checks and to abort if status is missing, stale, unavailable, revoked or unverifiable.

An implementer could read the older language as permitting a stack without revocation support, contrary to the closure package. The normative design should be authoritative and all controlled copies should state the same mandatory rule.

**Required resolution:** update the normative design and technical contract wording so revocation status is a mandatory target-identity gate; specify that unavailable, stale, revoked or unverifiable status fails closed; prohibit soft-fail; and make clear that the chosen client stack/PKI profile and freshness thresholds must be selected and validated before implementation acceptance. No client stack or PKI configuration should be invented in this documentation review.

### V-02 — SERIALIZABLE READ ONLY DEFERRABLE cannot be the common baseline for primary and hot standby

**Severity: High — architecture decision required.**

The design and architecture materials permit or prefer an approved read replica/standby where suitable. The Stage 29O closure package proposes one `SERIALIZABLE READ ONLY DEFERRABLE` transaction for the entire catalog/ledger collection and says not to fall back to weaker isolation.

The official PostgreSQL 16 documentation explicitly states that SERIALIZABLE is not available in hot standby; the strictest supported isolation level in hot standby is REPEATABLE READ. An attempt to set SERIALIZABLE in hot standby produces an error. PostgreSQL documentation also explains that REPEATABLE READ on a standby can expose a transient state inconsistent with any serial execution on the primary.

References:
- PostgreSQL 16, Hot Standby, limitations and supported transaction commands: https://www.postgresql.org/docs/16/hot-standby.html
- PostgreSQL 16, MVCC caveats and hot-standby isolation limitation: https://www.postgresql.org/docs/16/mvcc-caveats.html
- PostgreSQL 16, transaction isolation and repeatable-read snapshot behavior: https://www.postgresql.org/docs/16/transaction-iso.html
- PostgreSQL 16, SET TRANSACTION and DEFERRABLE behavior: https://www.postgresql.org/docs/16/sql-set-transaction.html

This is not a minor wording issue: the proposed universal baseline cannot execute on the permitted hot-standby target. The existing “no weaker fallback” rule correctly prevents an operator from silently downgrading isolation, but the design has not chosen a coherent source-role policy.

**Required owner/DBA architecture decision (not made by this review):** choose and document one of these directions:
1. Make the SERIALIZABLE READ ONLY DEFERRABLE profile primary-only, and require a separate exact-target owner/DBA authorization for primary inspection; or
2. Define a separately reviewed standby consistency profile that explicitly acknowledges PostgreSQL's REPEATABLE READ limitations, narrows the claims and acceptance semantics, and is approved by owner/DBA; or
3. Remove hot-standby inspection from scope until a supported, defensible consistency model is established.

Do not implement an automatic downgrade. The exact catalog query set and supported PostgreSQL versions must be validated against the selected profile. Explicit system-catalog queries, MVCC behavior and concurrent DDL visibility must be assessed query by query; one transaction snapshot alone must not be overclaimed as proof that all database metadata is globally frozen.

## 5. Cross-document consistency checks

- **Status authority:** design §8 is clearly normative; technical contract §11 and closure package §10 defer to it. No conflicting final-status precedence was found in the reviewed closure text.
- **Partial evidence:** design §8.3, contract §8 and closure package §7 consistently prohibit treating partial/pending-audit evidence as completed PASS/WARN reconciliation.
- **Separation of duties:** contract §9.2 and closure package §8 consistently require distinct natural persons; the prior multi-role ambiguity is removed.
- **Authorization and replay:** contract §§3 and 15 and closure package §2 consistently require fail-closed authorization verification and durable one-time nonce consumption.
- **Evidence/audit:** design §8.3, contract §§8 and 15, and closure package §7 consistently require finalization and independent audit verification before completed report publication.
- **Implementation boundary:** traceability controls remain Planned; documentation does not imply implementation, test or production readiness.
- **Disposable-test boundary:** the existing test-only inspector guard remains explicitly protected; no request to weaken or repurpose it was found.

## 6. Acceptance boundary and next required stage

The Stage 29O package has substantially closed the original R-01–R-09 wording gaps, but **R-02 and R-05 remain open for cross-document consistency and technical feasibility**. The package is therefore conditionally accepted only as a documentation closure draft.

Recommended next stage: **Stage 2AZ.3.29Q — Close TLS Policy and PostgreSQL Source-Role Snapshot Conflicts.**

That stage should be documentation-only and limited to:
1. Synchronizing mandatory fail-closed TLS revocation wording across the normative design and detailed technical contract.
2. Recording an explicit owner/DBA source-role and snapshot-profile decision for primary versus hot standby, without silently weakening isolation.
3. Updating the traceability/closure records to mark R-02 and R-05 accurately.
4. Re-fetching and verifying every changed document on the same branch.

No source-code change, test, CI run, credential request, database connection, production evidence collection, merge or deployment is authorized by this recommendation.

## 7. Final non-authorization statement

This validation does not constitute independent human security acceptance, implementation approval, DBA approval, production readiness or production authorization. All infrastructure-dependent controls remain unproven until separately selected, implemented, tested on disposable infrastructure and independently reviewed. Any production inspection still requires a separate exact-target owner authorization and DBA attestation.

No source code or tests were changed or executed. No CI job was run. No credentials were requested. No database was contacted. No production data was accessed. No migration, repair, backup, restore, PITR, merge or deployment occurred.

**Final disposition: CONDITIONAL ACCEPT — V-01 and V-02 must be closed before unconditional documentation acceptance or an implementation proposal.**


## 8. Stage 2AZ.3.29Q — TLS and source-role conflict closure addendum

Stage 29Q updated and synchronized the normative design, detailed technical contract, closure package and implementation traceability matrix.

### V-01 / R-02 — TLS revocation policy synchronized

The normative design §14.3 and technical contract §4.2 / §15 now require certificate revocation status as a mandatory peer-identity gate. Missing, stale, expired, revoked, unavailable or unverifiable status is a hard fail-closed abort; soft-fail is prohibited.

The documentation now distinguishes PostgreSQL libpq's documented CRL configuration from generic OCSP claims. PostgreSQL 16 libpq documentation identifies `sslcrl` / `sslcrldir` and `PGSSLCRL` / `PGSSLCRLDIR`, and documents that CRLs are checked when configured. It documents `verify-full` for chain and hostname validation. The documentation does **not** assume libpq supports OCSP. A concrete driver/libpq/OpenSSL build, CRL distribution/freshness policy and enforcement behavior still require selection and validation before implementation acceptance.

Official reference: https://www.postgresql.org/docs/16/libpq-ssl.html

### V-02 / R-05 — primary-only SERIALIZABLE profile adopted as the initial design boundary

The normative design §14.4–14.5 and technical contract §§3–4, 7 and 15 now define the initial consistency profile as:

- Primary-only; hot standby/read-replica targets are out of scope and must be rejected before credentials or evidence collection.
- One bounded `SERIALIZABLE READ ONLY DEFERRABLE` transaction for the complete approved catalog/ledger collection.
- No fallback to REPEATABLE READ, READ COMMITTED, multiple snapshots, another endpoint or another source role.
- Failure to obtain the safe snapshot within the approved bound aborts.
- A future standby profile requires a separate technical design, explicit limitations/acceptance semantics, exact version/query validation and separate owner/DBA approval.
- The primary source role and recovery state must remain verified at the required checkpoints; failover, switchover or recovery-state transition invalidates the run.
- DBA-approved change-control/role-grant monitoring or an enforceable freeze remains necessary for transient operational changes that a database snapshot alone cannot exclude.

This is a conservative initial architecture constraint, **not** an actual DBA target attestation, owner approval for a production run, or evidence that any target is available. The exact PostgreSQL version matrix and catalog query set remain future validation work.

Official PostgreSQL 16 references:
- Hot standby: https://www.postgresql.org/docs/16/hot-standby.html — explicitly states SERIALIZABLE is not available in hot standby.
- Transaction isolation: https://www.postgresql.org/docs/16/transaction-iso.html
- SET TRANSACTION: https://www.postgresql.org/docs/16/sql-set-transaction.html

### 29Q cross-document verification checklist

- [x] Normative design §14.3 no longer makes revocation checking conditional on support.
- [x] Technical contract §4.2 no longer makes revocation checking conditional on requirement.
- [x] libpq CRL capability is described accurately; OCSP support is not assumed.
- [x] Normative design no longer prefers or permits standby use under the initial SERIALIZABLE profile.
- [x] Technical contract source-role authorization and observation fields specify primary-only.
- [x] Closure package R-02 and R-05 wording matches the updated design.
- [x] Traceability controls T-05, T-09 and T-11 reflect mandatory revocation and primary-only snapshot constraints.
- [x] Existing disposable-test guard and all no-production-authorization boundaries remain unchanged.

**Stage 29Q documentation result: V-01 and V-02 closed at the cross-document wording/design level.** This does not close the need for actual PKI/client-stack validation, PostgreSQL version/query validation, owner/DBA sign-off, independent human security review, implementation tests or production authorization.

No source code or tests were changed or executed. No CI job was run. No credentials were requested. No database was contacted. No production data was accessed. No migration, repair, backup, restore, PITR, merge or deployment occurred.


### Additional controlled-document synchronization

Stage 29Q also synchronized the active readiness and architecture controls and superseded the earlier threat-model preference for replicas:

- `docs/PRODUCTION_MIGRATION_EVIDENCE_READINESS.md`: primary-only source verification and no standby downgrade.
- `docs/PRODUCTION_INSPECTOR_ARCHITECTURE_ISOLATION_CONTRACT.md`: T-09 renamed to primary-only source-role policy.
- `docs/PRODUCTION_READ_ONLY_INSPECTOR_THREAT_MODEL_REVIEW.md`: Stage 29Q addendum explicitly supersedes the earlier replica preference for the initial profile.

The historical design-consistency and earlier review findings remain historical records; they are not silently rewritten. Their current disposition is governed by the Stage 29Q normative design and superseding addenda.
