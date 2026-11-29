# Jerry Phase 4 → Phase 5 delivery contract

Status: engineering plan; not a claim of implementation or release completion.

## Phase 4 — Approved Autonomous Operations

Phase 4 converts a validated eight-level goal plan into a durable, owner-visible execution draft. Its acceptance contract is:

1. Preserve every action's instruction, tool/resource references, deadline, dependency and measurable completion check.
2. Reject ambiguous, missing, duplicate, cyclic or cross-plan dependencies and identifier collisions.
3. Persist drafts in the authenticated owner's workspace and make them visible in the Android Goals & Plans workflow.
4. Keep generated work proposed. Goal approval is not task approval.
5. Require exact, scoped, expiring owner approval for financial commitments, external actions and deployments. Bind approvals to the complete immutable action payload.
6. Ensure the emergency stop blocks dispatch and execution, cancels queued/in-flight work where possible, and never destroys memory or audit evidence.
7. Verify owner isolation, idempotency, restart persistence, cancellation races, stale approvals, retries and audit history.
8. Pass backend release verification and Android build/unit/lint plus Android 10 emulator acceptance before declaring Phase 4 complete.

Phase 4 is not complete while the PR is conflicted, required CI is failing/cancelled, or Android 10 acceptance is unverified.

## Phase 5 — Evidence-Gated Task Execution and Monitoring

Proposed next phase, dependent on Phase 4 acceptance. It closes the gap between a proposed task and a verified task outcome.

1. Materialize approved Phase 4 action drafts into canonical, owner-scoped Task Engine records with stable IDs and dependency edges.
2. Implement a deterministic dispatcher that selects only ready tasks whose dependencies are verified complete.
3. Require a task-specific, authenticated, unexpired approval for every high-impact action. Never infer approval from a goal decision, a broad standing permission, or an AI response.
4. Bind execution authorization to owner, task ID, action type, exact payload hash, destination, limits, expiry and idempotency key.
5. Use isolated, capability-limited adapters. If no suitable adapter exists, leave the task blocked; never simulate success.
6. Persist append-only execution attempts, adapter evidence, timestamps, status transitions and failure reasons. Treat timeouts and uncertain external outcomes as uncertain, not successful.
7. Reconcile interrupted work after restart without duplicating external side effects. Use leases, idempotency and explicit uncertain-outcome handling.
8. Enforce the owner emergency stop at admission, immediately before dispatch, during execution cancellation and before accepting results. Fail closed if the control plane is unavailable.
9. Keep money movement, trading, purchases, subscriptions, publishing, messaging and deployment disabled unless separately approved with exact scope and risk limits.
10. Provide owner-facing Android controls for review, approve/reject, pause, cancel, retry where safe, inspect evidence and view audit history.
11. Add tests for tenant isolation, replay, duplicate dispatch, stale approval, altered payload, dependency cycles, stop/resume epoch changes, worker crashes, partial completion and uncertain outcomes.
12. Verify backend release suite, Android build/unit tests/lint, Android 10 emulator acceptance, and a physical-device smoke test before release.

## Release gates

- Phase 4 must pass before Phase 5 dispatch is enabled.
- Phase 5 must first ship in dry-run mode; dry-run records plans and simulated adapter decisions but never claims external execution.
- Enable each real adapter separately, only after its threat model, permissions, rollback, audit evidence and owner approval contract pass review.
- No production migration, paid service, spending, deployment or live external action is authorized by this plan.
