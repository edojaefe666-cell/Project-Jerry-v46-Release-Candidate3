# Production Inspector Design — Consistency Review

Status: documentation review only — no implementation or production authorization.

## 1. Review scope

Compared the following branch files:
- docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md
- docs/PRODUCTION_READ_ONLY_INSPECTOR_THREAT_MODEL_REVIEW.md
- docs/PRODUCTION_MIGRATION_EVIDENCE_READINESS.md
- scripts/inspect-sql-migration-ledger.ts (to confirm the existing disposable-test-only boundary)

Review objective: determine whether the updated production-inspector design, threat-model findings, readiness checklist, and current test-only inspector describe compatible safety requirements and status semantics.

No code was changed or executed. No tests were run. No credentials were requested. No database was contacted. No production data was accessed.

## 2. Overall result

**Disposition: DESIGN CLARIFICATIONS INCORPORATED, BUT CROSS-DOCUMENT ALIGNMENT IS STILL REQUIRED BEFORE IMPLEMENTATION.**

The updated design specification now contains all eight mandatory threat-model clarification topics. The existing CLI remains explicitly guarded by NODE_ENV=test and a disposable database-name allowlist.

The documents are not yet fully synchronized. The readiness checklist retains older, weaker connection-control and status language, and the threat-model review still describes the clarifications as outstanding. These are documentation consistency issues, not evidence of a production vulnerability or production inspection.

## 3. Findings

### F-01 — Readiness checklist uses weaker TLS wording
- **Severity:** High
- **Sources:** PRODUCTION_MIGRATION_EVIDENCE_READINESS.md, section B; PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md, sections 5 and 14.3; threat-model review, T6.
- **Finding:** The readiness checklist says to require verified TLS where supported and reject untrusted certificates. The updated design requires both certificate-chain validation and hostname verification against the exact DBA-attested endpoint, with no encryption-only or insecure fallback.
- **Required alignment:** Update the checklist to require full peer identity verification equivalent to PostgreSQL verify-full, explicit expected hostname/SNI, approved trust roots, and negative tests for both untrusted certificates and hostname mismatch.

### F-02 — Readiness checklist does not enumerate complete effective-role checks
- **Severity:** High
- **Sources:** Readiness checklist, section B; design, sections 5 and 14.2; threat-model review, T3.
- **Finding:** The checklist asks for a least-privilege/read-only identity and privilege verification but does not enumerate inherited role memberships, elevated role attributes, ownership, and effective privileges across all queried objects.
- **Required alignment:** Add the complete DBA-reviewed privilege matrix and pre/post collection checks required by design section 14.2. Abort if unexpected write or administrative capability exists or cannot be ruled out.

### F-03 — Query side-effect restrictions are not equally explicit in the checklist
- **Severity:** High
- **Sources:** Readiness checklist, section B; design, sections 6 and 14.1; threat-model review, T4.
- **Finding:** The checklist says planned queries must not invoke side-effecting functions but does not explicitly prohibit arbitrary/user-defined/extension functions, unreviewed views, dynamic SQL, or caller-supplied expressions.
- **Required alignment:** Require fixed, versioned SQL templates; static query allowlisting; no caller-supplied SQL; no unreviewed functions, extensions, routines, or views; query dependency review and template hashes.

### F-04 — PASS/WARN semantics conflict for incomplete evidence
- **Severity:** Critical
- **Sources:** Readiness checklist, Reconciliation rules; design, sections 8 and 14.5/14.8; threat-model review, T8.
- **Finding:** The readiness checklist currently classifies incomplete evidence as WARN. The updated design requires truncation, incomplete pagination, inconsistent snapshot, or failed completeness checks to prevent PASS and be classified ERROR or INDETERMINATE according to cause. WARN is intended for complete-enough evidence with a documented non-fatal ambiguity, such as unverified legacy provenance.
- **Required alignment:** Replace the readiness checklist status definitions with the design's exact five-state model. Incomplete or unverifiable evidence must never be WARN if that could be interpreted as acceptable reconciliation; use ERROR or INDETERMINATE.

### F-05 — Replica/primary policy and freshness requirements are absent from readiness checklist
- **Severity:** High
- **Sources:** Readiness checklist, sections A/B; design, section 14.4; threat-model review, T7.
- **Finding:** The checklist records a maintenance window and operational contact but does not define preference for an approved read replica, replica freshness/lag reporting, or the additional approval and resource bounds required for primary inspection.
- **Required alignment:** Add source role (primary/standby), freshness/lag evidence and thresholds. Require separate owner/DBA approval, an agreed window, and stricter resource bounds if the primary must be inspected.

