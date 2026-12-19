# Jerry Legacy-to-Live Capability Registry

**Status:** Original AI Studio project source recovered and inventoried; first-pass demo security/capability review recorded. Live v46 parity remains unverified.  
**Purpose:** Preserve the original Jerry demo's capabilities while reconciling them with the live Jerry implementation.  
**Reference demo:** Google AI Studio project `https://ai.studio/apps/62eed93c-922b-4477-be88-351c56878d1f`; recovered export `jerry-—-ai-business-&-productivity-partner.zip`.  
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

## Recovered original AI Studio source — first-pass evidence

The Library contains an archive whose internal README points to the exact Google AI Studio project ID above. It is therefore a direct source export for the requested demo, not merely a similarly named Jerry archive.

- Archive: `jerry-—-ai-business-&-productivity-partner.zip`
- SHA-256: `a7d149d1117bec4f93965da8ff9b63a35fbac09add2f280c86575985eb2d1ba9`
- Size: 106,772,252 bytes; ZIP integrity test passed; 99 entries (83 files).
- Main app: React + TypeScript; Express server; Firebase client/admin; Drizzle/PostgreSQL schema and user/workspace persistence.
- Key source sizes: `src/App.tsx` 1,601 lines; `server.ts` 2,145 lines; `src/lib/jerryEngine.ts` 1,346 lines; `src/lib/jerryEngine.test.ts` 650 lines.
- Feature components: OverviewHub, BrainConsole, GoalsPlanner, TasksRecovery, BusinessLab, WalletDashboard, VoiceVisionStudio, SelfGrowthStudio, MemoryAndSystem, OwnerAvatar.
- Nested archive inventory: ten prior/reference ZIPs under `public/assets/aistudio/`, including the all-uploads backup, continuity bundle, autonomous business OS Phase 2.14, authoritative register, device/session management, product engineering foundation, orchestrator, and earlier interface/voice packages. These are source lineage/reference packages, not automatically live integrations.
- A smaller archive `Jerry-AI-main (1).zip` is also present. Its core files differ from the exact-project-ID export; do not treat it as identical or latest. The exact historically named `Jerry-AI-main (2).zip` has not been found by filename yet. The recovered exact-project-ID export is the strongest verified match to the supplied AI Studio URL.

### Embedded archive lineage inventory

All ten embedded ZIPs passed ZIP integrity checks. They are retained as historical source evidence and have not been merged into the live app:

| Embedded archive | SHA-256 |
|---|---|
| `19_Project-Jerry-Phase2.9-Device-Session-Management_4e813570.zip` | `4e813570d85234f2e093d4af311bfb21322f224278c6f5be1014af9d3b20c5aa` |
| `34_Project-Jerry-Phase2.1-Interface-Identity_d42034b1.zip` | `d42034b1a77cf85bb61d2deba221cc8e660be26374c62393662e941b62998ab4` |
| `45_Project-Jerry-Phase2.2-Joshua-Voice-Identity_57fd29cc.zip` | `57fd29cce5d1b393d9572140f89dadcb6320dfd6ff0278dacaa633b30f472593` |
| `Jerry-Orchestrator-v0.1_734ca0a5.zip` | `734ca0a5436ed92be31aabad2f6cb7cf2607a0ba16ba5a72efe6a958b5df613c` |
| `Jerry_Core_1_7_Phase_1_8_Integration_v0.1_Pydroid3_177d8732.zip` | `177d8732d25b22552f53e54667009ff0e92a082309a565c777d8c560f86592b7` |
| `PROJECT_JERRY_ALL_UPLOADS_BACKUP_2026-11-13_711a8a85.zip` | `711a8a85cac805a438b2382b8b3c55cc3c2f06ec3f8353aa4c7b301c0bc4a684` |
| `PROJECT_JERRY_CONTINUITY_BUNDLE_2026-11-13_6f3df732.zip` | `6f3df732150584482dc70317aa650b35a74b60a8c1cd0159995002946dc94587` |
| `Project-Jerry-Authoritative-Register-v1.1_0a6944bf.zip` | `0a6944bf9a909189b1af4a110a83da682979b63c766608ae9bdb440cf068dabf` |
| `Project-Jerry-Autonomous-Business-Operating-System-Phase2.14_a0f4e57b.zip` | `a0f4e57b58adbe47602b278fafebc3e84b1e197f75a72dc889d90196ac6ccad9` |
| `Project-Jerry-Product-Engineering-Foundation_1f4708b2.zip` | `1f4708b22e3592669daf5eeaffd951085de2928ad2c1d35e95e1010d4a3b4486` |

