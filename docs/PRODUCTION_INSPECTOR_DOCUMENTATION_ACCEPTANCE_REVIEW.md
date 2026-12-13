# Production Inspector Documentation — Independent Acceptance Review

Status: documentation acceptance review only — no implementation or production authorization.

Review date: 2026-12-13  
Branch: `work/wp-01-owner-isolation-stage-2ae`

## 1. Scope and sources

Reviewed the following branch documents together:

- `docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md`
- `docs/PRODUCTION_READ_ONLY_INSPECTOR_THREAT_MODEL_REVIEW.md`
- `docs/PRODUCTION_MIGRATION_EVIDENCE_READINESS.md`
- `docs/PRODUCTION_INSPECTOR_DESIGN_CONSISTENCY_REVIEW.md`

The review also considered the documented boundary of `scripts/inspect-sql-migration-ledger.ts`, which remains a disposable-test-only tool.

This was an independent documentation cross-check of the current text, not a code audit, database inspection, DBA attestation, penetration test, or independent re-performance of the original threat model. No code was changed or executed; no tests were run; no credentials were requested; no database was contacted.

## 2. Acceptance disposition

**CONDITIONAL DOCUMENTATION ACCEPTANCE — NOT READY TO AUTHORIZE IMPLEMENTATION.**

The core control requirements are now substantially aligned across the design, threat-model follow-up, and readiness checklist. The eight mandatory design topics are represented: static query allowlisting, effective-role verification, authenticated TLS peer identity, replica/primary policy, snapshot completeness, evidence confidentiality, concurrent-change detection, and narrow PASS semantics.

The documents are suitable as a coordinated planning baseline, subject to closure of the explicit items in section 4. This acceptance does not authorize implementation or production inspection.

## 3. Areas found aligned

1. **Architecture boundary:** A future production inspector is separate from the existing disposable-test CLI. The current test guard is not to be weakened or repurposed.
2. **Target and authorization:** Exact target attestation and separate owner authorization are required; ambiguity fails closed.
3. **Query safety:** Fixed, reviewed, version-controlled SQL templates are required. Arbitrary caller SQL, unreviewed functions/extensions/views, and dynamic query construction are excluded.
4. **Privileges:** The documents require current/effective role and inherited-membership checks, elevated-attribute and ownership checks, an object-level privilege matrix, and post-collection checks.
5. **TLS:** Certificate-chain and hostname verification against the DBA-attested endpoint, approved trust roots, expected hostname/SNI, and no insecure fallback are specified.
6. **Operational bounds:** Replica preference, freshness/lag evidence, primary-specific approval, bounded resources, and no unsafe automatic retries are addressed.
7. **Completeness and concurrency:** Immutable repository pinning, deterministic ordering, pagination/completeness accounting, snapshot consistency, and detection of endpoint, privilege, migration, and deployment changes are addressed.
8. **Evidence protection:** Raw evidence is separated from sanitized summaries and must be encrypted, access-controlled, audited, integrity-protected, and retained/deleted under an approved policy.
9. **Status semantics:** The readiness checklist identifies design section 8 as authoritative. Incomplete or unverifiable evidence cannot be downgraded to WARN or PASS; safety/completeness failures take precedence over nominal comparison outcomes.
10. **Threat-model history:** The follow-up addendum acknowledges that the eight clarification topics were incorporated while preserving the original review conclusion and explicitly disclaiming a new independent security approval.

## 4. Remaining closure items

### A-01 — Backup/PITR requirement is not yet a shared design preflight gate

**Severity: High — implementation-blocking documentation decision.**

The readiness checklist retains successful backup evidence, PITR coverage, and restore-test evidence as mandatory by conservative default until an explicit owner/DBA decision is documented. The threat-model addendum acknowledges this checklist position. However, the design specification's authorization/preflight requirements do not yet expressly make these three items a mandatory default gate or define the controlled exception process.

**Required closure:** Before any implementation proposal, either:
- update the design specification to state that backup/PITR and restore-test evidence are mandatory preflight gates by default, with any exception requiring an explicit, recorded owner/DBA decision; or
- record an explicit owner/DBA decision that changes the prerequisite, then synchronize the design and checklist with its rationale.

Until this is resolved, retain the stricter checklist requirement. Do not infer a waiver.

### A-02 — Status contract is duplicated and therefore susceptible to drift

**Severity: Medium — documentation-maintenance requirement.**

The checklist points to design section 8 as authoritative but also reproduces the five-state definitions. This is understandable for operational usability, but future edits could create divergence.

**Required closure:** Keep the design section 8 as the single normative definition. Mark the checklist text explicitly as a controlled reproduction that must be updated in the same change whenever the normative contract changes, or replace the duplicated definitions with a direct reference plus a concise operational summary. No status semantics should be changed as part of this editorial decision.

### A-03 — Acceptance is not implementation approval

**Severity: Critical boundary condition.**

The current documents describe requirements, not a completed implementation. They do not establish that a future code path actually enforces the controls, that a DBA has approved the query/privilege matrix, that a target has been attested, or that production evidence has been collected.

**Required closure:** Any implementation proposal must be a separate, explicitly authorized stage with its own threat-informed design-to-code traceability, test plan, independent code/security review, DBA review, and preserved test-only CLI guard. Production connection and inspection must remain separately authorized after implementation acceptance.

## 5. Existing inspector boundary

The current inspector remains documented as disposable-test-only. This documentation review did not execute or re-test it. No evidence from this review should be interpreted as production safety proof, historical migration execution proof, live ledger reconciliation, schema equivalence, or release readiness.

## 6. Final decision

**Conditionally accepted as a coordinated documentation planning baseline only.**

A-01 must be resolved before an implementation proposal is considered. A-02 should be closed in the same documentation-only synchronization pass. A-03 remains a permanent authorization boundary.

No implementation, production connection, credential provisioning, database query, migration, repair, merge, or deployment was performed or authorized by this review.


## 7. Follow-up addendum — Stage 2AZ.3.29H

Status: documentation synchronization verified; this addendum does not authorize implementation or production access.

The design specification now includes an explicit recovery-readiness preflight gate in section 4.1. Recent successful backup evidence, PITR coverage, retention/restore ownership, and restore-test evidence are mandatory by default. Any exception requires a separate written decision by both the accountable owner and DBA, recorded before connection or credential provisioning, with itemized scope, rationale, risk assessment, compensating safeguards, approvers, and validity window. The readiness checklist now states the same rule and prohibits treating silence or operator judgment as a waiver.

The readiness checklist also explicitly labels its five-state descriptions as a controlled operational copy subordinate to design section 8. If wording conflicts, design section 8 governs; coordinated updates are required whenever the normative contract changes.

Accordingly, acceptance-review items A-01 and A-02 are closed as documentation requirements for this planning baseline. A-03 remains open as a permanent authorization boundary: documentation acceptance is not implementation approval, DBA approval, production authorization, or evidence of production readiness.

No implementation, production connection, credential provisioning, database query, migration, repair, merge, or deployment was performed or authorized.