### F-06 — Snapshot consistency and concurrency controls are under-specified in readiness checklist
- **Severity:** High
- **Sources:** Readiness checklist, sections D/E and Stop conditions; design, sections 14.5 and 14.7; threat-model review, T8.
- **Finding:** The checklist asks for complete results and collection timestamps but does not define a consistent snapshot, deterministic pagination, row-count/completeness checks, post-collection target/privilege checks, or abort behavior for concurrent migration, grant, endpoint, and failover changes.
- **Required alignment:** Add the exact snapshot/completeness and concurrent-change controls from design sections 14.5 and 14.7. Partial evidence cannot produce PASS.

### F-07 — Evidence confidentiality and storage requirements differ
- **Severity:** High
- **Sources:** Readiness checklist, Required evidence package; design, sections 10 and 14.6; threat-model review, T9/T12.
- **Finding:** The checklist calls for raw access-controlled outputs and evidence hashes, while the design further requires encrypted storage, named need-to-know access, separation of raw evidence from sanitized summaries, retention/deletion policy, no public CI artifacts, and tamper-evident audit storage.
- **Required alignment:** Add these explicit controls to the readiness checklist. If the approved evidence store, access policy, retention rule, or integrity mechanism is unavailable, do not collect production evidence.

### F-08 — Backup/PITR prerequisite is present only in readiness checklist
- **Severity:** Medium
- **Sources:** Readiness checklist, section C; design, sections 4, 7, 11, and 14.
- **Finding:** The checklist requires a recent backup, PITR coverage, and restore-test evidence before production inspection. The design does not currently identify this as a prerequisite.
- **Required alignment:** Owner/DBA must decide explicitly whether backup/PITR and restore-test evidence is a mandatory go/no-go prerequisite for a strictly read-only inspection. If mandatory, add it to the design's authorization/preflight gate; if not, revise the checklist with a documented rationale. Do not silently drop this safeguard.

### F-09 — Threat-model review conclusion is stale after section 14 was added
- **Severity:** Medium
- **Sources:** Threat-model review, sections 8–9; design, section 14.
- **Finding:** The threat-model review still says the eight clarifications must be incorporated before implementation. They are now present in design section 14, but the review record has not been updated to acknowledge that response or to state whether the reviewer has re-evaluated it.
- **Required alignment:** Preserve the original finding and review history. Add a dated follow-up addendum stating that all eight topics are present in the design, while clearly noting that this is a document cross-check, not an independent re-performance of security review or implementation approval.

### F-10 — Design status model and checklist status model need one authoritative definition
- **Severity:** High
- **Sources:** Design, section 8; readiness checklist, Reconciliation rules; threat-model review, sections 5 and 8.
- **Finding:** The documents use overlapping but non-identical descriptions of FAIL, WARN, ERROR, and INDETERMINATE. A future implementation could classify the same condition differently.
- **Required alignment:** Make design section 8 the authoritative status contract and have the checklist reproduce its definitions verbatim or refer to that versioned contract. Define precedence where multiple conditions occur: safety-control failure or incomplete evidence must override a nominal comparison result; material discrepancy remains FAIL only when evidence and controls are otherwise valid.

## 4. Existing CLI boundary check

The current scripts/inspect-sql-migration-ledger.ts source still:
- Rejects CLI execution unless NODE_ENV=test.
- Requires MIGRATION_DATABASE_URL.
- Restricts database names to the disposable jerry_test, jerry_ci, jerry_disposable, or jerry_bootstrap prefixes.
- Uses BEGIN READ ONLY for its disposable test inspection.
- Does not call the migration runner or create the ledger table.
- Reports only repository filename, manifest inventory, and ledger-name reconciliation; its output explicitly disclaims historical SQL-byte verification, schema equivalence, and production readiness.

This source-level confirmation is not a runtime test, and it does not establish production safety. The existing test-only restriction must remain unchanged.

## 5. Required closure before any implementation proposal

A documentation-only follow-up should:
1. Align the readiness checklist with design sections 14.1–14.8 and the authoritative status model.
2. Resolve the backup/PITR prerequisite decision explicitly with owner/DBA input; absent that input, retain the stricter checklist requirement.
3. Add a follow-up addendum to the threat-model review acknowledging the incorporated design clarifications without claiming a new independent security approval.
4. Preserve the separate production inspector architecture and current test CLI guard.
5. Keep implementation, production connection, credential provisioning, queries, migration, repair, merge, and deployment out of scope until separately proposed and explicitly authorized.

## 6. Final disposition

**Stage 2AZ.3.29E review completed.** The updated design is materially stronger and includes all eight required threat-model topics. However, the readiness checklist and threat-model review record need a documentation-only synchronization pass before an implementation proposal should be considered.

No production inspector was implemented or run. No production connection, query, credential, migration, repair, merge, or deployment occurred. Production migration history, live ledger consistency, and live schema equivalence remain unverified.