### First-pass capability inventory

| Capability ID | Original capability / user outcome | Exact demo evidence | Initial demo assessment | Live v46 disposition |
|---|---|---|---|---|
| JLL-0001 | Jerry command/overview hub | `src/App.tsx`, `src/components/OverviewHub.tsx` | UI and state dashboard present; seeded values require demo-data labeling | UNVERIFIED |
| JLL-0002 | Conversational AI partner / Brain | `src/components/BrainConsole.tsx`; `POST /api/jerry/chat` | Gemini-backed chat route and UI present | UNVERIFIED |
| JLL-0003 | Eight-level goal planning | `src/components/GoalsPlanner.tsx`; `POST /api/jerry/plan-goal` | Planning workflow and server endpoint present | UNVERIFIED |
| JLL-0004 | Task execution and recovery | `src/components/TasksRecovery.tsx`; `POST /api/jerry/execute-task` | UI/API present; execution/revenue semantics are unsafe to accept as real without verified executor and settlement evidence | UNVERIFIED |
| JLL-0005 | Business/opportunity management | `src/components/BusinessLab.tsx`; `POST /api/jerry/assess-opportunity`, `/api/jerry/scan-opportunities` | Business research and opportunity workflows present; outputs are advisory unless independently executed/verified | UNVERIFIED |
| JLL-0006 | Wallet and financial activity | `src/components/WalletDashboard.tsx`; `/api/wallet/*` routes | UI and server endpoints present; EVM/Base transaction verification and client-originated state paths require reconciliation against live financial policy; do not count simulated/local mutations as settled money | UNVERIFIED |
| JLL-0007 | Voice, transcription and vision | `src/components/VoiceVisionStudio.tsx`; `/api/jerry/tts`, `/transcribe`, `/vision` | UI and server routes present; microphone permission declared in metadata | UNVERIFIED |
| JLL-0008 | Self-growth, learning and memory | `src/components/SelfGrowthStudio.tsx`, `MemoryAndSystem.tsx`; `/teach`, `/learn-human-insight`, `/learn-internet-growth` | Learning/memory UI and endpoints present; persistence, owner scope and safety boundaries need verification | UNVERIFIED |
| JLL-0009 | Self-programming / self-upgrade | `SelfGrowthStudio.tsx`; `/self-program`, `/verify-upgrade` | Existing engine and verification path present; verification does not establish real test execution and deployment permission logic requires strict reconciliation | UNVERIFIED |
| JLL-0010 | Firebase sign-in and private workspace | `src/lib/AuthContext.tsx`, `src/middleware/auth.ts`, `src/db/users.ts`; `/api/cloudsql/workspace` | Firebase client sign-in, token middleware and per-UID DB workspace functions exist; server middleware is applied to Cloud SQL routes, not consistently across state, reset, wallet, AI and task routes; owner-only UID enforcement not found | UNVERIFIED |
| JLL-0011 | Daily opportunity discovery and reports | `/api/jerry/discover-daily-ways`, `/api/jerry/daily-summary`; OverviewHub/TasksRecovery | Daily discovery/report endpoints present; hard-coded target/profit defaults and seeded examples must not become real financial evidence | UNVERIFIED |
| JLL-0012 | Persistent workspace and ledger | `src/db/schema.ts`, `src/db/users.ts`, `GET/PUT /api/cloudsql/workspace` | PostgreSQL tables and user-scoped workspace persistence exist; broad JSON workspace write includes sensitive state and needs server-side field/command boundaries | UNVERIFIED |

### First-pass live v46 source comparison

A read-only comparison was performed against the live branch ref `stage2/owner-security-canonical-waiting-stage1`. Exact fetched source blob IDs are recorded below so this source review can be repeated. This is not a runtime test or an independent security review.

| Live source | Fetched blob SHA |
|---|---|
| `server.ts` | `98e359d8559acaeb1d50499ec11955918d0c3440` |
| `src/App.tsx` | `7e6cde8091a4118076c4db378589a1097acf118c` |
| `src/middleware/auth.ts` | `0d2229ace39861b183fd1976a6e692f6c6453878` |
| `src/middleware/authCore.ts` | `1208998bd77995a65ccd7381ff3c2ae19c00301a` |
| `src/lib/jerryEngine.ts` | `e8cccfc567c720803a5a604133dbd162be912d26` |

Source-level comparison (not production acceptance):

