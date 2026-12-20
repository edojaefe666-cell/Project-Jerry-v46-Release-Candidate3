# Stage 2 AI workforce integration

## Source reconciliation

- Reused the existing capability catalogue and machine-readable registry from draft PR #62 (Capabilities PR).
- PR #45 remains the original Global Sales Command source; its GSC domain modules are already selectively carried into Stage 2 PR #228.
- The Stage 2 branch already contains the canonical orchestration model and task dependency policy, but it does not yet contain PR #62's persisted agent registry, capability-verification repository, or durable task-execution worker.

## Integrated in this Stage 2 slice

- `src/lib/agentWorkforceRegistry.ts`: 190 capability entries across 15 domains, stable capability IDs, discovery/search, capability status, and verified-agent eligibility filtering.
- `src/lib/agentWorkforceRegistry.test.ts`: registry cardinality, domain mapping, status honesty, search, unknown capability, and exact agent-capability verification tests.
- `docs/AI_AGENT_WORKFORCE_CATALOGUE.md`: source capability catalogue and operating boundaries.

This is a **capability discovery layer**, not a claim that 190 autonomous agents are deployed. The registry does not dispatch tasks. A capability must have an implementation status and a matching current verification record before an agent can be considered eligible. The current Stage 2 integration supplies no persisted agent records, so it must not claim that agents are assigned or running.

## Deliberately not transplanted yet

PR #62 is a large draft aggregate with its own task persistence, agent persistence, capability-verification stores, worker lifecycle, audit events, and migration chain. Its migration prefixes collide with Stage 2: for example, PR #62's `0050_tenant_agent_registry.sql` conflicts with Stage 2's `0050_gsc_competitor_observations.sql`. Its `0033`–`0040` task/owner/integration migrations also need exact schema-lineage reconciliation before any reuse.

Do not copy PR #62 wholesale or renumber migrations already applied in any environment. The next integration slice must map the existing Stage 2 schema, migrate only the missing agent/capability records with new collision-free migration IDs, then connect agent selection to the existing owner-approval, execution-control, task lifecycle, evidence, provider-spend, and emergency-stop gates.

## Execution boundaries

- Discovery and planning are read-only.
- No agent may dispatch external work from registry membership alone.
- Owner approval remains required for spending, payments, publishing, customer contact, production changes, and other consequential external actions.
- The shared emergency stop and authorization checks remain authoritative.
- Provider/model use must respect configured budgets and provider-spend controls.
- Financial tasks must use the canonical Stage 2 payment, settlement, payout, and ledger records; the workforce must not create a parallel wallet or payment path.
- Revenue projections and agent-generated claims are not realized revenue.

## Jerry Brain planning connection

Stage 2 also wires the capability registry into the existing `POST /api/jerry/chat` request path through deterministic intent classification and specialist selection. The response includes a workforce planning summary. Because the Stage 2 branch does not yet contain the tenant-scoped persisted agent repository, the planner intentionally receives no trusted agent records: it reports `no_verified_agent`, returns `dispatchAllowed: false`, and never claims an agent was assigned. This is planning metadata only; durable task creation and execution remain a separate future integration.
