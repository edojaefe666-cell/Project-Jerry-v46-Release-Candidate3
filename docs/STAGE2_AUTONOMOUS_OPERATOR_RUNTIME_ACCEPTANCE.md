# Stage 2 autonomous operator runtime — acceptance contract

**Status:** required Stage 2 engineering contract; not evidence that the runtime is implemented or enabled.

## Product requirement

Jerry must operate as an independent, continuously improving task operator within explicit owner-defined authority. It must not stop at recommendations, generated plans, queued tasks, or claimed execution. For every task it accepts, Jerry must discover, understand, plan, authorize, execute, monitor, recover, complete, and independently verify the outcome.

Autonomy means that Jerry can carry out permitted routine work without repeated owner supervision. It does not grant unrestricted authority. Spending, payments, withdrawals, external commitments, production changes, external submissions, and customer contact requiring approval remain gated by the existing owner authorization policy.

## Canonical operating loop

1. **Discover:** ingest tasks from owner goals, schedules, monitored opportunities, customer/order events, system health, and explicitly connected sources. Preserve source, timestamp, tenant/owner scope, confidence, and evidence.
2. **Triage:** deduplicate; classify task type and impact; score urgency, value, risk, deadline, dependencies, and resource requirements. Reject unsafe, unsupported, stale, or out-of-scope work.
3. **Understand:** retrieve only authorized context; identify unknowns; formulate a bounded objective and measurable acceptance criteria. Ask the owner only when a missing decision or authority is genuinely required.
4. **Plan:** create a dependency DAG with ordered steps, expected outputs, timeout, retry policy, resource limits, rollback/recovery strategy, and independent verification plan.
5. **Authorize:** evaluate the current owner policy, approval record, allowed scopes, spending ceiling, tenant identity, device/session trust, shared Emergency STOP state and execution epoch. Approval is action-specific, scoped, time-bound and revocable. No task may self-approve.
6. **Select executor:** select only a persisted, enabled agent/engine with a current, unrevoked, evidence-backed verification for every required capability. Enforce concurrency and least privilege. A catalogue entry or model name is not an executable agent.
7. **Dispatch:** atomically claim the task using a lease, compare-and-swap state transition, stable idempotency key and current STOP epoch. A worker must be safe against duplicate delivery and process restarts.
8. **Execute:** perform real work through typed, allowlisted tool adapters. Record inputs, outputs, external references, timestamps, actor, capability version, correlation ID and cost. Never fabricate tool results.
9. **Checkpoint and monitor:** persist progress before long-running or irreversible boundaries. Renew leases; detect timeouts, stalled workers, revoked permissions, changed STOP epoch and external state drift.
10. **Recover:** classify failures as retryable, permanent, approval-blocked or ambiguous. Retry only with bounded backoff and idempotent operations. Reconcile ambiguous external outcomes before retrying. Resume from the last verified checkpoint; never blindly repeat a payment, message, submission or deployment.
11. **Verify independently:** use a verifier distinct from the executor and its execution engine. Evaluate every required acceptance criterion against persisted evidence or an authoritative external read-back. Verification must be fail-closed when evidence is absent, stale, contradictory or unverifiable.
12. **Complete and learn:** only transition to completed after independent verification passes. Persist the outcome, evidence references, actual resource/cost use, failure/recovery history and lessons. Update the originating goal and discover the next useful task.

## Task state machine

Canonical lifecycle:

`discovered -> evaluated -> planned -> waiting_for_approval | authorized -> queued -> executing -> verifying -> verified -> completed`

Exceptional states: `blocked`, `failed`, `interrupted`, `recovery_required`, `cancelled`, `rejected`.

Rules:
- `completed` requires a matching independent `verified` result.
- A task with unresolved dependencies cannot enter `queued` or `executing`.
- A task with a stale/missing authorization, revoked capability verification, STOP engaged, changed STOP epoch, expired lease, or exceeded budget cannot dispatch.
- A failed task cannot silently become completed. A retry creates an auditable attempt and retains prior failure evidence.
- Optional owner-gated tasks do not block completion of the permitted goal work, but remain visible as awaiting approval.
- Every state transition is owner-scoped, versioned, idempotent where appropriate and append-only audited.

## Authority tiers

| Tier | Examples | Default authority |
|---|---|---|
| Read-only | Public research, internal status reads, analysis, monitoring | May run autonomously within source, privacy and provider limits |
| Reversible internal work | Drafts, local files, internal task updates, test execution | May run autonomously within approved workspace and resource limits |
| Prepared external action | Draft customer message, grant application, proposal, public content | May prepare; owner reviews before sending/submitting/publishing where policy requires |
| Consequential action | Contacting customers, purchases, paid APIs, contracts, production changes | Explicit, action-specific owner approval |
| Money movement | Charges, refunds, transfers, payouts and withdrawals | Explicit owner approval, trusted provider evidence and financial controls; owner authorizes every withdrawal |