| Capability ID | Live source evidence | First-pass disposition | Primary stage |
|---|---|---|---|
| JLL-0001 | `src/App.tsx` imports and renders OverviewHub | PRESERVED at UI/source level; live metrics truth still requires data verification | 1 |
| JLL-0002 | `POST /api/jerry/chat` uses `requireAuth` and `requireExecutionEnabled` | IMPROVED at API boundary; runtime/provider behavior unverified | 2 |
| JLL-0003 | `POST /api/jerry/plan-goal` is authenticated and execution-gated | PRESERVED/IMPROVED at source level; acceptance test still required | 2 |
| JLL-0004 | `POST /api/jerry/execute-task` returns HTTP 501 and explicitly states no task was started or completed without a verified adapter; recovery route exists | PARTIAL; safer than demo simulation, but actual task execution capability remains unavailable | 3 |
| JLL-0005 | Authenticated opportunity assessment and discovery routes; BusinessLab remains in App navigation | PRESERVED/IMPROVED at source level; end-to-end business workflow unverified | 6 |
| JLL-0006 | Wallet command routes include record-income, submit-transfer, on-chain sync, transaction reconciliation and financial-truth; transaction actions use approvals and execution controls; transaction verification defaults to Bitcoin Mainnet | IMPROVED at source level; financial settlement evidence and end-to-end tests remain separate gates | 5 |
| JLL-0007 | Voice/vision UI remains in App; `/vision`, `/tts`, `/transcribe` are authenticated and execution-gated | PRESERVED/IMPROVED at source level; device/microphone and provider tests unverified | 8 |
| JLL-0008 | Memory routes and encrypted-memory challenge/envelope/record routes; authenticated and execution-gated | IMPROVED at source level; recovery and key lifecycle acceptance remain open | 2 |
| JLL-0009 | Existing SelfGrowthStudio and `/api/jerry/self-upgrades`, verify routes remain; authenticated and gated | PARTIAL; no duplicate engine introduced; actual isolated assertion execution and guarded release path must be proven | 3 |
| JLL-0010 | `createRequireAuth` verifies Firebase ID tokens with revocation check and rejects non-owner UID when configured; `JERRY_OWNER_UID` missing in production yields 503; state routes use auth | IMPROVED at source level; real Firebase signature/expiry/revocation and exact configured-owner tests still open | 2 |
| JLL-0011 | Daily discovery and daily summary routes now require auth; daily summary comments explicitly reject client-supplied profit/targets as accounting authority | IMPROVED at source level; no real profit/revenue claim without ledger/settlement evidence | 5 |
| JLL-0012 | Authenticated `/api/state` and Cloud SQL workspace routes, Drizzle-backed persistence, user-scoped data access; broad workspace snapshot still requires careful field-boundary review | IMPROVED at source level; database + HTTP tenant gate and snapshot-integrity tests still required | 1 |

Additional live capabilities now visible in the App/server source but not in the original archive's named component set include DeviceManagement, SecurityApprovals, security audit, Emergency STOP, session revocation, backup/restore and encrypted memory. Record these as LIVE_ADDED capabilities in the expanded inventory; they must not be mistaken for original demo features.

### Current reconciliation milestone

- Original AI Studio source archive located by matching the internal README's exact app ID to the user's supplied URL.
- Full export integrity verified and extracted; 83 files inspected at archive level, including 10 embedded historical/reference ZIPs.
- First-pass original capability inventory JLL-0001–0012 recorded.
- First-pass source comparison against the live Stage 2 branch ref completed for app navigation, server routes, auth boundary and engine.
- No production DB, Firebase secrets, hosting resources, phone data or deployment was touched.
- Remaining: enumerate the ten embedded lineage archives; inspect full component workflows and route handlers; verify exact live branch HEAD; run exact-source tests/build where dependencies/environment allow; complete all feature-level mappings and independent review.

### First-pass security and truthfulness findings (demo source only)

1. Firebase sign-in exists in the client, and `requireAuth` verifies bearer tokens. However, only Cloud SQL workspace and daily-summary routes visibly use this middleware. The general `/api/state` GET/PUT/reset routes, wallet routes, AI routes and task/self-upgrade routes are not consistently authenticated.
2. The server initializes its local state file and exposes state read/write/reset routes. The reset route writes `INITIAL_JERRY_STATE`; this is not acceptable as an unauthenticated live owner operation.
3. Cloud SQL workspace routes derive UID from the verified token, a useful foundation, but no `JERRY_OWNER_UID` check was found. Per-user tenancy is not equivalent to the required single-owner access policy.
4. The workspace PUT accepts a broad `JerryState` object. Financial/security truth should not be authoritative merely because it arrived inside a client snapshot; use server-owned commands, validation, ledger evidence and audit controls.
5. Wallet verification code contains EVM/Base-specific transaction-hash handling. Treat as historical/demo functionality pending explicit owner policy reconciliation, not as permission to restore unsupported assets into live Jerry.
6. Self-upgrade routes exist, but source review shows verification behavior is not sufficient proof that supplied tests were executed. Keep changes non-deploying and approval-gated; reconcile with the already-existing live engine rather than creating another.
7. The task endpoint exists, but a task-completion response or expected-revenue field is not evidence of a real external action, customer delivery, payment or settled revenue.
8. Demo state and seeded financial/business metrics must remain clearly marked as fixtures. They cannot be imported as owner financial records.

