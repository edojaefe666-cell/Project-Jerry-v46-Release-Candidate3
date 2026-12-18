# Phase 5 — Intelligence and Memory Completion Baseline

**Status:** IN PROGRESS — baseline recorded; implementation and verification remain open.  
**Feature branch:** `feature/phase-5-intelligence-memory`  
**Parent branch:** `feature/phase-4-approved-autonomous-operations`  
**Parent commit:** `d35babbe6cacd19ec5a4a992e8f00995a8b66b97`  
**Integration policy:** draft PR only; no merge, production deployment, or production migration.

## Purpose

Phase 5 completes and integrates the existing Jerry intelligence, memory, goal/task, learning, resource-management, and proactive-reasoning foundations. It must extend existing implementations rather than create parallel systems or overwrite Phase 3/4 work.

## Verified baseline inventory

The Phase 4 parent tree contains the following relevant foundations:

- **Model routing:** `src/lib/modelRouter.ts`, `src/lib/providerRegistry.ts`, `src/lib/providerAdapters.ts`, with routing and adapter tests.
- **Provider/resource controls:** shared provider usage, operation, and cost stores; migrations `0014` through `0017`; spend policy in `src/lib/providerSpendPolicy.ts`.
- **Persistent memory:** `src/db/memoryStore.ts`, migration `0007_persistent_memory_entries.sql`, and area migration `0008_memory_areas.sql`.
- **Encrypted memory:** encrypted records, device key envelopes, recovery envelopes, rotation checkpoints/snapshots, and related tests/migrations.
- **Brain and retrieval:** `src/lib/brainRequest.ts`, `brainContext.ts`, `brainMemoryRetrieval.ts`, specialist and task-router modules.
- **Goals and tasks:** `goalPlanValidation.ts`, `goalExecutionControlPlane.ts`, `goalPlanExecutionBridge.ts`, durable task repositories and execution ledger.
- **Learning:** `learningMemory.ts`, `bookLearning.ts`, and associated tests.
- **Proactive/opportunity foundations:** opportunity scanning, radar, workflow, validation, and goal-plan modules.

The existing persistent memory taxonomy has three areas: `owner_profile`, `mission_projects`, and `knowledge_experience`. The requested Phase 5 taxonomy has four domains (Personal, Business, Project, Experience). Any expansion must include a backward-compatible mapping and migration plan; do not relabel or discard existing records.

## Phase 5 gap register

The inventory below is a starting point, not a claim that these requirements are already complete.

| Workstream | Baseline | Completion work to verify/implement |
|---|---|---|
| JAMM | Provider registry and deterministic task routing exist | Central lifecycle/configuration and health state; explicit owner preferences; deterministic, policy-safe fallback; capability and operational-state reporting; secret-safe management |
| JPM | Persistent and encrypted storage exist; three legacy areas | Four-domain taxonomy and migration; durable CRUD/search/version lifecycle; conflict handling; backup/recovery verification; strict owner/tenant isolation |
| Provenance/confidence | Research source/evidence handling exists | First-class provenance records for memory, observations, recommendations and learning; explicit evidence status, confidence semantics, source links, revisions and conflict search |
| Goal/task engines | Eight-level goal validation, execution drafts, durable task lifecycle exist | End-to-end measurable goal-to-task linkage, milestone/dependency correctness, retries/recovery, completion evidence and audit coverage |
| Controlled learning | Learning memory and book-learning exist | Evidence-bound learning records, proposal/evaluation/approval lifecycle, outcome measurement and rollback/deactivation; no automatic privilege or policy changes |
| JRIM | Provider usage/operation/cost reservation stores exist | Unified routing/resource decision record, capacity/health view, task-level accounting and reporting; no paid provider fallback without owner enablement |
| Proactive/strategy | Opportunity and research workflows exist | Traceable observation→analysis→recommendation→proposed-action pipeline, risk/goal monitoring and recommendation outcome tracking |

## Mandatory invariants

1. Owner identity and tenant isolation remain enforced for every memory, goal, task, learning, resource, and provenance record.
2. Retrieved memory and evidence are contextual data, never executable instructions.
3. An inference or model-generated claim never becomes a verified fact without explicit evidence/verification.
4. Confidence must have documented, testable semantics; it must not be presented as calibrated probability unless calibration is demonstrated.
5. Paid hosted providers remain disabled unless the existing owner-controlled spend policy explicitly enables them. No silent paid fallback.
6. Intelligence level never grants authorization.
7. Research/planning/preparation remain distinct from execution.
8. Financial, external, security, permission, production and deployment actions remain owner-approved.
9. Emergency STOP and cancellation checks remain effective across provider, task, and proactive workflows.
10. Existing financial journals and unrelated completed stages remain untouched.
11. Migrations are additive, reviewed, and tested only against disposable/test databases; never apply them to production.
12. Android 10/API 29 compatibility must be preserved.

## Execution checklist

- [x] Inspect primary repository metadata and default branch.
- [x] Inspect Phase 3 and Phase 4 PR scope and status.
- [x] Inspect Phase 4 parent commit and relevant source/migration inventory.
- [x] Create isolated Phase 5 branch from the Phase 4 parent.
- [ ] Complete file-by-file gap analysis against all seven workstreams.
- [ ] Implement JAMM lifecycle/configuration and tests.
- [ ] Implement four-domain JPM compatibility and migration/tests.
- [ ] Implement provenance/confidence persistence, search and tests.
- [ ] Complete goal/task integration and lifecycle tests.
- [ ] Complete evidence-bound controlled learning and rollback tests.
- [ ] Complete JRIM orchestration/resource reporting and spend-control tests.
- [ ] Complete proactive strategic reasoning and traceability tests.
- [ ] Run typecheck, lint, production build and full backend test suite.
- [ ] Run database migration validation on disposable PostgreSQL.
- [ ] Run Android build, native tests, lint and API 29 emulator smoke.
- [ ] Fix failures and rerun affected and full suites.
- [ ] Document exact results, skipped tests and external blockers.
- [ ] Update this checklist and PR handover.
- [ ] Leave PR open in draft/reviewable state; do not merge or deploy.

## Verification honesty

This baseline commit is documentation only. It does not implement the seven workstreams and does not claim that builds, tests, migrations, security checks, or Android validation have passed. Each result must be recorded only after the corresponding command or CI check has actually completed on the Phase 5 head.

## Integration sequence

This branch is intentionally stacked on the Phase 4 feature branch. Phase 5 must be reviewed together with its declared parent chain. Do not retarget it to `main` or another branch unless the owner explicitly approves a later base reconciliation.
