# Stage 2 durable worker: multi-kind execution design

## Status

Design checkpoint plus isolated adapter prototype. A pure `gsc_pipeline_audit` executor/verifier now exists with unit tests, but it is not registered, admitted, claimable, or dispatchable. No database constraint has changed; the only enabled kind remains `workspace_audit`. This code does not authorize external actions.

## Current constraints confirmed on `stage2/commercial-evidence-engine`

The first worker is intentionally specialized at multiple boundaries:

- `AutonomousTask.executionKind` and `CreateTaskInput.executionKind` admit only `workspace_audit`.
- `parseCreateTaskInput` and `buildQueuedTask` enforce read-only operations, zero financial impact, zero expected revenue, and background eligibility.
- `startTaskExecution` repeats the admission checks inside the owner-scoped transaction and enqueues atomically with execution state.
- Migration `0085_stage2_durable_task_worker_queue.sql` and the Drizzle schema constrain the queue kind to `workspace_audit`.
- Claim SQL filters on `workspace_audit`; claim, heartbeat, workspace read, completion, failure, and run-next APIs use workspace-audit-specific types.
- Completion locks the queue lease, canonical execution, and workspace; it recomputes the audit from locked state and independently checks the owner-scoped GSC snapshot before committing.
- STOP-epoch fencing, lease expiry, bounded retry, append-only events, and owner binding are shared safety invariants and must not be weakened.

## Target architecture

Keep the durable queue lifecycle generic and make only the evidence work task-specific.

1. Define a closed built-in execution-kind union and a registry of server-owned task adapters. Never dispatch an arbitrary client-supplied string.
2. Keep admission policy per kind. Each adapter declares its permitted category, background eligibility, approval requirement, spend/revenue bounds, and immutable command fields. Admission must still run inside the same owner-scoped transaction that consumes approvals and enqueues the execution.
3. Generalize the claimed queue item to carry the persisted execution kind. Claiming may select any explicitly registered kind, but must retain STOP-epoch equality, `FOR UPDATE SKIP LOCKED`, lease reclamation, retry limits, and atomic event writes.
4. Keep heartbeat, lease ownership, STOP fencing, retry scheduling, failure/interruption transitions, and append-only queue events in the shared lifecycle.
5. Each adapter owns a pure executor and independent verifier. The verifier must not trust a worker-supplied success flag or client evidence.
6. At completion, lock the queue row, canonical execution, and canonical owner data. Dispatch verification by the persisted queue kind, recompute evidence from the locked canonical data, compare evidence digests, then atomically persist task, execution, queue, and event completion.
7. Unknown, missing, or mismatched kinds fail closed and cannot be marked complete.

## Isolated adapter prototype

The pure module `src/lib/gscPipelineAuditAdapter.ts` validates bounded aggregate counts, binds evidence to the exact running task and workspace digest, and verifies against a freshly supplied canonical owner-scoped pipeline snapshot. It reads no database itself and performs no external actions. It is deliberately not wired into task parsing, admission, queue claiming, or completion; those shared lifecycle changes remain required before it can run.

## First proposed second kind

Use `gsc_pipeline_audit` as a read-only proof-of-concept only after the generic lifecycle exists. It may read aggregate, owner-scoped prospect/customer/order counts; it must not read contact details, send messages, initiate checkout, alter pipeline records, or claim revenue. Its verifier must recompute the aggregate snapshot within the finalization transaction and reject stale or mismatched evidence.

This is intentionally narrower than a commercial task executor. It proves multi-kind dispatch and verification without introducing financial or external side effects.

## Required tests before enabling the second kind

- Parser rejects unknown kinds and rejects any attempt to give the read-only adapter spend, revenue, or approval authority.
- Existing workspace-audit admission, idempotency replay, request-hash conflict, and approval-consumption tests remain unchanged and pass.
- Two kinds can be enqueued and claimed without one adapter executing the other's work.
- Concurrent workers produce exactly one claim; expired leases can be reclaimed only within retry limits.
- STOP epoch changes block queued/retry/claimed work and prevent stale workers from completing or mutating canonical task state.
- A worker cannot complete another owner's execution or use another owner's evidence.
- Missing, forged, mismatched-kind, and stale evidence is rejected at the locked completion boundary.
- Failure and retry transitions preserve canonical task/execution consistency and append-only event history.
- Database migration tests prove existing `workspace_audit` rows remain valid and only the explicitly enumerated built-in kinds are admitted.
- Integration tests use disposable PostgreSQL fixtures and make no live provider calls.

## Rollout boundary

Do not enable the new kind until type checks, unit tests, PostgreSQL migration tests, and worker integration tests pass on the exact PR head. Keep PR #240 draft and unmerged. Do not deploy, initiate payments, contact prospects, or claim customer revenue as part of this engineering change.