These are source-review findings, not runtime penetration-test results. No production service, database, Firebase secret, or phone was accessed or changed during this inspection.

## Initial confirmed context (not yet a feature inventory)

These are product-level facts from the established project context, not claims that individual screens or workflows have been inspected:

- Product identity: Jerry — AI Business & Productivity Partner.
- Product direction includes business/productivity assistance, multi-level planning, autonomous tasks, a financial wallet, and a personal technology partner.
- The existing Autonomous Software Development / Self-Upgrade Engine is the engine to reconcile; do not introduce a duplicate engine.
- Owner View is the default/main view for the planned Stage Completion Center; Engineering View is available on demand. Both must use the same verified progress records.
- Critical actions must retain approval and audit controls; the dashboard itself is read-only for critical controls.

Each item above must be decomposed into evidence-backed capability rows only after the demo and live source are inspected.

## Inventory workflow

1. Recover the exact AI Studio export (completed for the project ID above); continue locating the historically named `Jerry-AI-main (2).zip` and inspect all ten nested lineage archives where relevant.
2. Inspect the current live v46 repository and app/backend surfaces at pinned commits.
3. Build a screen-to-screen and workflow-to-workflow comparison; include non-visual backend capabilities and integrations.
4. Add one registry row per independently testable user capability. Split large workflows into smaller rows where outcomes or security boundaries differ.
5. Mark each row UNVERIFIED until both sides have been inspected. Cite exact evidence paths/commits.
6. Classify every row and assign stage/dependencies. Resolve ambiguous or product-changing dispositions with the owner.
7. Implement missing/partial capabilities in the appropriate stage, preserving security controls and source lineage.
8. Verify the live user outcome with tests and exact-SHA evidence. Update implementation state without skipping review/approval/merge/release distinctions.
9. At the end of the roadmap, publish a parity report listing preserved, improved, replaced, demo-only, missing, partial, duplicated, and unresolved capabilities.

## Registry entries

The individual live source dispositions for JLL-0001–JLL-0012 are recorded in the **First-pass live v46 source comparison** table above. Those entries are provisional source-level classifications, not runtime acceptance or release claims. Do not replace their individual dispositions with a blanket UNVERIFIED label. Implementation, runtime testing, independent review, owner approval, merge, and release remain separate states.

| Capability ID | Capability / user outcome | Demo evidence | Live counterpart | Disposition | Stage | Implementation state | Verification evidence |
|---|---|---|---|---|---|---|---|
| JLL-0001–0012 | Individual user outcomes are listed in the first-pass inventory and source-comparison tables above | Exact AI Studio archive paths and route/component evidence listed above | Per-capability live source evidence is listed above | See individual per-capability dispositions above | Cross-stage | Source-reviewed provisionally; runtime state remains separately unverified | Archive integrity/hash and pinned live-source blob IDs are recorded above; feature-level runtime acceptance remains outstanding |

## Completion criteria for the parallel workstream

The registry workstream is complete only when:
- all discoverable demo screens, routes, workflows, integrations, and user outcomes are inventoried;
- each item has an evidence-backed live comparison and disposition;
- every missing/partial/duplicated item has a documented stage, dependency path, and resolution;
- owner decisions are recorded for meaningful product changes or exclusions;
- implemented items have exact-SHA test evidence and appropriate independent review/approval;
- the final parity report identifies any intentional demo-only behavior and all remaining limitations.

**Current honest status:** Framework accepted and documented. Feature-by-feature demo-to-live parity is not yet verified.


---

## 2026-12-19 continuation — workflow inventory and Stage 2 verification checkpoint

This section is a later evidence update and supersedes the older generic “exact live counterpart still to inspect” summary row above. The detailed first-pass live comparison table remains the current source-level disposition record. Neither this addendum nor a source disposition is a runtime acceptance, independent review, owner approval, merge, or release.

### Original demo navigation and workflow surface

