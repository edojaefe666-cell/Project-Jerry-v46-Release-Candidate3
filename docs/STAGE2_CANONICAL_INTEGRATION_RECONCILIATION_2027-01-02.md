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


## Application-code ownership map (read-only source comparison)

Compared the #269 baseline, #259 source branch, and #256 source branch by exact file blob SHA and file length. Different SHAs establish that files differ; they do not establish which version is correct.

| File | #269 baseline | #259 source | #256 source | Integration treatment |
|---|---:|---:|---:|---|
| `server.ts` | 5,257 lines | 5,314 lines | 5,442 lines | Do not replace wholesale. Port the server-side artifact retrieval dependencies and routes into baseline composition, preserving baseline worker/brain-analysis wiring. |
| `src/db/gscCommerceOrderRepository.ts` | 431 lines | 678 lines | 774 lines | Baseline lacks the customer delivery repository surface. Port in small reviewed sections; inspect added acceptance/terms/follow-up methods and retain owner/customer scoping. |
| `src/routes/gscCustomerCommerceRoutes.ts` | absent | 215 lines | 302 lines | Route is absent from #269 baseline. Use #256's expanded route as the candidate superset only after checking each endpoint's auth, rate limits, owner/customer binding and dependency injection against the #259 verifier implementation. |
| `src/db/autonomousTaskWorkerStore.ts` | 711 lines | 595 lines | 788 lines | Keep #269's newer durable-worker + brain-analysis implementation as the base. Port only missing income-review / sales-follow-up task persistence after a function-by-function contract comparison. |
| `src/workers/taskExecutionWorker.ts` | 56 lines | 55 lines | 56 lines | Preserve #269's brain-analysis dispatch and add only the missing income-review / follow-up dispatch cases; do not transplant an older worker file. |
| `src/db/schema.ts` | 433 lines | 433 lines | 433 lines | Reconcile the small schema diffs explicitly; do not copy one branch's complete schema. |

### Specific ownership boundaries

- #269 owns the durable worker lifecycle and brain-analysis executor already present on the candidate baseline.
- #266–#268 own the reconciled income discovery and deterministic review adapter chain already included in the baseline history.
- #259 is the source for customer Firebase identity binding, immutable delivery artifact evidence, byte retrieval/verification and customer acceptance endpoints. Its provenance migration is already represented in baseline migration 0094 and must not be replayed.
- #256 is the source for persisted sales follow-up drafts and immutable offer-term/customer-acceptance flows, plus the broader combined worker/commerce route version. Its migration additions need the proposed 0099–0102 slots after the #259 additions.
- #255 remains a separate persisted income review adapter PR. Confirm whether its two-file change is already represented in the baseline through #267/#268 before deciding whether it has any unique code to port; do not assume the open/mergeable flag means it is required.

### Implementation order

1. Establish the exact common base and inspect each source patch against that base; avoid applying a whole branch or cherry-picking a divergent stack.
2. Bring customer identity and delivery persistence/routes from #259 into the baseline; keep storage retrieval server-side, verify bytes against immutable SHA-256 evidence, and do not expose public object URLs.
3. Add #256 offer terms and sales follow-up drafts, preserving owner approval and the explicit no-outbound-contact boundary.
4. Integrate only the missing worker task kinds into #269's current worker/store, with brain-analysis dispatch intact.
5. Rebuild the migration manifest and hashes after renumbering; run migration and full CI suites.
6. Recheck PR #270 workflow results. Its documentation-only CI is not evidence that the eventual application integration passes.



## Implementation progress — first customer-delivery slice

The following source files have now been ported from the reviewed #259/#256 source branches onto this candidate branch:

