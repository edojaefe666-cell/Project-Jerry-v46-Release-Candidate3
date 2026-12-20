# Stage 2 workforce owner-identity adapter

## Status

Architecture decision for adapting the imported AI workforce persistence model to Stage 2. This document does not activate agents, authorize dispatch, or introduce a new identity provider.

## Canonical Stage 2 identity

The current Stage 2 database model uses:

- `users.id` as the internal owner key.
- `users.uid` as the unique Firebase owner UID used to authenticate API requests.
- `workspaces.user_id` as a unique, one-to-one owner workspace reference.

The workforce adapter must resolve the authenticated Firebase UID to exactly one existing `users.id` before any registry, verification, task, or audit operation. It must reject unknown identities and must never accept a client-supplied `user_id`, tenant ID, or owner UID as authority.

## Tenant-scope decision

Do not import the upstream `jerry_owner_tenants` foreign-key dependency as-is. The current Stage 2 owner model does not establish that table as canonical. Do not create synthetic tenant IDs or infer tenant membership from email, workspace JSON, or client state.

For Stage 2, use the existing internal `users.id` as the ownership boundary for newly adapted workforce records, with composite owner-scoped keys and foreign keys back to `users(id)`. If a later product requirement introduces multiple workspaces or delegated organizations per owner, design and migrate a first-class tenant model separately with explicit membership and authorization rules.

## Required persistence invariants

1. Every agent registration, capability verification, task, task dependency, execution attempt, and audit record is scoped to the resolved `users.id`.
2. Cross-owner reads, updates, dependency edges, and dispatch attempts fail closed.
3. Agent identifiers are unique within an owner, not globally trusted.
4. Capability evidence is bound to owner, agent, capability, verifier version, digest, issue time, expiry, and revocation state.
5. Registration and capability verification do not themselves make an agent dispatchable.
6. Brain planning may read only persisted, current, verified owner-scoped agent records. Until approval, emergency-stop, lease, budget, and provider-action gates are integrated and tested, dispatch remains denied.
7. Reuse the existing shared Jerry execution-control and emergency-stop mechanisms. Do not create a second stop switch or bypass the existing execution lease.
8. Do not copy upstream migrations with colliding numeric prefixes or assume their task-table lineage exists. Assign new migration IDs only after inspecting the current manifest and all dependencies.

## Safe implementation sequence

1. Add a small server-side identity resolver that maps the authenticated Firebase UID to `users.id`.
2. Test unknown-owner rejection, duplicate/ambiguous identity rejection, and cross-owner isolation.
3. Add owner-scoped agent and capability-verification tables using fresh migration IDs and composite foreign keys.
4. Adapt repository methods to require the resolved internal owner ID; never expose arbitrary owner selection to callers.
5. Connect Brain planning to read-only trusted repository queries. Keep `dispatchAllowed: false` until all execution controls are integrated.
6. Only then adapt durable task persistence and workers, proving owner isolation, approval enforcement, emergency-stop fencing, lease recovery, idempotency, and audit integrity.
7. Add Android workforce screens only after backend contracts and authorization tests are stable.

## Explicit non-goals

- No production agent activation or autonomous external actions.
- No client-controlled tenant or owner selection.
- No new payment, wallet, or financial ledger.
- No live payout, provider credential change, or production migration.
- No claim that the catalogue's planned capabilities are deployed agents.

## Verification required before dispatch

Dispatch remains disabled until tests prove that only an authenticated owner can access their own persisted agents; only current signed capability evidence can qualify; approvals are enforced for gated actions; the shared emergency stop blocks dispatch; stale execution epochs are fenced; provider operations are allow-listed, budgeted, and idempotent; and failures are recoverable without duplicate external actions.

## Implemented persistence foundation (Stage 2)

The owner resolver and first owner-scoped workforce persistence migration are now present in this branch:

- `src/db/ownerIdentity.ts` resolves only a verified server-side Firebase UID to exactly one `users.id`; missing, malformed, unknown, ambiguous, and invalid internal IDs fail closed.
- `drizzle/0059_stage2_owner_scoped_workforce_registry.sql` creates `jerry_agents` and `jerry_agent_capability_verifications`, both scoped to `users.id` with composite owner/agent foreign-key enforcement.
- New agents are persisted as `paused` and `advisory`; the schema rejects non-advisory execution mode.
- Capability verification rows bind owner, agent, capability, verifier version, evidence digest, outcome, issue time, expiry, revocation and an HMAC signature.
- `src/db/workforceRegistryStore.ts` exposes owner-resolved registration, trusted-server verification persistence, and read-only retrieval of unexpired, correctly signed evidence for available agents.
- Unit tests cover owner mapping, default-paused registration, HMAC evidence, invalid inputs and cross-owner signature rejection.

This is persistence groundwork only. There is no agent activation endpoint, no worker, no task dispatch, and no Android workforce control surface. The resolver/store functions are not yet wired into authenticated Brain routes. The migration is inventoried in the repository manifest; its database application is not asserted until the migration workflow verifies it.

## Brain read-only registry connection

Jerry Brain now performs an owner-scoped, read-only registry lookup on the authenticated `/api/jerry/chat` route:

- The owner key comes only from `req.user.uid`, populated by the existing `requireAuth` middleware.
- The repository resolves that UID to exactly one canonical `users.id`.
- Agent discovery selects only that owner's `available`, `advisory` records and is capped at 100 rows.
- Capability evidence is independently loaded for the same authenticated owner and accepted only when current, unexpired, unrevoked, passed, and HMAC-valid.
- If the verifier secret is absent/too short or any lookup fails, Brain receives an empty agent/evidence set. It does not fall back to client-supplied agents.
- The planner remains advisory and returns `dispatchAllowed: false`. This read path does not activate agents or create tasks.

The repository's owner-scoped lookup and failure-closed behavior have focused unit tests. Full CI and Android verification remain required before this integration is considered validated.