Direct inspection of the recovered export's `src/App.tsx` confirms nine primary workspace destinations:

1. Command Hub — `OverviewHub`
2. Jerry Brain — `BrainConsole`
3. Goals & 8-Level Plans — `GoalsPlanner`
4. Tasks & Recovery — `TasksRecovery`
5. Jerry Business — `BusinessLab`
6. Jerry Wallet — `WalletDashboard`
7. Voice & Vision — `VoiceVisionStudio`
8. Self-Growth & Code — `SelfGrowthStudio`
9. Memory & System — `MemoryAndSystem`

The navigation is shared between desktop sidebar and mobile drawer. App-level workflows observed include state bootstrap from `GET /api/state`, optional Firebase-token Cloud SQL workspace synchronization, automatic state persistence, task execution, daily discovery, learning/insight capture, daily summary generation, goal planning, on-chain wallet sync, and workspace reset. These describe demo code paths, not safe production semantics.

The recovered demo Express server exposes these route families (exact route definitions are in `server.ts`):

| Route family | Demo endpoints observed | User outcome |
|---|---|---|
| Local state | `GET/PUT /api/state`, `POST /api/state/reset` | Load, save and reset workspace state |
| Cloud SQL | `GET/PUT /api/cloudsql/workspace`, `POST /api/cloudsql/daily-summary` | User-scoped workspace persistence and daily report storage |
| Wallet | `GET /api/wallet/live-prices`, `POST /api/wallet/sync-onchain`, `POST /api/wallet/verify-tx` | Price display, chain sync and transaction lookup |
| AI partner | `POST /api/jerry/chat`, `/plan-goal`, `/assess-opportunity`, `/vision`, `/tts`, `/transcribe` | Conversation, planning, business assessment and multimodal interaction |
| Business discovery | `POST /api/jerry/scan-opportunities`, `/discover-daily-ways`, `/daily-summary` | Opportunity discovery and reporting |
| Learning | `POST /api/jerry/teach`, `/learn-human-insight`, `/learn-internet-growth` | Teach Jerry and record learning/growth insights |
| Self-upgrade | `POST /api/jerry/self-program`, `/verify-upgrade` | Propose code changes and verify an upgrade |
| Task execution | `POST /api/jerry/execute-task` | Execute a proposed autonomous task |

Demo route security caveat remains material: Firebase auth middleware was visibly applied to the Cloud SQL workspace and daily-summary persistence routes, but not consistently to local state, wallet, AI, task, and self-upgrade routes. Do not port this authorization shape into live Jerry.

### Updated Stage 2 CI evidence — exact pinned branch

At this checkpoint, GitHub reports the Stage 2 canonical branch `stage2/owner-security-canonical-waiting-stage1` at exact commit:

`1506944e113d55c82eb758efa26e010b442e96b5`

Fresh workflow results for that exact commit:

| Workflow | Run ID | Result | Evidence |
|---|---:|---|---|
| Jerry PostgreSQL Schema and Migration Verification | `50509172320` | PASS | PostgreSQL 16 and 17 schema/migration jobs both completed successfully |
| Jerry CI | `50509172300` | PASS | Single `verify` job completed successfully |
| Jerry Android Native Verification | `50509172383` | FAIL | API 29 job passed; API 35 job failed during the second device-signing instrumentation test |

Android API 35 details from job `155849402164`:
- Web UI build, Android debug APK build, unit tests, lint, and build-candidate/checksum publication all passed.
- Emulator boot and APK installs passed.
- `DeviceSigningKeyStoreTest#createsNonExportableKeyAndSignsChallengeVerifiableByRegisteredPublicKey` passed.
- `DeviceSigningKeyStoreTest#signsCanonicalOwnerBoundApprovalChallengeAndRejectsExpiredChallenge` did not produce a complete JUnit result; instrumentation reported `shortMsg=Process crashed`.
- API 29 job `155849402204` completed successfully, including its configured smoke suite.

The available captured log does not include a Java fatal-exception stack trace identifying the crash cause. It is therefore **not yet established** whether this is a test-code defect, Android Keystore/runtime interaction, or emulator instability. Do not label it an emulator-only failure or change security assertions to make CI green without root-cause evidence.

Next Stage 2 actions:
1. Reproduce the API 35 failing test in isolation and capture full logcat/tombstone/process diagnostics around the failure.
2. Inspect Android Keystore key lifecycle and test teardown between the two test methods; confirm whether per-test aliases, key deletion, and provider state are stable.
3. Validate canonical challenge signing and expired-challenge rejection independently; preserve owner binding, expiry limits, signature verification and non-exportability assertions.
4. Rerun the complete API 29/API 35 workflow after a targeted, reviewed fix. Keep the API 29 pass as regression evidence.
5. Continue the remaining Stage 2 gates: HTTP middleware integration, device enrollment/revocation lifecycle, Firebase owner checks, source-PR reconciliation, and independent review. Do not merge PR #205 until every required gate is satisfied.