An agent's execution mode never overrides the owner policy. Capability verification establishes technical ability, not permission.

## Required durable records

The runtime must extend existing canonical task, approval, execution-audit and owner-scoped agent/workforce records. It must not create a parallel goal system, CRM, financial ledger or payout rail.

Persist at minimum:
- task objective, source/evidence, owner/tenant, priority, acceptance criteria and dependencies;
- task plan/version, selected executor, required capability IDs and capability-verification IDs;
- scoped authorization/approval reference and policy decision;
- execution attempt, idempotency key, lease owner/expiry, STOP epoch, checkpoint and heartbeat;
- typed tool invocation and result references, external operation IDs, timestamps and cost;
- failure classification, retry schedule, recovery action and reconciliation result;
- independent verification identity, verifier version, criterion-by-criterion result and evidence digest;
- immutable transition/audit events and end-to-end correlation/causation IDs.

## Worker reliability and safety

- Use database-backed atomic claiming and expiring leases; never rely on an in-memory queue as the source of truth.
- Use transactional outbox/inbox or equivalent durable dispatch so task state and dispatch intent cannot diverge.
- Require idempotency keys for writes and provider operations; maintain deduplication records for external event IDs.
- Enforce bounded concurrency, timeouts, retry counts, exponential backoff with jitter, circuit breakers and dead-letter/escalation handling.
- Check STOP and authorization before dispatch and again before consequential action boundaries. A STOP epoch change fences stale workers; cancellation must be propagated where supported.
- Do not hold database row locks while waiting for model inference or external network calls.
- Treat ambiguous external outcomes as `reconciliation_required`, not automatic retry.
- Respect zero operating budget: free/local resources only unless the owner approves a specific spend. Provider/model calls must use the existing spend controls.
- Keep secrets out of task payloads, logs, client storage and model context. Apply least privilege and redact sensitive evidence.
- Keep all external actions disabled unless the corresponding adapter, policy, approval and audit path are implemented and tested.

## Independent success definition

A task is successful only when:
1. its stated outcome and required acceptance criteria were fixed before execution;
2. the authorized executor performed the work and persisted attributable evidence;
3. an independent verifier checked the actual result, not merely the executor's summary;
4. every required criterion passed;
5. no unresolved failure, contradiction, permission violation, STOP-epoch mismatch or external reconciliation issue remains;
6. the final state and evidence are durably persisted.

If verification cannot be performed, report `verification_pending` or `blocked`; never report success.

## Stage 2 implementation sequence

1. Reconcile the existing task execution tables, approval audit, shared execution lease/STOP controls, orchestration state machine and owner-scoped workforce registry. Preserve migration history; add only collision-free migrations.
2. Implement persisted agent/capability verification repositories and owner review/enable/disable lifecycle. Keep all agents paused until verified.
3. Implement atomic task claim, durable queue/outbox, leases, heartbeats and append-only attempt events.
4. Implement a bounded worker that can execute one low-risk, reversible internal task type end-to-end, with checkpoint, timeout, retry and independent verification.
5. Add recovery/reconciliation and STOP-epoch fencing tests, including process restart and duplicate dispatch.
6. Add narrowly scoped read-only connected-source adapters, then reversible internal-write adapters.
7. Add owner-gated external-action adapters only after exact approval binding, consent, rate limits, idempotency and audit tests pass.
8. Connect discovery sources (goals, scheduled monitors, commerce events and health events) to the same canonical queue with deduplication and provenance.
9. Demonstrate end-to-end workflows across Android 15, iOS, Windows and macOS clients against the same backend identity, task records and controls.

## Mandatory test matrix

- Discovery provenance, stale evidence, deduplication and priority ordering.
- Dependency DAG cycles, missing prerequisites and concurrent goal updates.
- Missing, expired, wrong-scope, revoked and replayed approvals.
- Owner/tenant isolation for every task, agent, execution and evidence query.
- Missing, expired, revoked, mismatched and forged capability verification.
- Atomic claim races, duplicate queue deliveries, idempotent retries and lease expiry.
- Worker crash/restart, checkpoint resume, retry cap, backoff and dead-letter escalation.
- STOP before dispatch, STOP during execution, STOP epoch change and stale worker fencing.
- Independent verifier identity, missing evidence, contradictory evidence and failed criteria.
- Budget exhaustion, provider outage, timeout, circuit breaker and zero-spend enforcement.
- Ambiguous external operation reconciliation before retry.
- End-to-end discovery -> plan -> authorization -> execution -> recovery -> verification -> completion.
- Audit completeness, secret redaction, observability, backup/restore and disaster recovery.
- Same task outcome and authorization semantics across all four supported clients.

## Current repository truth at the time this contract was added

