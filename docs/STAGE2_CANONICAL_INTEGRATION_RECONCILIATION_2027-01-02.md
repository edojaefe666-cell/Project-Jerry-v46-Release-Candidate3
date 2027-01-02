# Stage 2 canonical integration reconciliation — 2027-01-02

## Purpose and safety boundary

This is a source-control and migration reconciliation record only. It does not merge source PRs, alter production databases, deploy services, contact customers, authorize financial actions, or change APK installation state.

Canonical integration baseline inspected: `stage2/brain-analysis-adapter-reconciled` at `b8a0778e441c03c6f7e7813d06f69ab1cbd17eb9` (the head of PR #269's reconciled branch).

## Live PR snapshot

- #255 — open, mergeable; persisted income review adapter.
- #256 — open, not mergeable; income review worker integration.
- #257 — open, not mergeable; brain-analysis shared-worker integration.
- #259 — open, not mergeable; customer-commerce integration.
- #266–#269 — closed as merged into their own reconciled branch chain. #269's head is the canonical baseline above; this does not mean #259's customer-commerce code is present in that branch.

## Compare-based findings

1. `stage2/brain-analysis-adapter-reconciled` contains the reconciled durable-worker/income chain from #266–#268 plus #269's brain-analysis adapter.
2. #269's baseline migration manifest has:
   - 0088 `gsc_customer_delivery_acceptance_tokens`
   - 0089 `gsc_public_buyer_checkout_tokens`
   - 0090 `gsc_offer_terms_text`
   - 0091 `income_opportunity_evidence_store`
   - 0092 `income_opportunity_qualification_candidates`
   - 0093 `income_opportunity_review_execution_kind`
   - 0094 `income_commerce_offer_provenance`
   - 0095 `brain_analysis_execution_kind`
3. PR #259's migration `0091_income_commerce_offer_provenance.sql` has the same Git blob SHA as baseline `0094_income_commerce_offer_provenance.sql` (`c54762ffbbd1459fcb91fc2710600ff7759b0e8f`). It is the same migration content under a different sequence number; do not apply it twice.
4. PR #259 adds three unique customer-commerce migrations: identity bindings, order delivery artifacts, and customer delivery acceptances. Its source numbers 0092–0094 collide with already-used baseline numbers, so they must be assigned new unused sequence numbers if brought into this baseline.
5. The #256 income-review-worker branch additionally carries four unique GSC sales/terms migrations numbered 0095–0098. Its source 0095 conflicts with #269's brain-analysis migration 0095. These must also be renumbered if retained.
6. The source branches are genuinely divergent, not simple fast-forwards. GitHub compare reports:
   - shared durable-worker branch vs #256 head: diverged (31 ahead / 6 behind);
   - #256 base vs #257 head: diverged (20 ahead / 3 behind);
   - #256 base vs #259 head: diverged (112 ahead / 1 behind).
   Therefore, do not merge these PRs directly or treat GitHub's mergeability flag as a substitute for content reconciliation.

## Proposed canonical migration order

Keep the existing #269 baseline unchanged through 0095. If dependency and SQL review confirms the source migrations are compatible, add the unique migrations in this order:

| Proposed sequence | Source migration | Action |
|---|---|---|
| 0096 | #259 `0092_gsc_customer_identity_bindings.sql` | Retain, renumber |
| 0097 | #259 `0093_gsc_order_delivery_artifacts.sql` | Retain, renumber |
| 0098 | #259 `0094_gsc_customer_delivery_acceptances.sql` | Retain, renumber |
| 0099 | #256 `0095_gsc_sales_follow_up_drafts.sql` | Retain, renumber |
| 0100 | #256 `0096_gsc_immutable_offer_terms.sql` | Retain, renumber |
| 0101 | #256 `0097_gsc_customer_terms_acceptances.sql` | Retain, renumber |
| 0102 | #256 `0098_sales_follow_up_draft_execution_kind.sql` | Retain, renumber |

Omit #259's duplicate income-commerce provenance migration from this sequence because the exact same SQL blob is already applied in the baseline manifest as 0094. Update every manifest checksum from the final file bytes; do not copy stale checksums.

## Required implementation and verification gates

- Reconcile the #259 customer identity, delivery-artifact and acceptance code onto the #269 baseline without overwriting the newer durable-worker, income-discovery, or brain-analysis implementations.
- Reconcile #256's sales follow-up drafts and immutable offer-terms capabilities only after confirming their dependencies and owner-approval boundaries.
- Review all overlapping files, especially `server.ts`, `src/db/autonomousTaskWorkerStore.ts`, `src/db/gscCommerceOrderRepository.ts`, `src/db/schema.ts`, `src/lib/taskCommandPolicy.ts`, `src/lib/types.ts`, `src/workers/taskExecutionWorker.ts`, and Android smoke tests.
- Preserve the invariant that follow-up drafts are drafts only; no outbound messages are sent. Customer acceptance records do not capture or move funds.
- Run migration-manifest/hash tests, unit tests, PostgreSQL 16 and 17 migration/integration tests, worker lifecycle tests, and Android API 29/API 35 checks on the resulting candidate.
- Inspect migration runner history and checksum semantics before any production migration. This document is not approval to run migrations.
- Keep source PRs open until their unique changes are present and verified on the canonical candidate. Do not merge #205 or any unrelated PR under this workstream.

## Current conclusion

The safest integration target is the #269 reconciled branch, not the older #256/#259 branch stack. The duplicate provenance migration is identified exactly; seven additional migrations have a proposed collision-free order. This is a proposed integration plan, not a completed code integration or Stage 2 acceptance.