### Registry pull request checkpoint

- Registry PR: [#207](https://github.com/edojaefe666-cell/Project-Jerry-v46-Release-Candidate3/pull/207)
- Head branch: `work/legacy-live-capability-registry`
- Head commit before this addendum: `c2decdcfe5ec8097d1983302c5ab022b5cff0c5f`
- Base branch: `stage2/owner-security-canonical-waiting-stage1`
- PR remains open and draft; it is not merged.
- Stage 2 base commit remains `1506944e113d55c82eb758efa26e010b442e96b5`.
- The PR is documentation-only. No application code, production database, Firebase secrets, hosting/deployment, paid resource, or phone data was changed by this checkpoint.

### State correction

The source-level comparison table above records provisional dispositions for JLL-0001–JLL-0012. The later generic registry-entry row saying all twelve live counterparts remain wholly uninspected is stale and must not be used to override that table. Equally, the provisional source dispositions do not mean the features have passed runtime, acceptance, independent-review, owner-approval, merge, or release gates.


---

## 2026-12-19 continuation — isolated API 35 diagnostic run

A test-only diagnostic branch was created from the exact Stage 2 candidate commit `1506944e113d55c82eb758efa26e010b442e96b5`.

- Branch: `work/stage2-api35-keystore-diagnostics`
- Commit: `8da3f32095dcbed32bde5a73a201cbc740e0ae87`
- Draft PR: [#208](https://github.com/edojaefe666-cell/Project-Jerry-v46-Release-Candidate3/pull/208)
- Changed file only: `android-native/app/src/androidTest/java/com/projectjerry/android/security/DeviceSigningKeyStoreTest.kt`
- The test-only patch adds checkpoints around challenge construction, Android Keystore signing, JWK decoding/reconstruction, canonical signature verification, expired-challenge rejection and test-key cleanup. Unexpected thrown failures are logged and rethrown.
- Production Keystore implementation, owner binding, expiry policy, canonical payload, signature verification assertions and key non-exportability are unchanged.
- No diagnostic output is yet available; do not infer root cause from the instrumentation process crash alone.

Fresh pull-request workflows queued:
- Android Native Verification run `50512739155` — API 35 and API 29 jobs queued.
- Jerry CI run `50512739166` — verification job queued.

PR #208 is diagnostic-only, open and draft. It must not be merged as a fix. The next evidence checkpoint is the isolated API 35 job log, particularly the last emitted `JerryApprovalChallengeTest` checkpoint and any fatal/tombstone diagnostics. If the test passes with checkpoints, rerun it without diagnostics before considering the underlying Stage 2 gate satisfied.


### Diagnostic follow-up — crash-buffer capture and CI state

- Follow-up commit on `work/stage2-api35-keystore-diagnostics`: `89fbb12f4506fdf8044cd14b53084d50d7a61ca6`.
- Updated only `scripts/android-emulator-smoke.sh` to include the explicit `JerryApprovalChallengeTest` log tag in failure/JUnit-summary diagnostics and to print the Android crash buffer (`adb logcat -b crash -d`) plus a larger filtered log window.
- This closes the known observability gap: the earlier smoke-script filter did not include the newly added diagnostic tag.
- Android run `50512739155` remains in progress; both API 35 and API 29 jobs are still in the Gradle build/unit-test/lint step. The GitHub job-log retrieval endpoint currently returns BlobNotFound, so no test checkpoint or crash trace can yet be inspected.
- Jerry CI run `50512739166` completed successfully. The dedicated double-entry journal, tenant-isolation, device-revocation atomicity, and release verification steps all passed; production backend container build also completed successfully before overall CI success.
- The diagnostics branch head advanced after the original workflow was queued. A fresh run for the follow-up commit has not yet appeared in the commit-run listing; verify new workflow dispatch/status before treating the log-capture patch as CI-validated.
- No production behavior changed; no database migration, deployment, paid resource, or phone data was touched.


- Follow-up workflow confirmation: the earlier run `50512739155` was cancelled after the diagnostics branch advanced (both Android jobs concluded `cancelled`); it did not produce a valid result and must not be counted as a failure or pass.
- Fresh workflows for the log-capture commit are now queued: Android Native Verification `50512970613` (API 29 and API 35 jobs queued) and Jerry CI `50512970628` (verification queued).


### Stage 2 source audit — Android device-revocation signing parity (2026-12-19)

- Cross-checked `src/lib/deviceHttpRequestProof.ts`, `src/db/deviceHttpRequestChallengeStore.ts`, migration `0042_device_http_request_challenges.sql`, `MainActivity.kt`, and `DeviceSigningKeyStore.kt`.
- The server verifier, challenge store, migration constraints, and native WebView bridge all recognize owner-authorized `POST /api/devices/{deviceId}/revoke` challenges. The bridge presents an explicit owner confirmation before signing.
- The lower-level Android `DeviceSigningKeyStore.signMemoryRequestChallenge()` allowlist omitted that exact revocation route, so the request passed the bridge allowlist/confirmation but failed at the Keystore signing boundary. This is a confirmed source-level integration defect; runtime reproduction is still pending.
- Added PR #209, draft/open/unmerged: https://github.com/edojaefe666-cell/Project-Jerry-v46-Release-Candidate3/pull/209
  - Branch: `work/stage2-android-device-revocation-signing-parity`
  - Base: exact Stage 2 candidate `1506944e113d55c82eb758efa26e010b442e96b5`
  - Head: `42f0c0c02e232b000bfed90aff0a86965bddf7dd`
  - Scope: one production allowlist addition plus an instrumentation test that verifies the canonical ECDSA signature and rejects an unrelated admin path.
- PR #209 is intentionally separate from diagnostic PR #208. It is not a merge-ready or owner-approved release; API 29/API 35 CI and review remain required.
- No server allowlist broadening, schema/migration changes, production DB changes, deployment, phone data changes, or Emergency STOP changes were made.


### Stage 2 review and CI checkpoint (2026-12-19)

- Review records and inline review threads were queried for PRs #205, #207, #208, and #209. All four currently return zero submitted reviews and zero review threads. No independent review is evidenced by these records.
- Latest workflow observations:
  - Diagnostic Android run `50512970613`: API 29 and API 35 jobs remain `in_progress` at the combined Gradle build/unit-test/lint step.
  - Diagnostic Jerry CI run `50512970628`: completed successfully.
  - PR #209 Android run `50513160447`: API 29 and API 35 jobs remain `in_progress` at the combined Gradle build/unit-test/lint step.
  - PR #209 Jerry CI run `50513160870`: in progress; double-entry journal gate passed; tenant-isolation gate was in progress at last inspection.
- GitHub job-log retrieval returned `BlobNotFound` while the Android jobs were still running. No test output or crash-buffer evidence is available yet; do not infer a pass or a cause.
- Review and workflow state is a hard Stage 2 gate. PR #205 remains unmerged; no PR in this checkpoint is independently reviewed or stage-complete.


---

## 2026-12-19 continuation — exact PR #209 Android verification checkpoint (17:50 UTC)

This update is pinned to the exact commit and current workflow metadata fetched from GitHub. It supersedes earlier PR #209 head/run observations below where they refer to older attempts; it does not erase their history.

- PR #209 current head: `50ab943357ab6696fa4c2fa42536b0c7b9b01476` on `work/stage2-android-device-revocation-signing-parity`; base is the Stage 2 candidate `1506944e113d55c82eb758efa26e010b442e96b5`.
- The exact-head commit adds millisecond truncation to the instrumentation challenge expiry fixture so the test canonical timestamp matches the server's millisecond representation. The production allowlist change remains limited to `POST /api/devices/{deviceId}/revoke` with the existing constrained device-ID pattern.
- Exact-head Android workflow run `50518166442` is still `in_progress`.
  - API 29 job `155877285840`: web UI build, Android debug APK build, unit tests, lint, and candidate/checksum publication passed; emulator smoke step is still running.
  - API 35 job `155877286197`: the same pre-emulator build/unit-test/lint and candidate/checksum steps passed; emulator smoke step is still running.
  - The selected test `DeviceSigningKeyStoreTest#signsOwnerAuthorizedDeviceRevocationRequestAndRejectsOtherTargets` has not yet produced a retrievable JUnit result for either API level. Do not record either instrumentation test as passed or failed until the actual smoke result is available.
  - GitHub job-log download currently returns `BlobNotFound` while the jobs remain active. This is a log-availability limitation, not test evidence.
- Exact-head Jerry CI run `50518166233` completed successfully. The job reports success for the release-identity preflight, dependency-lock consistency, dedicated PostgreSQL double-entry journal, tenant-isolation, device-revocation atomicity, release verification, and production backend container build. The container was built only; no deployment occurred.
- Android candidate artifacts were published by the run. Artifact publication is build evidence only and does not establish emulator/instrumentation success.
- PR #209 remains open, draft, unmerged, and mergeable according to GitHub metadata. There are zero submitted GitHub reviews and zero inline review threads. Mergeability is not review, owner approval, or release clearance.
- PR #205 remains open/draft/unmerged at head `1506944e113d55c82eb758efa26e010b442e96b5`; PR #207 remains open/draft/unmerged at its separate documentation branch. Their formal review and governance gates remain outstanding.
- Do not merge PR #209 or #205 on the basis of these CI results. Keep the selected API 29/API 35 smoke steps running; after completion, inspect each API's actual JUnit/logcat evidence independently. No production database, deployment, paid resource, financial transaction, credential, Emergency STOP, or phone-data operation was performed.


---

## 2026-12-19 continuation — PR #201 dependency-aware bootstrap hardening reconciliation

Read-only source comparison was performed between PR #201 and the exact Stage 2 candidate branch. This records a concrete port gap; no code was copied and no database operation was run.

### Source PR #201

- PR #201: `Security: harden disposable PostgreSQL bootstrap subprocess and cleanup`
- Source branch/head: `security/harden-bootstrap-subprocess-cleanup` / `a01bd918293f76f7e16ed86acadb2d4c9db8d422`
- Its base is the separate branch `fix/fail-closed-sql-migration-execution-gate-20261215` at `ad10625926bb6f46c8d54049f1914de17a99c1eb`, not the Stage 2 canonical base.
- The PR changes only `scripts/test-sql-migration-bootstrap.ts`. Its security hardening adds:
  - integer/range validation for `PGPORT`;
  - an explicit minimal child-process environment instead of inheriting all parent variables (including unrelated credentials or a production `DATABASE_URL`);
  - a 120-second subprocess timeout, `SIGKILL`, and bounded output buffer;
  - explicit handling of `spawnSync` errors and non-zero/signal exits;
  - preservation of the primary bootstrap-test error while still attempting cleanup and reporting cleanup failures.

### Stage 2 dependency comparison

At the pinned Stage 2 candidate `1506944e113d55c82eb758efa26e010b442e96b5`:

- `scripts/test-sql-migration-bootstrap.ts`, `scripts/bootstrap-target-guard.ts`, `scripts/inspect-sql-migration-ledger.ts`, and `scripts/verify-sql-migration-manifest.ts` are absent (repository file lookups returned 404 at that ref).
- Stage 2 instead has `src/db/migrationManifest.ts` / `src/db/migrationManifest.test.ts`, which validate the canonical migration manifest and exact migration-directory inventory before the first migration write.
- Stage 2's `package.json` has `db:test:foundation`, `db:test:push`, and `db:migrate`, but no `db:test:migrations` invocation for the bootstrap harness.
- The Stage 2 `.github/workflows/foundational-postgres-verification.yml` runs the empty-database foundation, ordered SQL migration sequence, and `scripts/test-migration-runtime-privileges.ts` on disposable PostgreSQL 16/17 services. This covers important schema and privilege assertions, but it is not the same three-scenario bootstrap/cleanup harness from PR #201.
- The source #201 harness imports the three helper layers above and relies on its own migration-ledger/manifest APIs. Cherry-picking its one-file patch into Stage 2 would leave unresolved imports and incompatible fixtures; importing its entire source branch would also cross unrelated migration and lineage differences.

### Required port decision

Do not merge PR #201 wholesale and do not copy its changed file alone. The safe port is a Stage 2-native, test-only reconciliation that:
1. maps the disposable-target guard onto Stage 2's existing CI environment and manifest contract;
2. decides whether the three-scenario bootstrap/partial-history/legacy-ledger test still adds unique coverage beyond the current PostgreSQL 16/17 workflow;
3. adapts the harness to Stage 2's actual migration filenames, duplicate-prefix policy, migration manifest and runner interfaces;
4. carries over the explicit child-process environment allowlist, bounded timeout/output and primary-error-preserving cleanup semantics;
5. proves the harness cannot target production or a non-loopback database, then runs only against the disposable CI service.

### Current disposition

PR #201's hardening is **UNRECONCILED / PORT REQUIRED** for Stage 2. It is not marked preserved merely because some related migration/privilege checks exist. The Stage 2 PostgreSQL workflow remains the tested coverage currently available; PR #201's additional bootstrap-harness coverage has not been ported or tested on the canonical Stage 2 branch. This is a source-reconciliation finding, not a production migration authorization.
