# Jerry Legacy-to-Live Capability Registry

**Status:** Registry framework created; source inventory not yet verified.  
**Purpose:** Preserve the original Jerry demo's capabilities while reconciling them with the live Jerry implementation.  
**Reference demo:** `automated-form-f7cvm` (source and deployed screens still require direct inspection).  
**Live target:** Project Jerry v46 repository and its connected Android/backend surfaces.  
**Roadmap:** The eight-stage roadmap remains authoritative. This registry is a parallel reconciliation workstream and must not delay security gates.

## Operating rules

1. Treat the original demo as the reference for what Jerry was designed to do; treat live Jerry as the target for secure, production-ready implementation.
2. Do not infer a feature from a name, screenshot, summary, or remembered description. Record source evidence and its location.
3. Preserve original workflows and useful application structure unless an explicit owner decision changes them. Improvements must retain the underlying user outcome.
4. Never copy demo credentials, user data, insecure authorization patterns, or demo-only assumptions into the live system.
5. Do not create a duplicate autonomous/self-upgrade engine. Reconcile against the existing engine and add approval controls where required.
6. Every capability must have a disposition, stage, dependencies, acceptance criteria, and verification evidence before it can be called reconciled.
7. Distinguish implemented, tested, independently reviewed, owner-approved, merged, and released. These are separate states.
8. A registry entry is not permission to perform production migrations, deploy, spend money, change credentials, or modify phone data.
9. Keep source PRs and historical lineage intact until each unique capability/change has an evidence-backed disposition.
10. Record unknowns as unknown; never fabricate source locations, implementation status, tests, reviews, approvals, or completion.

## Capability lifecycle

Use one primary reconciliation disposition:

- **PRESERVED** — the same user outcome and workflow exist in live Jerry, with evidence.
- **IMPROVED** — the capability exists in live Jerry with a documented improvement and no loss of the original user outcome.
- **MISSING** — the original capability is confirmed, but no live equivalent is found.
- **PARTIAL** — some, but not all, of the original workflow or outcome exists.
- **DUPLICATED** — multiple live implementations appear to serve the same capability; reconcile without removing behavior prematurely.
- **DEMO_ONLY** — intentionally limited to demo/test context, with the reason recorded.
- **REPLACED** — replaced by a different implementation that demonstrably preserves the required user outcome; record owner decision and migration path.
- **UNVERIFIED** — source or live evidence is insufficient. This is the initial state for undiscovered capabilities.

Track implementation state separately: **not started / in progress / implemented / tested / independently reviewed / owner-approved / merged / released**. Do not collapse these states into a single green check.

## Required registry fields

| Field | Required content |
|---|---|
| Capability ID | Stable ID, e.g. `JLL-0001` |
| Capability / user outcome | Plain-language description of what the user can accomplish |
| Demo evidence | Exact screen, route, component, workflow, API, integration, or source file; include commit/version where available |
| Demo behavior | Trigger, steps, inputs, outputs, and relevant edge cases |
| Live counterpart | Exact live screen, route, component, service, API, job, or explicit “not found” |
| Disposition | One lifecycle disposition above, with rationale |
| Roadmap stage | One or more of the eight stages; identify the primary stage |
| Dependencies | Existing services, data models, permissions, integrations, migrations, and upstream capabilities |
| Security / privacy requirements | Identity/owner scope, authorization, data sensitivity, secrets, audit, approvals, and failure behavior |
| Acceptance criteria | Observable conditions that prove the same user outcome is available safely |
| Verification evidence | Test names/results, CI run IDs, manual test evidence, exact commit SHA, and date |
| Source lineage | Related source PRs, commits, migrations, and preservation/port decision |
| Decision record | Owner decision and date when a non-obvious replacement, exclusion, or behavior change is needed |
| Implementation state | Separate state from disposition; see lifecycle above |
| Open risks / blockers | Unknowns, gaps, failure modes, and responsible next action |

## Eight-stage mapping