- Customer Firebase identity middleware and owner-scoped immutable identity-binding store.
- Stored delivery artifact verifier and private-storage retrieval helper.
- Customer commerce route module and its route-level tests (ported from the more complete #256 branch).
- Unit tests for identity binding, authentication, artifact byte verification and stored-artifact retrieval.

The three customer-delivery SQL migrations are now present as 0096–0098, with matching source SHA-256 values registered in the manifest. The manifest inventory test was updated to the candidate's 90 migration entries and new security tests were added to the package test script.

**Important limitation:** the route module is not yet registered in `server.ts`; the baseline commerce repository does not yet implement every method required by the route interface. This is an isolated integration slice, not a live customer feature. No route is exposed by the running server as a result of these commits.

### Verification state at this update

- PR #270 remains draft and unmerged.
- PostgreSQL 16/17 schema/migration verification is running for the candidate head.
- Jerry CI and Android Native Verification are pending for the latest candidate head.
- No check has been declared passed until GitHub reports a completed successful result.
- No production database migration, deployment, customer contact, payment/checkout, or APK installation has occurred.

### Remaining implementation

1. Add the repository operations and integration tests required by the route contract, while preserving #269's baseline commerce and worker behavior.
2. Wire the routes into `server.ts` with separate customer authentication, owner configuration, rate limiting, private storage retrieval and execution-control gates.
3. Integrate immutable offer terms and sales follow-up drafts as separate reviewed slices.
4. Complete migration and full test verification, then perform independent review before considering any merge.


## Repository and server integration progress — 2027-01-02

The next implementation slice is now present on this candidate branch:

- `src/db/gscCommerceOrderRepository.ts` now includes owner/customer-scoped order reads, immutable delivered-artifact persistence, customer terms acceptance and customer delivery acceptance. Its prior owner-side customer/order/payment lifecycle methods were retained from the reconciled source snapshot.
- The repository unit test file was advanced from 8 to 18 focused cases, covering immutable delivery metadata, invalid owner/digest/version rejection, customer isolation, and exact-terms acceptance behavior.
- The migration sequence now extends through 0102:
  - 0099 sales follow-up drafts
  - 0100 immutable offer terms
  - 0101 customer terms acceptance
  - 0102 sales follow-up draft execution kind
- The manifest contains 94 SQL migration entries and the manifest test now asserts the new inventory endpoint.
- `server.ts` now registers the customer identity/order routes with Firebase token verification, owner-scoped identity and order repositories, shared rate limiting, Emergency STOP/execution-control gating, and private Neon Storage retrieval with byte-size/content-type validation and SHA-256 comparison.

**Checkout remains deliberately disabled.** The server's checkout initializer fails closed until the separate payment/settlement path, exact terms binding, and owner approval requirements are independently verified. This route wiring does not initiate payment, contact customers, or move funds.

### Current verification

The latest candidate commit is `9bed0972b50e876bb0f8b72cba2d10495516414d`. Jerry CI and PostgreSQL migration verification were running when checked; Android Native Verification was queued/pending. These are not yet pass results. PR #270 remains draft and unmerged.

No production migration, deployment, customer communication, checkout, payment, or APK installation has been performed.


## Superseding verification update — 2027-01-02, candidate head 84ac1a2772766bb41f0e69aa454b49c4d5f55120

This section supersedes the earlier "first customer-delivery slice" and "verification state" snapshots above where they describe the then-current implementation or pending checks. Those earlier sections are retained as historical progress notes.

### Current implementation snapshot
- The current PR #270 head includes the customer identity middleware and owner-scoped identity-binding store, customer commerce routes and route tests, delivery-artifact verification/retrieval, customer-scoped order repository operations and tests, migrations 0096–0102, and server registration of the customer routes.
- The server registration uses Firebase token verification, owner-scoped identity/order repositories, shared rate limiting, execution-control/Emergency STOP gating, and private storage retrieval with byte-size/content-type validation and SHA-256 verification.
- Checkout remains fail-closed. No payment session, customer contact, money movement, production migration, deployment, or APK installation is authorized by this PR.
- The most recent code correction at this head fixes a test fixture for the missing-email authentication case; it does not weaken or change production authentication logic.

### Verification on candidate head 84ac1a2
- Jerry CI workflow run 53290718826: completed successfully, including verify and Windows/macOS cross-platform smoke jobs.
- PostgreSQL Schema and Migration Verification run 53290718798: completed successfully on PostgreSQL 16 and 17.
- Android Native Verification run 53290718775: Android API 29 job 165034376104 completed successfully, including debug APK build, unit tests, lint and emulator smoke test. Android API 35 job 165034375784 has completed its debug APK build, unit tests, lint and candidate/checksum publication, but its emulator smoke test was still running at the latest inspection.
- Android connected-release signing preparation was skipped. The published artifacts are debug build candidates, not verified production-signed release APKs.
- The API 35 run must reach a completed result before Android Native Verification can be considered complete.

### Review and release gates
- PR #270 remains open and draft. No merge has occurred.
- GitHub currently reports no submitted PR reviews and no inline review threads; independent review is still outstanding.
- Do not install the candidate over the existing phone app, clear app data, run production migrations, deploy, or enable paid services on the basis of these CI results.
- Source PRs remain open pending unique-change reconciliation and verification. PR #205 remains subject to its separate verification and independent-review gate.