- The orchestration model already defines a detailed task lifecycle and independent-verifier guards.
- Shared execution STOP/lease controls and durable task execution/approval audit migrations exist.
- The Stage 2 workforce registry currently describes 190 capability entries but does not contain persisted verified agent records or a durable worker; the workforce integration documentation explicitly states `dispatchAllowed: false`.
- The Stage 2 agent registry migration provisions agents paused/advisory only.
- Therefore the autonomous operator runtime is **NOT IMPLEMENTED / NOT DISPATCH-VERIFIED**. This document defines the required acceptance contract; it does not enable dispatch or claim autonomous task completion.

## Follow-up repository correction

The initial dispatch-admission implementation had a mode contradiction: preparation accepted only `advisory` agents, while the later dispatch transition required `execution` agents; the original registry migration also constrained every record to `advisory`. That made the prepared-to-dispatched path impossible.

The follow-up migration `0082_stage2_explicit_agent_execution_mode.sql` now permits the explicit `execution` enum while preserving `advisory` as the database default and leaving all existing records unchanged. Dispatch preparation now requires an available `execution`-mode agent, consistent with the dispatch transition and pure admission policy. This is a consistency fix only: it does not activate an agent, create an owner-approval activation flow, register an adapter, or invoke a worker. Until those controls exist and are verified, the runtime remains **NOT DISPATCH-ENABLED**.

## Agent activation/revocation security gate (repository audit)

A follow-up review of `src/db/workforceRegistryStore.ts` and `src/db/approvalStore.ts` confirms that the current code can register paused/advisory agents, record and verify signed capability evidence, and create/decide/reserve/consume generic owner approvals. It does **not** yet provide an agent-specific activation or revocation operation. A generic `high_impact_change` approval must not be treated as sufficient merely because it is approved or consumed.

Before any agent can enter `available` + `execution` mode, the implementation must enforce all of the following as one atomic, owner-scoped database operation:

- Require a verified authenticated owner identity from the server session; never accept owner UID, approval actor or verifier secret from request payload.
- Bind the one-time `high_impact_change` approval to an exact canonical scope containing the operation (`agent_activation`), agent ID, exact capability-verification IDs, and the current STOP epoch. Reject generic, missing, stale, expired, mismatched, rejected, already-consumed or replayed approvals.
- Lock and verify the shared STOP control in the same transaction; reject activation when STOP is active and persist the admitted epoch.
- Re-check every selected capability record for the same owner and agent, passed outcome, current/non-revoked status, validity interval and trusted server-side HMAC. A client-supplied capability list or signature is not evidence.
- Consume the exact approval and persist the activation record, agent mode/status transition and append-only audit event in the same transaction. A crash must roll all of these changes back together.
- Require a distinct, owner-authenticated revocation operation that immediately prevents new dispatch, advances/fences the relevant execution epoch, and records who revoked what and why. Revocation must not depend on an agent voluntarily stopping.
- Make dispatch admission re-check the active authorization and its capability evidence at the point of use. A stale activation record, revoked authorization, changed STOP epoch or missing audit evidence must fail closed.

No agent activation is authorized by this repository audit. All existing agents must remain paused/advisory until this gate is implemented, tested and separately approved by the owner. The current runtime remains **NOT DISPATCH-ENABLED**.

### Authentication boundary clarification

The current generic approval repository accepts `ownerUid` / `actorUid` as function arguments and enforces equality and owner scoping in its SQL, but the repository function itself does not establish that those strings came from a verified owner session. Therefore, the agent activation implementation must be called only from a server-side boundary that derives the owner identity from verified authentication; it must not pass through client-supplied identity fields. The activation transaction must independently resolve that authenticated UID to the canonical owner row and compare the approval actor/owner against it. Existing generic approval APIs are not, by themselves, proof of authenticated owner consent for agent activation.

### Approval-consumption and dispatch-fencing implementation detail

A focused inspection of the current approval and dispatch transactions identified two additional constraints that must be addressed by the eventual activation/revocation implementation:

- `reserveSharedApproval` checks the shared STOP row, but the generic `consumeSharedApproval` function does not check or lock STOP state. Agent activation must therefore not call the generic consume helper as a separate preliminary step. It must perform the exact approval validation/consumption, STOP-row lock and agent state transition inside one transaction, using the same canonical approval scope and STOP epoch.
- Dispatch preparation currently locks the agent row for share and records the STOP epoch in its prepared attempt. Revocation must serialize against this admission lock, make the agent unavailable for execution, and ensure every later transition/adapter admission rejects a prepared attempt whose authorization or epoch is no longer current. A prepared attempt is not permission to execute later.

These are repository-derived implementation constraints, not claims that the lifecycle has been implemented. No code path currently consumes an activation approval and activates an agent atomically; no revocation path currently invalidates prepared dispatches. The runtime remains **NOT DISPATCH-ENABLED**.