| Stage | Registry capability areas |
|---|---|
| 1. Foundation & Private Storage | Private data foundations, storage boundaries, persistence and deletion controls |
| 2. Security & Android Verification | Owner isolation, device trust, recovery, signed requests, Android security and migration integrity |
| 3. Emergency STOP & Autonomous Execution Safety | Execution controls, independent STOP, retry/fail-closed behavior, process-death recovery and safe autonomy |
| 4. Device & Account Management | Enrollment, devices, sessions, account access, revocation, credentials and approvals |
| 5. Financial Systems | Wallet, double-entry accounting, payments, P&L, revenue evidence and reconciliation |
| 6. Global Sales & Business Expansion | Sales workflows, customers, markets, global expansion and relevant betslip/business capabilities |
| 7. Investor & Grant Implementation | Investor readiness, grants, partnerships, reporting and funding transparency |
| 8. APK & Final Production Release | Android packaging, installation, release readiness, production verification and recovery validation |

The **Demo-to-Live Architecture & Capability Reconciliation** workstream spans all eight stages. Stage mapping does not authorize pulling downstream business or financial work into Stage 2.

## Initial confirmed context (not yet a feature inventory)

These are product-level facts from the established project context, not claims that individual screens or workflows have been inspected:

- Product identity: Jerry — AI Business & Productivity Partner.
- Product direction includes business/productivity assistance, multi-level planning, autonomous tasks, a financial wallet, and a personal technology partner.
- The existing Autonomous Software Development / Self-Upgrade Engine is the engine to reconcile; do not introduce a duplicate engine.
- Owner View is the default/main view for the planned Stage Completion Center; Engineering View is available on demand. Both must use the same verified progress records.
- Critical actions must retain approval and audit controls; the dashboard itself is read-only for critical controls.

Each item above must be decomposed into evidence-backed capability rows only after the demo and live source are inspected.

## Inventory workflow

1. Securely locate and inspect the original `automated-form-f7cvm` source, routes, screens, workflows, integrations, and available version history.
2. Inspect the current live v46 repository and app/backend surfaces at pinned commits.
3. Build a screen-to-screen and workflow-to-workflow comparison; include non-visual backend capabilities and integrations.
4. Add one registry row per independently testable user capability. Split large workflows into smaller rows where outcomes or security boundaries differ.
5. Mark each row UNVERIFIED until both sides have been inspected. Cite exact evidence paths/commits.
6. Classify every row and assign stage/dependencies. Resolve ambiguous or product-changing dispositions with the owner.
7. Implement missing/partial capabilities in the appropriate stage, preserving security controls and source lineage.
8. Verify the live user outcome with tests and exact-SHA evidence. Update implementation state without skipping review/approval/merge/release distinctions.
9. At the end of the roadmap, publish a parity report listing preserved, improved, replaced, demo-only, missing, partial, duplicated, and unresolved capabilities.

## Registry entries

No individual demo feature has yet been marked PRESERVED, IMPROVED, MISSING, or DEMO_ONLY in this initial file. The original demo source and live implementation must be inspected first.

| Capability ID | Capability / user outcome | Demo evidence | Live counterpart | Disposition | Stage | Implementation state | Verification evidence |
|---|---|---|---|---|---|---|---|
| — | Inventory pending source inspection | — | — | UNVERIFIED | Cross-stage | not started | — |

## Completion criteria for the parallel workstream

The registry workstream is complete only when:
- all discoverable demo screens, routes, workflows, integrations, and user outcomes are inventoried;
- each item has an evidence-backed live comparison and disposition;
- every missing/partial/duplicated item has a documented stage, dependency path, and resolution;
- owner decisions are recorded for meaningful product changes or exclusions;
- implemented items have exact-SHA test evidence and appropriate independent review/approval;
- the final parity report identifies any intentional demo-only behavior and all remaining limitations.

**Current honest status:** Framework accepted and documented. Feature-by-feature demo-to-live parity is not yet verified.
