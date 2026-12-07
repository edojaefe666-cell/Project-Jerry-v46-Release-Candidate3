# Project Jerry — Living Implementation and Verification Ledger

**Updated:** 2026-12-05  
**Repository:** `edojaefe666-cell/Project-Jerry-v46-Release-Candidate3`  
**Baseline branch:** `main`  
**Baseline commit:** `b6712e202e845f28998b160885d90432793c9c24`  
**Working branch:** `work/android-termux-preflight-2026-12-05`  
**Authority:** `docs/PROJECT_JERRY_UNIFIED_MASTER_ROADMAP.md`  
**Rule:** Preserve existing work. Resume at the first unverified dependency. A document, file, mock, UI, or test name is not proof of a working end-to-end capability.

## 1. Verified continuation point

- [x] Existing private GitHub repository identified and retained.
- [x] Android 10 / API 29 physical device confirmed.
- [x] Termux ARM64 environment confirmed.
- [x] Node.js, npm, Python, Git and GitHub CLI availability confirmed on the phone.
- [x] GitHub CLI authentication to the existing private repository confirmed on the phone. Never place the token or one-time device code in this ledger.
- [x] Existing repository cloned to Termux.
- [x] Local `main` working tree reported clean and aligned with `origin/main`.
- [x] Baseline commit recorded: `b6712e202e845f28998b160885d90432793c9c24`.
- [x] Release archive present in the repository: `Project-Jerry-v46-corrected-release-candidate.zip` (2,142,221 bytes as observed on the device).
- [x] Existing emulator smoke-test script inspected.
- [x] Existing roadmap and source-code audit documents inspected.
- [x] Run the new read-only Termux preflight on the physical Android 10 / Termux phone; it completed and reported no changes made.
- [ ] Record the preflight output and confirm archive inventory/hash on the phone.
- [ ] Execute the complete application verification suite from the exact archive.
- [ ] Obtain a successful Android emulator/instrumentation workflow run.
- [ ] Verify a successful real Firebase authentication/revocation integration run.

## 2. Android compatibility workstream

### Device facts already confirmed
- Physical device: Android 10, SDK/API 29.
- Architecture: ARM64 / `aarch64`.
- Termux is installed.
- Node.js v24.23.0, npm 12.2.3, Python 3.14.10, Git 2.56.1 and GitHub CLI 2.106.1 were reported installed.
- Device storage last reported: 29 GB free of 111 GB total.

### Test boundaries
- The existing `scripts/android-emulator-smoke.sh` requires a booted API 29 emulator, ADB, Gradle, APK installation and Android instrumentation. It is a CI/emulator test, not a command that can be meaningfully run in a normal Termux shell on the physical phone.
- The new `scripts/android-termux-preflight.sh` is read-only. It checks the phone's available runtimes and inspects the archive for package/native build entry points. It does not install packages, modify files, start ADB, or claim that Jerry has launched.
- Physical-device validation must separately prove the web/native app opens, authenticates, persists data, handles network loss and recovers safely. Emulator CI passing alone does not prove this.
- Do not install Gradle/Android SDK/large dependencies on the phone until the archive inventory shows they are needed and the available storage/runtime strategy is agreed.

## 3. Source and release evidence

- The root repository stores the application release candidate as a ZIP. The visible extracted `src/` directory contains selected TypeScript modules and tests, not the complete application tree.
- The initial roadmap audit explicitly says the repository's app source is packaged in the ZIP and that the Firebase workflow extracts it before dependency installation.
- The source-code audit records archive SHA-256 `b829f0ccf720c18d86692d3527494c2d8e3eb76b6d7876a00fb1a62250f99ca5`, 152 archive entries, and selected test evidence of 169 passed / 0 failed, later 172 passed / 0 failed after a locally prepared Stage 1 patch. These are historical audit statements, not a fresh run against this checkout.
- The Stage 1 patch described in the source audit is explicitly **not merged into the GitHub application source**. Do not treat owner-UID enforcement, blocked simulated task completion, clean fresh workspace state, or honest self-upgrade verification as integrated until their code is located in the current source, tests pass, and a reviewed PR is merged.
- The existing Firebase release workflow uses GitHub OIDC and Google Secret Manager. Its real Firebase integration test remains unverified; an old failure is not evidence that the current workflow is fixed.
- The current Android smoke script expects `android-native` build inputs. The root checkout does not expose that directory in its shallow file listing; the new preflight will inspect the ZIP before any extraction/build attempt.

## 4. Critical remediation backlog

### P0 — required before autonomous operation
- [ ] Enforce the single-owner UID allowlist/claim on every authenticated API path; fail closed when owner configuration is missing.
- [ ] Ensure no non-owner Firebase identity can create a workspace or invoke any Jerry capability.
- [ ] Remove simulated task completion. A task may become completed only after a real allowlisted adapter returns verifiable output/evidence.
- [ ] Ensure forecasts, fixtures, demo ventures, sample customers and sample transactions are visibly labelled and excluded from actual revenue/profit/cash totals.
- [ ] Keep money movement, live trading, purchases, external commitments, access changes, destructive operations and production releases behind transaction-specific owner approval.
- [ ] Preserve fail-closed authorization, immutable audit history, idempotency and recovery invariants.

### P1 — core integration and integrity
- [ ] Connect the production app/server path to one shared execution spine (identity → policy → planner → adapter → evidence → audit → recovery).
- [ ] Do not report isolated orchestrator/control-plane tests as proof that production routes use those modules.
- [ ] Implement venture-level books, budgets, accounts, permissions and reconciliation before claiming separated business accounting.
- [ ] Bind browser/engineering local policy stores to owner identity and shared authorization before exposing them.
- [ ] Self-upgrade must run real assertions in an isolated sandbox. Unsupported languages remain pending/blocked; syntax parsing is not a test pass.
- [ ] Require security review, owner authorization, signed artifacts, staged rollout and rollback before any production self-upgrade.

### P2 — roadmap capabilities
- [ ] Durable owner-approved memory with provenance, correction, retention, export and deletion.
- [ ] Real tool adapters for research, files, email/calendar/CRM and browser/device workflows with least privilege.
- [ ] Android-native bridge, voice/vision and notifications, tested on the actual Android 10 device.
- [ ] Business opportunity, sales and operations workflows with evidence-based revenue attribution.
- [ ] Financial reporting and reconciliation; paper trading/backtesting before any separately authorized live trading path.
- [ ] Evaluation-driven learning and controlled improvement; Jerry cannot modify its own authorization boundaries.

## 5. Roadmap maturity register

Use only these states: **Missing → Designed → Scaffolded → Implemented → Tested → Deployed → Independently Verified**.

| Capability | Evidence currently recorded | Conservative status |
|---|---|---|
| Conversation / Jerry Brain | Authenticated chat route and UI described by source audit; live model behavior not verified | Implemented foundation |
| Goal planning | Eight-level planning UI and deterministic/Gemini path described by source audit | Implemented foundation |
| Goal/task governance | Isolated control-plane modules and tests described; production integration absent in audit | Scaffolded / isolated tests |
| Real-world task execution | Audit found narrative-only completion without adapter dispatch | Missing / blocked |
| Owner-only identity | Audit found any valid Firebase identity could bootstrap a workspace | Missing / P0 |
| Memory | Owner-entered and encrypted-memory foundations described; complete retrieval/knowledge loop not verified | Partial foundation |
| Finance / BTC ledger | BTC settlement and double-entry foundations with selected tests described | Tested foundation, not full finance |
| Multi-venture accounting | Venture-level ledger separation absent in audit | Missing |
| Voice / vision | Browser microphone, TTS and image endpoints described; device/model path not verified | Implemented foundation |
| Native Android assistant | Incoming-call policy only; native phone bridge absent in audit | Missing |
| Browser agent | Policy/store foundation; runtime executor absent in audit | Scaffolded |
| Engineering / self-build | Engineering control-plane and workspace foundations; full integrated runtime absent | Partial foundation |
| Self-upgrade | Audit found no genuine isolated test execution/deploy path | Missing / unsafe for production |
| Firebase release gate | OIDC/Secret Manager workflow exists; real integration pass not evidenced | Designed/implemented workflow, unverified |
| Android emulator smoke | Script exists; successful emulator run not evidenced | Designed, unverified |
| Termux preflight | Read-only script added on working branch; device run pending | Implemented, not yet phone-tested |

## 6. Change and release discipline

1. Keep `main` and the original ZIP untouched while source is being audited.
2. Work on named feature branches; use pull requests for reviewable changes.
3. Do not overwrite the archive or silently replace its source.
4. Record exact commit, archive hash, command, environment and test summary for each verification.
5. Do not expose secrets in commits, logs, artifacts, chat or screenshots.
6. Do not run migrations or connect to production databases as part of a phone compatibility test.
7. A passing static check is not an application build; a passing unit suite is not an end-to-end deployment.
8. Mark a checkbox complete only when the evidence exists and is linked here.

## 7. Next execution sequence

1. Run `bash scripts/android-termux-preflight.sh` on the physical phone from this branch.
2. Inspect the ZIP inventory and compare its SHA-256 with the source-audit baseline. If different, treat it as a new source snapshot and audit it independently.
3. Extract the archive into a separate temporary directory (never over the repository) and map its actual package scripts, Android project, dependencies and tests.
4. Re-run the selected tests and then the full release suite from the exact archive using its declared package manager/runtime.
5. Reconcile the Stage 1 security patch against the current archive; implement only the missing deltas with regression tests.
6. Fix the Android emulator workflow based on actual job logs; do not claim a pass until instrumentation and MainActivity launch both succeed.
7. Open a PR for each bounded change; keep production release and owner-sensitive actions approval-gated.

**Current continuation point:** Android/Termux preflight and source smoke test are verified on the physical phone. Next: exact release archive inventory/hash verification and full application test discovery. Do not restart the roadmap or duplicate previously completed setup.


## 8. Verification update — 2026-12-05

- [x] Both new Bash scripts passed `bash -n` in a separate Linux verification container.
- [x] The dependency-free `opportunityScanRequest.test.ts` ran under Node.js 22.16.0 with TypeScript stripping: **4 passed, 0 failed**.
- [x] Static read-only guard found no package-install, recursive-delete, Git-reset/clean, or ADB-start command in either helper script.
- [x] The dependency-free Jerry TypeScript source smoke test passed on the physical Android 10 / Termux phone: 4 passed, 0 failed, 0 skipped (reported by the user on 2026-12-05).
- [ ] The new GitHub Actions workflow has not produced a usable test result. Runs #3 and #4, plus one retry, all failed before a runner was allocated (`runner_id=0`); no steps or logs were returned. This is an Actions runner/startup failure, not evidence that the script or unit test failed. The available evidence does **not** identify a specific account quota, so no quota is declared as the cause.
- [ ] Do not merge PR #54 until GitHub Actions runner availability is restored and the check passes, or the failure is independently diagnosed.



## 9. Physical Android 10 / Termux result — user-reported 2026-12-05

- [x] Read-only preflight completed on the physical phone; it explicitly reported that no files or settings were changed.
- [x] Jerry dependency-free TypeScript request-validation test executed on the physical phone.
- [x] Results: 4 tests, 4 passed, 0 failed, 0 cancelled, 0 skipped.
- [x] Confirmed cases: interest normalization/default capital; maximum five non-empty interests; rejection of missing interests/invalid capital before research; zero capital accepted without silent replacement.
- [ ] Full web app, database, Firebase, native Android build and emulator instrumentation remain unverified. The test output explicitly does not establish these capabilities.


## 10. Android native build and emulator investigation — 2026-12-05

- [x] Located existing Android stabilization work in PR #49, branch `fix/android-api29-instrumentation-isolation`; did not create a duplicate Android project.
- [x] Confirmed PR #49 is stacked on `feature/digital-dominance-oauth-state`, not directly on `main`. It must be integrated in the correct dependency order; do not merge it directly into main while its base remains unmerged.
- [x] Inspected the Android workflow and previous run #47050440661 logs.
- [x] Verified the previous Android job completed web UI build, Gradle debug/release APK build, Android unit tests and lint successfully; it also uploaded an Android candidate artifact.
- [x] Verified the API 29 emulator did boot and both debug and androidTest APKs installed. The failure occurred during runtime instrumentation, not before emulator startup and not during Gradle compilation.
- [x] Identified the observed failure: `DeviceMemoryExchangeKeyStoreTest` timed out after two test completions. Logs show Settings service unavailable during boot stabilization, ActivityManager/system_server contention and a Google Play Services ANR.
- [x] Updated PR #49 smoke script to require stable Settings, Activity, Package Manager and mount/storage services; split all five memory-exchange/recovery methods, both device-signing methods and MainActivity WebView smoke into individual instrumentation invocations with explicit timeouts. No test was removed or skipped.
- [x] Increased API 29 emulator allocation from 2 CPU cores / 2 GB RAM to 4 CPU cores / 3 GB RAM.
- [ ] Updated Android workflow verification pending: run #47579986965 attempt 2 was re-queued after an initial pre-runner allocation failure; await actual job execution and logs.
- [ ] Confirm the updated method-level instrumentation harness passes and MainActivity WebView UI is rendered.
- [ ] Install the resulting signed/unsigned diagnostic APK on the physical Android 10 device and verify first launch, navigation, network handling and app persistence.
- [ ] Integrate PR #49 only after its base feature branch and dependencies have been reconciled with main.

**Important correction to earlier diagnosis:** the historical Android run was not simply an emulator that never started. It successfully booted the emulator and installed both APKs; the observed failure was during Keystore instrumentation under API 29 system-service instability.


## 11. Release archive verification and confirmed GitHub quota — 2026-12-05

- [x] Retrieved the existing `jerry-release-archive-inspection` artifact from GitHub Actions and inspected its contents locally.
- [x] Historical source archive SHA-256 recorded by that inspection: `b829f0ccf720c18d86692d3527494c2d8e3eb76b6d7876a00fb1a62250f99ca5`; it matches the source-audit baseline recorded earlier. The inspection report itself is from 2026-12-02, so this is historical evidence for that archive snapshot, not a fresh test of every current branch.
- [x] Archive inspection report recorded 170 app tests: 168 passed, 0 failed, 2 skipped; PostgreSQL migration/tenant/ordering/rollback integration test: 1 passed.
- [x] The same archive inspection's `tsc --noEmit` / `bun run lint` log contains multiple TypeScript errors across server.ts, db/users.ts, browserAgent.ts, btcUnits.ts, engineeringControlPlane.ts, jerryEngine.ts, securityStore.ts and auth.test.ts. Therefore the archive is **not typecheck-clean** even though Vite build and the recorded unit tests passed.
- [x] Confirmed the exact GitHub Actions quota failure from run #47050440661 logs: `Failed to CreateArtifact: Artifact storage quota has been hit. Unable to upload any new artifacts. Usage is recalculated every 6-12 hours.`
- [x] Identified the quota specifically as **GitHub Actions artifact storage**, not Actions minutes or API request quota. Do not claim other quotas are exhausted without separate evidence.
- [x] Downloaded and inspected an older Android candidate artifact from run #46885094114. It contains a 61.4 MB debug APK and 58.4 MB unsigned release APK (about 49 MB zipped). This is a prior 2026-12-02 candidate, not a current verified release; do not label it as the latest app.
- [ ] Obtain owner authorization before deleting old GitHub Actions artifacts to free storage. No artifact was deleted.
- [ ] Fix the archive's TypeScript type errors and re-run the complete release gate against the exact intended source snapshot.
- [ ] Restore artifact publishing only after storage quota is available or an owner-approved retention/cleanup strategy is applied.

**Release readiness rule:** passing Vite build and unit tests does not override a failing TypeScript check, skipped tests, missing real Firebase integration evidence, or failed Android instrumentation.


## 12. Superseding full-source CI evidence — 2026-12-05

- [x] Inspected successful Jerry CI run #47050440642 on commit `3e96a664ff0211c0c95c99c9903b069ccd3a301f` in branch `fix/android-api29-instrumentation-isolation`.
- [x] That newer full-source branch completed the release verification command `bun run verify:release`, including dependency-lock consistency, `tsc --noEmit`, Vite production build, and the full declared unit-test command.
- [x] The same CI run passed dedicated PostgreSQL integration gates for double-entry journal posting, phone-call acceptance permits, durable task repository, task execution ledger, provider execution worker recovery and tenant isolation.
- [x] Production backend Docker image build passed.
- [x] This supersedes the earlier archive-inspection typecheck errors for the newer extracted feature-branch source snapshot. The old ZIP report remains valid for that historical archive snapshot; do not generalize its type errors to the newer branch.
- [ ] This full-source CI run is still on a stacked feature branch, not `main`; integration into the official release line remains pending.
- [ ] The Android native workflow still fails at emulator instrumentation; a green web/backend CI does not make the Android emulator test green.
- [ ] Real Firebase/provider integration against owner-configured secrets and live service boundaries remains separately unverified.

**Interpretation:** the newer feature branch has a much healthier full-source release gate than the older ZIP inspection report. Preserve and reconcile that newer branch history rather than rebuilding from the older archive.


## 13. Source-lineage reconciliation and Phase 2.40B port — 2026-12-05

- [x] Inspected Dropbox Step 7 Verification v10 and Phase 2.40B archives directly from `PROJECT_JERRY_MASTER_ARCHIVES`.
- [x] Confirmed Step 7 v10 contains 74 extracted project/source/document entries; Phase 2.40B contains 81.
- [x] Read the canonical `RECONCILIATION_REGISTER.md` from PR #2. It explicitly designates `v46-verification-progress` as the canonical working line and states that `main` and that line have no common Git ancestor. No force merge or archive overwrite is allowed.
- [x] Confirmed GitHub `main` is a 27-entry archive-holder line with the corrected release ZIP, while `v46-verification-progress` is a 157-entry full source tree and PR #2's owner-security branch is a 276-entry full source tree. Keep source lineages distinct until file/hash provenance is reconciled.
- [x] Inspected PR #2 (`reconcile/jerry-owner-only-auth`): owner UID allowlist/fail-closed production auth, task completion HTTP 501 without a real adapter, exact scoped approval, emergency stop, double-entry journal/outbox and task execution controls are present in that branch. PR #2 is draft, stacked on `v46-verification-progress`, and not deployed.
- [x] Compared Dropbox Phase 2.40B with PR #2's current source. The newer branch has journal/outbox and some manual reorg checks, but lacks Phase 2.40B's exact verified satoshis, historical receiving address, canonical/observed fingerprints, independent reconciliation lifecycle, pending-since evidence and PostgreSQL reconciliation lease.
- [x] Created stacked PR #55, `Phase 2.40B: add Bitcoin reconciliation lifecycle persistence`, based on PR #2. It adds the typed fields, schema/migration `0018`, all three ledger persistence mappings, pure evidence policy and six tests, plus a port plan. PR #55 is draft and intentionally not mergeable until its parent integration chain is resolved.
- [x] Ran the six new pure policy tests locally under Node.js 22.16.0: 6 passed, 0 failed.
- [ ] GitHub CI for PR #55 is not yet verified: run #47580938992 failed before runner allocation, returned no steps and has no logs. Do not interpret this as a source/test failure or as a known quota cause.
- [ ] Complete PostgreSQL integration tests for workspace/ledger lifecycle persistence and rollback.
- [ ] Port the Phase 2.40B chain evidence collector and conservative lifecycle state machine into a dedicated service adapted to current journal/outbox and emergency-stop controls.
- [ ] Add owner-only scheduled worker with PostgreSQL lease; do not enumerate every database UID.
- [ ] Reconcile PR #2 and PR #55 into the official release line only through the source-provenance process; do not force-merge the unrelated histories.

**Conflict resolution:** Phase 2.40B contains an earlier 24-hour grace-period note, but its later Phase 2.39 safety note states that disappearance/timeout alone must not cause automatic reversal. The later, more conservative rule is adopted. Provider uncertainty and missing historical proof remain evidence-only/manual-review states.


## 14. Initial settlement evidence integration — 2026-12-05

- [x] Updated incoming Bitcoin payment validation to return the exact receiving address alongside exact integer satoshis.
- [x] Payments whose outputs are split across multiple configured receiving addresses are rejected until a multi-address canonical proof model is designed; no ambiguous single-address evidence is stored.
- [x] Initial on-chain settlement recording now stores exact verified satoshis, the historical receiving address, canonical SHA-256 evidence fingerprint, observed fingerprint and structured `verified_finalized` evidence.
- [x] Expanded local pure test verification to 12 tests: six reconciliation policy tests plus six incoming settlement proof tests; 12 passed, 0 failed on Node.js 22.16.0.
- [x] Updated the Phase 2.40B port plan to preserve current double-entry journal identity. The old archive clears/replaces block fields in pending/reorg states; that behavior must not be copied because the current journal idempotency identity depends on `journalCycle` and `verifiedBlockHash`.
- [ ] GitHub full CI and PostgreSQL integration remain pending because the latest runs fail before runner allocation and provide no step logs.
- [ ] Implement the scheduled reconciliation service and journal-safe lifecycle transitions, then add PostgreSQL integration and concurrency tests.


## 15. Journal-safe Phase 2.40B proof integration — 2026-12-05

- [x] Added the initial settlement evidence capture to the current canonical branch: exact output satoshis, historical single receiving address, canonical fingerprint, observed fingerprint and structured finalized evidence.
- [x] Added explicit rejection for payments split across multiple configured receiving addresses until a multi-address proof model exists.
- [x] Added three journal-identity regression tests: pending observations preserve original identity; reorg reversal targets the exact original generation; reconfirmation after reversal creates a new journal cycle.
- [x] Combined local pure-test result: 15 passed, 0 failed on Node.js 22.16.0.
- [x] Updated PR #55 description and port plan with the key compatibility rule: preserve `verifiedBlockHash`/journal generation through pending/reorg states; use observed evidence separately; do not duplicate journal credits on re-mining.
- [ ] GitHub Actions run #47581355307 and parallel attempts failed before job steps/runner allocation; no logs were available. CI and PostgreSQL migration/integration remain unverified.
- [ ] Next code step: implement the reconciliation evidence collector as a dedicated service with injected chain client and deterministic transition tests; only then wire the owner-scoped lease/worker and shared stop.


## 15. Conservative Bitcoin lifecycle decision layer — 2026-12-05

- [x] Added `src/lib/bitcoinReconciliationLifecycle.ts`, a pure decision layer; it does not write to PostgreSQL, change balances, or post/reverse journal entries.
- [x] Added explicit decisions for provider outage (preserve existing state), temporary disappearance/unconfirmation (mark chain lifecycle pending only), exact-output mismatch (flag for separate reversal preflight), fully evidenced finalized/re-mined output, and reconfirmation after a previously completed reversal (increment next journal cycle).
- [x] Added 12 focused lifecycle test cases and included the suite in the `package.json` release test command.
- [x] Updated the Phase 2.40B port plan and PR #55 description to distinguish implemented pure decisions from the not-yet-built live collector/worker.
- [ ] The 12 new lifecycle tests have not yet run. GitHub Actions run #47581519751 failed before producing job-step logs; no source-test result can be inferred.
- [ ] Implement the live chain evidence collector and apply decisions through owner-scoped atomic workspace/ledger persistence, shared emergency stop and wallet journal outbox.
- [ ] Add PostgreSQL integration tests for lifecycle state/ledger consistency, stale evidence, concurrency and rollback.
- [ ] Implement and test owner-scoped PostgreSQL lease heartbeat/release and the scheduled worker.
- [ ] Keep PR #55 draft and unmerged until complete release verification and source-lineage integration are resolved.


## 16. Owner-scoped PostgreSQL reconciliation lease — 2026-12-05

- [x] Added `src/db/reconciliationLease.ts` with PostgreSQL-time lease acquisition, renewal/heartbeat and owner-scoped release.
- [x] Lease key is derived only from the configured `JERRY_OWNER_UID`; missing configuration returns no lease, so a scheduled sweep cannot silently fall back to enumerating all users.
- [x] Lease acquisition uses an atomic `INSERT ... ON CONFLICT ... WHERE expired OR same owner` to prevent concurrent instances from both acquiring the same live owner lease.
- [x] Renewal requires the same instance owner and an unexpired lease; a lost/expired lease cannot be renewed by the stale worker.
- [x] Added seven lease test cases and included them in the release test command.
- [ ] The seven lease tests have not yet been executed. They require the GitHub runner to become available.
- [ ] Add real PostgreSQL concurrency/expiry integration tests; fake-query tests do not prove database locking behavior.
- [ ] Build the owner-only scheduled worker only after the lifecycle service, shared stop integration, and PostgreSQL integration gates pass.


## 17. Reconciliation endpoint safety integration — 2026-12-06 (WAT)

- [x] Replaced the old `reconcile-tx` behavior that could mark a transaction `reorged` merely because it disappeared or its block changed.
- [x] The owner-requested endpoint now fetches transaction outputs, transaction status and chain tip, and validates the exact historical satoshi total at the original receiving address.
- [x] Added a separate exact-satoshi validator so reconciliation never converts stored satoshis back through a BTC floating-point amount.
- [x] Provider outages/inconsistent API responses return without durable state changes; a transaction missing from both Blockstream transaction endpoints moves only the chain evidence lifecycle to pending.
- [x] Temporary unconfirmation and exact-output mismatch preserve the original financial status, original verified block proof and journal generation. Exact-output mismatch is flagged for reversal review; this endpoint does not automatically reverse money.
- [x] Stale chain observations are rejected if transaction status, journal cycle, original block, exact amount/address or canonical/observed fingerprint changed during the external lookup.
- [x] Reconfirmation of a previously reorged transaction requires the original posted journal generation (all matching originals) to have a linked posted reversal and owner approval still approved before a new cycle can be created.
- [x] Confirmed transactions without a matching approved settlement record fail closed; journal dispatch is gated on owner approval.
- [x] Corrected exact satoshi storage to PostgreSQL `bigint` / Drizzle 64-bit bigint. A 32-bit SQL integer would overflow for valid Bitcoin satoshi amounts.
- [ ] Latest endpoint, route and bigint changes have not passed TypeScript/build/release verification. GitHub Actions still fails before producing step logs; run #47582248992 has no job-step evidence.
- [ ] Run all 14 lifecycle, seven lease and three new exact-satoshi tests, plus the complete release suite when a runner is available.
- [ ] Add real PostgreSQL integration tests for lease contention/expiry, journal reversal linkage, workspace/ledger consistency and rollback.
- [ ] Build the autonomous scheduled reconciliation worker only after the above gates pass. No scheduler has been enabled.


## 18. PostgreSQL lease and journal-reversal integration coverage — 2026-12-06 (WAT)

- [x] Added an opt-in disposable-PostgreSQL integration test for competing lease acquisition, expiry takeover, old-owner renewal failure and owner-safe release.
- [x] Extended the existing PostgreSQL journal integration test to verify that each confirmation generation is considered reversed only when its own posted reversal row references the original via `reversal_of`.
- [x] Added both integration suites to the standard release test command; they remain opt-in where the existing test database flag is required.
- [ ] Neither new PostgreSQL integration test has run yet. GitHub Actions jobs currently expose no steps or logs because runner execution has not started.
- [ ] The lifecycle/lease/route TypeScript checks and all release tests remain pending.


## 19. Production readiness migration gate — 2026-12-06 (WAT)

- [x] Re-audited the live PR #55 branch and confirmed its PostgreSQL lifecycle migration is `0018_bitcoin_reconciliation_lifecycle.sql`.
- [x] Found and fixed a readiness-gate gap: `/readyz` previously checked only migration 0017, which could report production readiness while the new 0018 reconciliation columns and lease table were absent.
- [x] Updated `server.ts` on PR #55 branch `reconcile/phase2-40b-lifecycle-persistence`; commit `26f9c7d18beed8606c38721575a715dce67820ff` now requires migration 0018 before returning ready.
- [ ] The change has not passed TypeScript, build, CI or PostgreSQL verification. Do not treat this as a production-ready deployment.
- [ ] Re-run readiness and migration integration tests when a working CI runner/database is available.


## 20. GitHub Actions artifact accumulation and duplicate Android trigger — 2026-12-06 (WAT)

- [x] Enumerated all 1,138 currently listed repository workflow artifacts across all 12 API pages: 10,796,367,052 bytes (10.05 GiB); all 1,138 were marked unexpired at inspection time.
- [x] Categorized the retained artifacts: 185 Android candidate bundles (4.90 GiB), 898 debug APK artifacts (4.65 GiB), and 55 release-archive inspection artifacts (0.51 GiB).
- [x] Found 922 artifacts associated with branch `reconcile/jerry-owner-only-auth` (4.92 GiB). The Android workflow had both a push trigger on that branch and a pull-request trigger, creating a duplicate-trigger path when the branch is also a PR head. This is a likely contributor to excess builds, not proof that it explains all historical artifacts or the current runner allocation failures.
- [x] Updated `.github/workflows/android-native.yml` on PR #55 so push verification runs on `main`, while pull-request verification remains enabled. Commit: `f1b1bd0d08555d9694ad49b190267eb1ab8616ae`.
- [x] Existing Android candidate upload retention is 14 days; no existing artifacts were deleted, and no workflow cleanup job was enabled.
- [ ] Repository-level Actions storage quota and billing usage endpoint could not be read through the available GitHub connection. The 10.05 GiB artifact inventory is strong evidence of storage pressure, but it does not by itself prove which account quota reached 100%.
- [ ] Check GitHub Settings → Billing & licensing → Usage for Actions storage/minutes to confirm the exact quota and whether runner execution is blocked by billing.
- [ ] Once the owner approves cleanup, preserve the newest required release candidates and delete only reviewed obsolete artifacts. Do not bulk-delete artifacts without owner review.
- [ ] Re-run the Android and CI workflows after confirming quota/runner availability; no new workflow run has yet verified the trigger change.


## 21. Owner-authorized GitHub Actions artifact cleanup — 2026-12-06 (WAT)

- [x] Owner explicitly authorized deletion of reviewed obsolete GitHub Actions artifacts.
- [x] Re-enumerated the repository's artifacts and isolated a narrow cleanup scope: old `jerry-debug-apk-*` artifacts from `reconcile/jerry-owner-only-auth`, created before 2026-11-28 UTC.
- [x] Identified 898 matching unexpired debug APK artifacts. Preserve the two newest matching debug APKs and any matching artifact for the branch's current HEAD; current inventory yields 896 deletion candidates.
- [x] Estimated reclaimable storage for this exact scope: 4,978,067,010 bytes (4.64 GiB).
- [x] Explicitly excluded all `jerry-android-candidates-*` bundles, release-archive inspection artifacts, all other branches, workflow runs, source code and repository branches.
- [x] Added guarded script `scripts/cleanup-reviewed-actions-artifacts.mjs` on PR #54. Commit: `fe24defaaeb734d2ab566ea703a7e4dec4b800c2`. It defaults to dry-run; applying requires `--apply`, the exact reviewed candidate count, and typing the matching DELETE confirmation. It rechecks the branch HEAD and inventory and verifies remaining artifacts after deletion.
- [ ] Actual deletion has NOT yet been executed. The connected GitHub integration supports artifact listing/download but does not expose the GitHub Actions artifact DELETE operation. No artifact has been deleted by this assistant.
- [ ] Run the guarded script from the authenticated Termux repository checkout to execute the owner-authorized cleanup; inspect the dry-run output first and confirm it reports 896 candidates before applying.
- [ ] After cleanup, recheck GitHub Actions storage usage and rerun CI/Android verification. Do not claim storage quota recovery until GitHub confirms the new usage figure.


## 22. Android delivery and CI runner reassessment — 2026-12-06 (WAT)

- [x] Rechecked the open pull-request dependency chain. PR #54 is based on `main`; PR #49 is based on `feature/digital-dominance-oauth-state`; PR #52 is based on `feature/android-keystore-device-signing-v2`; PR #55 is based on `reconcile/jerry-owner-only-auth`. A green/mergeable status on a child branch does not mean it is ready for `main`.
- [x] PR #49 currently reports `mergeable=false`; do not merge or retarget it blindly. Resolve its base/dependency conflict first.
- [x] PR #52 contains a native Android shell, Android Keystore AES-GCM emergency-stop persistence, a separate synchronous stop latch, native STOP/RESUME UI, WebView network blocking, and JVM/instrumentation tests. This is an implementation foundation, not proof of a physical-device installation or end-to-end stop coverage.
- [x] Inspected the Android call services on PR #52: both remain observation/pass-through placeholders and do not answer, reject, disconnect or control calls. This is consistent with the current safety boundary.
- [ ] Emergency-stop acceptance must include process restart, encrypted-record corruption, latch-write failure, interrupted release, and a documented recovery path. The local preference latch alone cannot prove persistence after app-data clearing/reinstallation; the owner recovery model must be designed and tested before claiming reset-resistant stop protection.
- [ ] Confirm every future native execution adapter checks the shared emergency-stop controller immediately before dispatch. Current call services are non-executing placeholders; this does not prove future adapters are gated.
- [ ] PR #52 remains draft and unmerged; do not treat its native emergency-stop work as part of the official app release.
- [x] Inspected the latest PR #54 workflow runs #47592932724, #47592932716 and #47592928027. Each job ended in approximately 2–3 seconds and returned an empty `steps` array. No Bash validation, dependency install, build or test command ran.
- [x] Confirmed the same zero-step runner-start pattern on prior Android and PR #55 jobs, including run #47063301266 and run #47063301191. These results are infrastructure/job-start failures, not source-code test outcomes.
- [ ] Exact GitHub Actions account quota/billing cause remains unverified. Do not infer that artifact cleanup restored runner allocation or that storage quota is the cause of the zero-step failures.
- [ ] Resume CI verification only when a workflow job actually starts and exposes named steps/logs. The first meaningful gate is shell validation + 4/4 source smoke; next is exact ZIP install/lint/build/full tests; then Android API 29 instrumentation and MainActivity launch.
- [ ] Physical Android 10 installation, first launch, sign-in, persistence, network-loss behavior and native emergency-stop operation remain unverified.
- [ ] Keep PR #54 open and unmerged until its CI checks can execute; keep PR #49, #52 and #55 on their dependency branches until lineage and verification gates are resolved.

**Current continuation point:** Termux's dependency-free source smoke remains the only fresh physical-phone execution proof. The native Android code exists in feature branches, but no current Android APK build/install or emulator test is verified. Do not mark Android delivery complete.


## 23. Native emergency-stop missing-record fail-closed correction — 2026-12-06 (WAT)

- [x] Re-read the actual PR #52 Android Keystore emergency-stop store and its instrumentation tests.
- [x] Found a fail-open edge case: when both app-private preference records were absent, `read()` returned `null` even if the Android Keystore key for a previously provisioned stop record still existed. The controller interpreted `null` as a clean RUNNING first launch.
- [x] Corrected `EncryptedEmergencyStopStore.read()` on PR #52 branch `feature/android-independent-emergency-stop`: if the encrypted record is missing while the configured Keystore alias exists, it now throws and the controller locks execution. A fresh installation with neither record nor key can initialize.
- [x] Added Android instrumentation coverage for missing-record/retained-key fail-closed behavior and fresh-install initialization.
- [x] Updated `android-native/EMERGENCY_STOP.md` to state the remaining limit: uninstall/reinstall or device reset may remove both local preferences and the Keystore key. Local-only storage cannot guarantee emergency-stop continuity across those events. Server-side owner stop/revocation and device re-enrolment gates remain mandatory before cloud/autonomous execution.
- [x] Recorded the code and test changes in PR #52 with commits `c8ed25308c01f851ca9857787ca48b35129e4feb`, `23e82721dafeadb90f3b8472238cc7b0aa9ea2ba`, and `c038ce3b2635eba3a23c691b8deae0f132ad2b83`.
- [ ] The new Android instrumentation tests have not executed. Runs #47593859827, #47593859799, #47593855556 and #47593848150 again failed before exposing any job steps/logs. No compile, test, APK or emulator result can be inferred.
- [ ] PR #52 remains draft and unmerged; its base is `feature/android-keystore-device-signing-v2`. No change was made to `main` or production.
- [ ] This local correction does not solve uninstall/reinstall rollback. Before enabling cloud or autonomous execution, implement server-side owner stop/revocation state, short-lived device-bound execution leases, dequeue and pre-side-effect rechecks, and fail-closed device re-enrolment.

**Current continuation point:** native emergency-stop state now fails closed when a provisioned Keystore key survives but its encrypted record disappears. This is a code-level correction only; build and Android instrumentation remain unverified because GitHub jobs are not executing steps.


## 23. Native Android 10 compatibility and source-line dependency map — 2026-12-06 (WAT)

- [x] Confirmed the native Android feature branch `feature/android-independent-emergency-stop` is based on `feature/android-keystore-device-signing-v2`; its PR #52 comparison is 26 commits ahead and 0 behind that declared base.
- [x] Confirmed the Android API 29 instrumentation branch `fix/android-api29-instrumentation-isolation` is based on `feature/digital-dominance-oauth-state`; its PR #49 comparison is 10 commits ahead and 4 behind its declared base. It is diverged and GitHub reports PR #49 as not mergeable. Resolve this stack conflict before integration.
- [x] Confirmed the Phase 2.40B reconciliation branch `reconcile/phase2-40b-lifecycle-persistence` is based on `reconcile/jerry-owner-only-auth`; its PR #55 comparison is 55 commits ahead and 0 behind that declared base.
- [x] Confirmed `main` has no common Git ancestor with `v46-verification-progress`, `feature/digital-dominance-oauth-state`, `feature/android-keystore-device-signing-v2`, or `reconcile/jerry-owner-only-auth`. GitHub compare returns the explicit “No common ancestor” response. Do not merge these source-tree PRs directly into the archive-holder `main` line or force unrelated histories together.
- [x] Reconfirmed `v46-verification-progress` is the canonical full-source working line recorded in the source-lineage plan. The feature branches are descendants of that source lineage; integration must preserve that canonical history and reconcile the archive-holder line separately.
- [x] Inspected native Android Gradle configuration on PR #52: Android Gradle Plugin 8.7.3, Kotlin 2.0.21, Gradle 8.9 workflow, compile SDK 35, target SDK 35, min SDK 29, Java/Kotlin target 17. **minSdk 29 includes Android 10/API 29**, so the declared native app minimum is compatible with the user's Android 10 version; actual device behavior still requires install/launch testing.
- [x] Confirmed the native manifest has a launcher Activity, INTERNET and RECORD_AUDIO permissions, cleartext traffic disabled, and `allowBackup=false`. It also declares call-screening/in-call service stubs; their current implementations remain pass-through/observation-only and do not control calls.
- [x] Reviewed the native emergency-stop design document. It explicitly acknowledges that app uninstall/reinstall or device reset can remove local app data and Keystore keys; a local-only latch is not an anti-uninstall guarantee. It also explicitly blocks autonomous/cloud execution until a server-side owner stop/revocation registry, short-lived device-authorized execution leases, dequeue/pre-side-effect checks and reconnect synchronization exist.
- [x] Confirmed the native command idempotency ledger is currently in-memory and is not a durable production queue; the bridge policy test is not evidence of a production worker being wired to the stop controller.
- [ ] Implement and test the server-side owner stop/revocation registry and device re-enrolment/recovery policy before enabling cloud autonomy.
- [ ] Wire every actual native/cloud execution adapter to re-check the shared stop/revocation policy immediately before dispatch and each external side effect; test stop races and in-flight operation semantics.
- [ ] Complete Android API 29 emulator instrumentation on the correctly reconciled source branch, including WebView UI render and emergency-stop persistence tests.
- [ ] Build APK from the reconciled full-source branch, verify SHA-256/signature provenance, then install and test on the physical Android 10 device. No current APK install or first-launch result is claimed.
- [ ] Create a reviewed integration plan/PR rooted in `v46-verification-progress` for source-tree features; separately preserve PR #54's archive-holder/Termux tooling and port it into the canonical source line only after file/hash provenance review. Do not use force pushes or unrelated-history merges.

**Current continuation point:** Android 10 is supported by the native project's declared `minSdk=29`, but the app remains unbuilt/uninstalled in the current session. The source-tree PR dependency chain is identified; PR #49 needs conflict reconciliation, PR #52 needs server-side stop/revocation before autonomy, and PR #55 remains dependent on owner-auth. The archive-holder `main` line is not the correct integration root for those source-tree branches.


## 24. Cross-platform emergency-stop integration audit — 2026-12-06 (WAT)

- [x] Inspected the existing owner-auth backend implementation on `reconcile/jerry-owner-only-auth`; a server-side shared stop foundation already exists. This corrects the earlier broad wording that could be read as saying the server-side registry itself was entirely missing.
- [x] Confirmed PostgreSQL table `jerry_execution_control` is the canonical cross-instance stop state, with a monotonically increasing epoch and a separate audit table. `updateSharedExecutionControl` locks and updates the singleton row transactionally and records each state transition.
- [x] Confirmed `acquireSharedExecutionLease` holds a PostgreSQL `FOR SHARE` lock while protected work runs; owner stop takes `FOR UPDATE`, preventing stop from committing while an admitted request still holds that lease. Result delivery checks the observed epoch and rejects stale output.
- [x] Confirmed authenticated backend routes `GET/POST /api/security/emergency-stop` read and update the shared state, require a meaningful reason, require the exact `RESUME_JERRY_EXECUTION` confirmation for resume, and cannot clear the independent `JERRY_EMERGENCY_STOP=1` hard stop.
- [x] Confirmed backend guarded routes fail closed if shared execution control cannot be read; cross-instance synchronization mirrors strictly newer epochs into the local security store and process cancellation registry.
- [x] **Critical integration gap found:** the native Android STOP button currently engages only the local encrypted Keystore-backed controller, blocks WebView remote resource requests/navigation, and stops the current WebView load. The inspected `MainActivity` does not call the backend emergency-stop endpoint and does not persist/replay a pending stop event when connectivity returns.
- [x] Added this finding to PR #52 for implementation planning. No merge or security-boundary change was made.
- [ ] Implement an authenticated native-to-server stop bridge. The local device stop must engage first; then send the owner-authenticated stop request when online. If offline, persist a pending stop intent and retry safely on reconnection without ever releasing local stop automatically.
- [ ] Bind the sync request to the authenticated owner identity and device registration; reject stale/replayed epochs and prevent any device from resuming the server stop without explicit owner confirmation.
- [ ] Add integration tests for online stop, offline stop then reconnect, process death/restart, token expiry/refresh, duplicate delivery/idempotency, stale epoch, server outage, stop/resume ordering, and app reinstall/device re-enrolment.
- [ ] Ensure server-side stop state is rechecked at dequeue and immediately before each external side effect; a transaction-scoped request lease alone is not a substitute for a short-lived device-authorized execution lease for autonomous background workers.
- [ ] Keep autonomous cloud execution disabled until native-to-server synchronization and worker-side pre-side-effect checks are verified end to end.

**Updated continuation point:** Jerry already has a shared backend emergency-stop foundation on the owner-auth source branch, and a local native emergency-stop foundation on the Android branch. The missing link is their authenticated, durable, offline-tolerant synchronization. This is now the next P0 Android/security integration target.



## 25. Android owner-device security dependency chain and fresh CI evidence — 2026-12-06 (WAT)

- [x] Re-traced the complete native owner-device security stack from live GitHub PR metadata. PR #52 (local native emergency stop) is stacked on PR #14 (Android Keystore signing); PR #14 is stacked on PR #12 (single-use approval challenge persistence); PR #12 is stacked on PR #11 (cryptographic device approval signing proofs); PR #11 is stacked on PR #10 (owner-scoped device enrollment registry); PR #10 is stacked on PR #9 (device-bound encrypted memory key envelopes).
- [x] Confirmed each of PRs #9, #10, #11, #12, #14 and #52 remains open and draft. GitHub currently reports the immediate parent/child comparisons as mergeable, but this does not make any child independently mergeable into `main`; their declared base branches and owner-auth/security prerequisites must be preserved.
- [x] Confirmed PR #15 (ciphertext-only memory records) is a separate sibling feature stacked on PR #14, not a prerequisite parent of PR #52.
- [x] Reviewed the current native stop controller, encrypted store, instrumentation tests and MainActivity bridge on PR #52. The local controller fails closed on unreadable state and failed persistence; encrypted stop state uses AES-GCM/Android Keystore, with the separate latch written before the encrypted stop record and cleared only after a persisted RUNNING record.
- [x] Confirmed the new instrumentation test covers a missing encrypted record while its Keystore alias remains, and a fresh install with neither record nor alias. The tests are present in source but remain unexecuted.
- [x] Rechecked the latest CI attempts for PR #54 and PR #52. Runs #47593982237, #47593982224, #47593869305 and #47593869276 all have a job object but `steps=null`; GitHub job-log retrieval returns BlobNotFound. No runner command, checkout, dependency installation, build, test, APK assembly or emulator command is evidenced by these runs.
- [x] Distinguished the current failure evidence from the earlier artifact-upload quota incident. These latest failures are before any visible job step; their exact cause is not exposed by the available GitHub job/log endpoints. No claim is made that quota, billing, runner allocation or repository settings are the cause.
- [ ] Resolve the Android security stack in dependency order on its existing source lineage, without merging a child directly to `main` or force-merging unrelated histories.
- [ ] Implement authenticated native-to-server emergency-stop synchronization and offline durable retry, then test owner/device binding, duplicate delivery, stale epoch and stop/resume races against the existing shared backend control.
- [ ] Obtain a runner-backed CI attempt with actual named steps/logs. Only then treat source checks, Gradle build, instrumentation and Android 10 emulator results as verified.
- [ ] Build and install the verified APK on the physical Android 10 device, then record first-launch and STOP/RESUME behavior. No physical-device install is claimed.

**Current continuation point:** the Android stop feature is the leaf of a six-PR security stack (#9 → #10 → #11 → #12 → #14 → #52). The native local stop implementation is present, but the full stack is draft, CI is still failing before steps, and native-to-server stop synchronization remains the next P0 integration target. No merge, deployment, permission expansion or production execution was performed.


## 26. Native emergency-stop synchronization bridge — implementation committed, verification blocked — 2026-12-06 (WAT)

- [x] Implemented the native-to-web synchronization trigger on PR #52. Native STOP still engages the local Keystore-backed controller first, then persists a pending server-stop intent, reason and native-generated request UUID in app-private preferences.
- [x] Added a trusted-main-frame event bridge into the existing React/Firebase session. The browser session uses the current Firebase user to call the existing owner-authenticated `POST /api/security/emergency-stop`; bearer tokens are not persisted in native preferences or copied into native logs.
- [x] Added retry triggers on Android network availability and WebView page completion. Failed/offline requests retain the durable pending marker; successful server responses are acknowledged back to native code and clear only the matching pending UUID.
- [x] Added UUID correlation checks for stop and resume acknowledgements. A stale acknowledgement cannot clear a newer pending stop or complete a different resume attempt.
- [x] Changed native RESUME semantics: the explicit owner confirmation now initiates the authenticated server resume first; the local emergency-stop latch is released only after the corresponding success acknowledgement. Offline, unauthenticated or rejected resume requests leave the phone stopped.
- [x] Added `ACCESS_NETWORK_STATE` permission and documented the bridge, retry limitations and security boundaries in `android-native/EMERGENCY_STOP.md`.
- [x] Added a best-effort immediate server-stop attempt even if persisting the pending-sync metadata fails. The local controller remains STOPPED/LOCKED; durable retry cannot be claimed if that metadata write fails.
- [ ] Android WorkManager/background retry is not implemented. Retry currently occurs while the app process is alive (network callback/page load) or on next app launch. Cloud autonomy remains disabled.
- [ ] No TypeScript, Gradle, instrumentation, API 29 emulator or physical Android 10 test has passed for these changes. Latest CI runs #47594785697 (Android) and #47594785693 (CI) again expose `steps=null`; no build/test commands are evidenced.
- [ ] Review whether native acknowledgements should be verified by a native-owned HTTPS client rather than the trusted bundled WebView bridge before treating the local release path as a hardened production boundary. Backend Firebase owner authentication remains authoritative, but the current local bridge is not a hardware-backed attestation mechanism.
- [ ] Add tests for online STOP, offline STOP + reconnect, token refresh/expiry, app process death/restart, repeated stop delivery, stale acknowledgement, server outage, explicit online RESUME, and interrupted resume persistence.

**Current continuation point:** native STOP now has a durable, authenticated, retryable-in-app path to Jerry's existing shared backend stop endpoint; native RESUME waits for the matching server response before releasing the local latch. This is implementation committed on the existing PR #52 branch only. Background retry, end-to-end tests, CI runner execution, APK build and physical Android 10 verification remain outstanding.

## 27. Stop-time network allowlist correction and focused tests — 2026-12-06 (WAT)

- [x] During review, caught an integration blocker before claiming completion: the existing native WebView interceptor returned HTTP 503 for every non-local request while STOPPED, which would also block the very Firebase-authenticated stop-sync POST.
- [x] Corrected the interceptor to retain the default deny behavior while allowing exactly one exception: HTTPS POST to `/api/security/emergency-stop` on the exact configured backend origin. Other hosts, lookalike hosts, methods, paths, ports, HTTP URLs, query strings, fragments and user-info are rejected.
- [x] Added Gradle `BuildConfig.BACKEND_ORIGIN`, validated as a clean HTTPS origin, and passed `JERRY_BACKEND_ORIGIN` into the native Gradle build workflow so the WebView exception and Vite API client use the same configured origin. Empty/placeholder configuration does not authorize a live backend request.
- [x] Added pure Kotlin allowlist policy and `EmergencyStopSyncUrlPolicyTest` with coverage for the endpoint, host lookalikes, wrong method/path, HTTP, query/fragment/user-info and port mismatch.
- [x] Updated the emergency-stop design document to explain the single endpoint exception and the fact that tests remain source-only until CI runs.
- [ ] The Android Native Verification run #47594935111 and Jerry CI run #47594935033 for the code/workflow commit still failed before any job steps (`steps=null`). The new Kotlin tests have not executed; Gradle configuration has not been parsed by a runner.
- [ ] End-to-end test the exact built APK with the configured backend origin to prove STOP can post the one allowed endpoint while all other remote requests stay blocked. Verify Firebase owner auth, offline retry, and owner-confirmed server/local RESUME ordering.

**Current continuation point:** native stop synchronization now has a narrowly scoped WebView network exception for the owner-authenticated stop endpoint, rather than accidentally blocking its own synchronization request. This is a code-level correction with focused unit tests added but not run. No APK build, emulator, or physical Android 10 verification is claimed.

## 28. Hardened stop sync: native-owned HTTPS request and WebView deny-all retained — 2026-12-06 (WAT)

- [x] A second security review identified that relying on a WebView-side success acknowledgement to release the native stop would trust a JavaScript message rather than a native-observed backend response. Replaced that path before verification.
- [x] React/Firebase now obtains a freshly refreshed Firebase ID token and passes it through the trusted main-frame WebMessage bridge to native code. The ID token is held only in memory and is never persisted or logged.
- [x] Native Android now sends the authenticated HTTPS request directly to the exact Gradle-validated `BuildConfig.BACKEND_ORIGIN/api/security/emergency-stop`, with redirects disabled and connect/read timeouts. Native code parses the server response and checks `sharedControl.stopped` plus `executionBlocked` before treating STOP or RESUME as confirmed.
- [x] Restored the WebView's strict deny-all behavior for every non-local request while STOPPED. The server stop call is no longer a WebView network exception; it is a narrowly constructed native HTTPS request validated by `EmergencyStopSyncUrlPolicy`.
- [x] Native STOP pending markers are cleared only after the native HTTP client confirms the shared backend is stopped and blocked. Native RESUME releases the local latch only after the native HTTP client confirms shared backend recovery. If local release persistence fails after remote resume, the controller fails closed and attempts to re-engage the shared stop.
- [x] The native bridge accepts Firebase tokens only when the request UUID matches the currently pending native STOP or owner-confirmed RESUME operation. Stale or unsolicited requests cannot complete another transition.
- [x] Retained the exact-origin endpoint URL policy and its five focused Kotlin unit tests. Gradle CI has not executed them.
- [ ] Review native HTTP failure/timeout behavior and run online/offline STOP, auth expiry, duplicate request, stale UUID, server resume, local release failure and process restart tests on API 29.
- [ ] Add an explicit owner-facing retry status if native sync remains pending; current toast is transient and the persisted marker is the durable local indicator.
- [ ] Android WorkManager background execution is still absent. Sync retries on network availability, WebView load and next app launch; no guaranteed remote stop delivery exists if the process is killed while offline.
- [ ] Latest Android run #47595165841 and Jerry CI run #47595165886 for commit `b3e83533c9e0f4c86361689c8b63cf4f44db5aa0` again have `steps=null`. No Gradle compile, Kotlin unit test, APK build, emulator, or TypeScript result is available.

**Current continuation point:** the native app now owns the HTTPS request and validates the backend's actual shared-stop response; WebView remote requests remain fully blocked while stopped. Source changes and focused tests are committed to draft PR #52 only. Runtime verification remains blocked by GitHub jobs failing before steps.

## 29. Native stop retry lifecycle and owner-visible pending state — 2026-12-06 (WAT)

- [x] Added bounded in-process exponential retry for native server-stop synchronization (5 seconds, doubling to a 5-minute ceiling) after backend/network/auth failures while the Activity process remains alive.
- [x] Retry scheduling now also works when the pending-sync metadata write fails but the current process still holds the stop request ID/reason in memory; immediate server stop is attempted and retry continues best-effort.
- [x] Added native button status `STOPPED • SYNCING` and an accessibility description while shared server confirmation is pending.
- [x] Prevented owner RESUME from being offered while the shared server stop is still pending, avoiding stop/resume ordering races.
- [x] Pending retry callbacks are removed when the Activity is destroyed. Durable preferences replay the pending stop on next app launch; there is still no WorkManager guarantee while the app process is dead/offline.
- [x] Stop marker cleanup is itself checked. If SharedPreferences cannot commit the clear after backend confirmation, the marker remains active and a duplicate idempotent stop request retries cleanup.
- [x] Hardened server response validation: missing or non-boolean `sharedControl.stopped` / `executionBlocked` fields cannot be interpreted as successful STOP confirmation.
- [ ] The latest Android Native Verification run #47595346644 for commit `4fefb803c40756c6cdcb9a2917de86369258ae57` failed before exposing steps (`steps=null`). No Kotlin compile/unit test, Gradle build, APK, emulator or physical-device verification has occurred.

**Current continuation point:** local STOP now remains visibly pending and cannot be resumed until the native HTTPS client confirms the shared server stop. Retry is bounded while the app process is alive, with persistent replay on next launch; background execution and end-to-end verification remain outstanding.

## 30. Retry recovery for legacy/missing request metadata — 2026-12-06 (WAT)

- [x] Hardened pending-stop replay when an older pending marker exists without a request UUID. Native code now generates and retains an in-memory request ID/reason and still makes an immediate bridge attempt if the preference write for the ID fails.
- [x] The bounded retry loop can continue using the in-memory request ID/reason while the Activity process remains alive even if the metadata write fails; durable replay across process death still depends on SharedPreferences commit success.
- [x] Latest Jerry CI run #47595429199 for commit `97ebfa09120b0b2843e1cb9542b0e6ce6c284155` again completed with job `verify` failing and `steps=null`. No build/test step ran.
- [ ] Native Android compile, Kotlin unit tests, Android 10 emulator and physical device install remain unverified. No production or cloud autonomy enablement.

**Current continuation point:** pending STOP synchronization has request-ID recovery for legacy records and a bounded retry path in the live process. The next gate is runner-backed Gradle/TypeScript verification; repeated no-step CI failures remain an infrastructure blocker, not evidence of source test failure.

## 31. Latest runner recheck after retry recovery — 2026-12-06 (WAT)

- [x] Confirmed PR #52 head is `97ebfa09120b0b2843e1cb9542b0e6ce6c284155`, still open/draft, based on `feature/android-keystore-device-signing-v2`; no merge performed.
- [x] Confirmed PR #54 head is `90909302eaefd77ed04c15401fc50f551503a007`, still open and non-draft, targeting `main`; it contains the permanent ledger updates only. No merge performed.
- [x] Latest Android Native Verification run #47595434900 and Jerry CI run #47595434905 for PR #52 head both terminate with `steps=null`; direct job-step retrieval returns an empty list and no logs URL is provided.
- [x] Latest PR #54 Termux Preflight run #47595480558 and Release Candidate Build Verification run #47595480552 also fail before steps. This remains consistent with the previously observed pre-step runner/job-start failure.
- [ ] Do not classify source changes as passed or failed by these runs. No checkout, install, TypeScript, Gradle, Kotlin test, APK, emulator or Termux execution occurred in these CI jobs.

**Current continuation point:** native stop-sync code and tests are committed but unverified. The immediate external blocker is GitHub Actions job execution; no further source changes can substitute for a real runner-backed build.

## 29. Native backend response policy tests and live branch reconciliation — 2026-12-06 (WAT)

- [x] Reconciled PR #52 against the actual GitHub branch ref and PR head. The live source-of-truth head is now `cb94f4033dc351687bdebf418c160f0866a7cec8`; PR #52 points to the same commit. Intermediate update commit SHAs were not all on the live branch; future work is verified against the branch ref after each write.
- [x] Confirmed the backend endpoint in `server.ts`: `POST /api/security/emergency-stop` requires Firebase authentication, validates `action`, 5–1000 character reason, and exact `RESUME_JERRY_EXECUTION` confirmation for resume. Its success payload contains `sharedControl.stopped` and `executionBlocked`, matching the native client's response contract.
- [x] Extracted strict native response acceptance into `EmergencyStopServerResponsePolicy.kt`. It accepts STOP only for 2xx + `sharedControl.stopped=true` + `executionBlocked=true`; RESUME only for 2xx + both false. Missing, malformed, contradictory and non-2xx responses fail closed.
- [x] Added `EmergencyStopServerResponsePolicyTest.kt` for confirmed STOP, confirmed RESUME, mismatches, absent Boolean fields, non-2xx and invalid actions. Updated `MainActivity.kt` to use the tested policy and documented the behavior in `android-native/EMERGENCY_STOP.md`.
- [ ] The new JVM tests have not run. The most recent Android/CI attempts still show failed jobs with `steps=null`; job-log retrieval returns a missing log blob. No Gradle, TypeScript, APK, emulator or device verification is claimed.
- [ ] The workflow's `JERRY_BACKEND_ORIGIN` currently falls back to `https://jerry-backend.invalid` when the repository variable is absent. This is intentionally non-routable and fails closed at runtime, but a real Cloudflare/backend HTTPS origin must be configured before a phone build can synchronize server STOP/RESUME.
- [ ] Retry is app-process based (network availability, page completion and bounded Handler retry), not guaranteed background work. WorkManager and process-death/offline integration tests remain outstanding.

**Current continuation point:** native STOP/RESUME uses a native-owned authenticated HTTPS request and only accepts explicit shared-control state from the backend. URL and response policies now have focused source tests, but neither has been executed. PR #52 remains draft/unmerged; no live deployment or physical Android 10 installation is claimed.

## 30. Latest Actions runner retry evidence — 2026-12-06 (WAT)

- [x] Re-ran the failed Android, CI, Termux preflight and release-build jobs using GitHub's failed-job retry operation. Retry requests were accepted.
- [ ] Retry attempts still fail before any workflow step is created. Latest job IDs `145913036491` (Android) and `145913050164` (CI) both report empty step arrays; their check-run output contains no title, summary or text, and the workflow job log download returns a missing blob. The Termux/release-build attempts show the same empty-step pattern.
- [x] Confirmed the workflow files request GitHub-hosted `ubuntu-22.04` / `ubuntu-latest` runners, not a self-hosted runner. The failure therefore is not explained by a missing local runner label.
- [ ] Exact account-level cause remains unverified. Current evidence is consistent with runner provisioning/account-level Actions availability failure, but does not prove a minutes quota, artifact storage quota, billing hold, concurrency cap or GitHub service incident. Do not attribute this to one of those causes without the GitHub billing/Actions usage screen or a meaningful runner-side error annotation.
- [ ] No TypeScript, Bun install, PostgreSQL integration, Gradle, Kotlin tests, APK, emulator, or Termux workflow commands ran in these attempts. Do not mark any code gate complete.

**Next external dependency:** obtain a successful GitHub-hosted runner allocation or the exact GitHub Actions account/billing error. Once a job exposes real steps, resume the normal verification sequence from dependency install and lock check; do not skip directly to APK/device claims.

## 31. Cloud emergency-stop lock contention review — 2026-12-06 (WAT)

- [x] Re-checked live PR #52 head from GitHub: `34775b290e1a4f92bbbfcf8d461393c50ed6b8c7`. Confirmed the native response policy, tests, native HTTPS client and retry logic are present on this actual branch tip.
- [x] Confirmed production auth pins Firebase identity to `JERRY_OWNER_UID`; production readiness fails closed when the owner UID is not configured. The emergency-stop endpoint uses this authentication boundary.
- [x] Confirmed `src/db/executionControl.ts` acquires `FOR SHARE` on the singleton execution-control row for a shared execution lease, while stop/resume updates require a row write lock.
- [!] Release-blocking latency finding: `generateDirectGeminiWithBudget()` holds `withSharedExecutionLease()` across the external Gemini network request. The owner STOP endpoint therefore waits for the provider request's shared row lock to release before the durable stop/epoch transition can commit. This preserves ordering but means cross-instance STOP is not promptly effective against a long-running provider request.
- [x] Recorded the finding and required remediation on PR #52 (comment ID `7449670011`): avoid holding the global stop-row lock across network calls; use short-lived admission checks plus durable epoch/device-bound execution fencing; check immediately before every side effect and before publishing/persisting results; add races proving STOP commits promptly and stale work cannot continue.
- [ ] No source change was made for this finding yet. The correct replacement design must preserve atomic stop/result ordering without serializing STOP behind long-running provider calls. Do not enable autonomous cloud execution until this is resolved and tested.
- [ ] CI remains unverified: hosted jobs have previously failed before steps/logs. No Android build, Kotlin tests, APK, emulator, or Android 10 physical-device verification is claimed.

**Current continuation point:** the next engineering task is redesigning the cloud execution lease/fencing protocol so an owner STOP can commit promptly while already-admitted work is cancelled or fenced from all later side effects. PR #52 remains draft and unmerged; PR #54 remains a documentation/preflight branch and is not merged.


## 32. Short-lived cloud execution dispatch fencing — 2026-12-06 (WAT)

- [x] Reconciled PR #52 live branch head before changes. Implemented a shared dispatch lease in src/db/executionControl.ts: begin the outbound request while holding the shared control-row lock, release/commit immediately after the request promise is created, and return the admission epoch plus an isCurrent() validator. Added an injectable DB connection for deterministic unit testing.
- [x] Refactored providerAdapters.ts so owner budget reservations remain protected by a short shared lease, while Google/OpenAI/Anthropic provider HTTP requests are dispatched under a short lease and their response bodies are awaited without holding the global STOP row lock. Responses are rejected if the shared stop is active or the admitted epoch has changed. Stale-epoch failures are terminal and cannot fall through to another provider.
- [x] Refactored the direct Gemini SDK helper used by opportunity/insight generation to use short budget reservation + short dispatch + lock-free response + shared epoch validation.
- [x] Refactored the remote isolated self-upgrade runner path to hold the lock only during request dispatch, then validate cancellation and the shared epoch before accepting its signed runner result.
- [x] Added tests for lock release before a pending response settles, reservation/dispatch ordering, and stale provider epoch rejection without fallback.
- [x] Updated android-native/EMERGENCY_STOP.md with the dispatch-fencing design and limitations.
- [!] Remaining lock contention exists in other bounded operations, including private object deletion and Bitcoin verification/reconciliation reads, which still hold shared leases over external calls. These paths need separate duration/cancellation review; do not claim global prompt STOP yet.
- [ ] Tests remain unexecuted. GitHub Actions hosted jobs have previously failed before steps/logs. No TypeScript, Node test suite, PostgreSQL integration, Gradle, APK, emulator, or Android 10 device verification is claimed.
- [ ] Durable queued-worker cancellation, device-bound short-lived execution leases, and pre-side-effect epoch fencing for future autonomous actions remain outstanding. Cloud autonomous execution stays disabled.

**Commits on PR #52 branch during this continuation:** 19a4b92 (dispatch helper), ec07633 (provider short lock), 955d10d/e45c929/eb4ea98 (test and connection injection), 20e0b75 (Anthropic dispatch path), 11c772f/b317cfd (post-response epoch validation), 26641e6/962a0de/8f717d9 (typing and stale fallback tests), 36679e3 (direct Gemini), 4c1cef1 (isolated runner), 61c8fdf (Android emergency-stop documentation). PR #52 remains draft and unmerged.


## 33. Verification attempt after cloud dispatch fencing — 2026-12-06 (WAT)

- [x] GitHub Actions automatically triggered for final PR #52 head `7b5ea52be71e6b700c599826dfe1c2d5d5ad640f`: Android Native Verification run `47597901910`, Jerry CI pull-request run `47597901863`, and Jerry CI push run `47597898013`.
- [ ] All three runs completed as failure before any step was created. Job IDs `145919109313`, `145919108914`, and `145919096559` each report `steps=null` and `logs_url=null`. No install, lint, Node tests, Gradle, Kotlin, APK or emulator command executed. This is not a source-code test failure and does not validate or invalidate the new implementation.
- [x] Final PR #52 remains open/draft/unmerged; current branch head is `7b5ea52be71e6b700c599826dfe1c2d5d5ad640f`.
- [ ] The new source tests and TypeScript compilation remain unverified until a GitHub-hosted runner actually starts steps or an equivalent controlled test runner is available.


## 34. Bitcoin read-only verification no longer holds the global STOP lock across network latency — 2026-12-06

- Reviewed remaining `withSharedExecutionLease` call sites in `server.ts`, distinguishing remote reads, durable financial mutations, security restore, and destructive object deletion.
- Updated `POST /api/wallet/verify-tx` on the emergency-stop feature branch:
  - External-service operation quota reservation remains protected by a short shared lease.
  - Blockstream transaction-status and chain-tip requests are dispatched under `dispatchWithSharedExecutionLease`.
  - The shared STOP-row lock is released immediately after dispatch; network response waiting and parsing happen outside the lock.
  - The handler checks the admitted execution epoch after responses and again before accepting the parsed verification result; a stop/epoch change returns HTTP 423 and no positive verification result.
  - No wallet balance, journal, settlement, or transfer state is mutated by this read-only endpoint.
- Current implementation commit: `28752e3b9145b7be68ef1da857101822e70d756a` on `feature/android-independent-emergency-stop`.
- Review decision: keep the lock across private object deletion for now because the external DELETE is an irreversible destructive side effect and must not race a newly committed STOP; redesign requires an explicit cancellation/compensation policy, not simply releasing the lock.
- Financial settlement and reconciliation routes still require a careful split between remote chain observation and short, epoch-checked transactional journal mutation. Do not weaken approval, idempotency, or journal-generation checks while doing this.
- Verification status: source change committed through GitHub API; no TypeScript build, unit tests, PostgreSQL integration, Android build, APK, or phone execution verified. GitHub Actions runner provisioning has previously failed before job steps; this commit has not yet been proven by CI.
- No PR merged, no production deployment, no live wallet operation, and no funds moved.


## 35. Bitcoin settlement, wallet sync and reconciliation dispatch fencing — 2026-12-06

- [x] Refactored the owner-submitted Bitcoin settlement route: workspace/address snapshot and external-service quota reservation remain inside a short shared lease; Blockstream transaction, status and tip requests are dispatched under `dispatchWithSharedExecutionLease` and awaited without holding the global STOP-row lock.
- [x] The settlement route validates the admitted epoch after network responses and again after parsing the chain-tip response. A stop/epoch change rejects the observation before it can create a pending settlement record.
- [x] The settlement record and approval are still persisted through the existing idempotent workspace command under a separate shared execution lease. The callback rechecks that an originally observed receiving address is still configured and rejects duplicate transaction hashes. Existing approval-required settlement semantics are unchanged.
- [x] Refactored BTC wallet sync: initial owner workspace/asset/address validation and quota reservation use a short lease; Coinbase spot-price and Blockstream address-balance requests are dispatched under the short dispatch lease and awaited lock-free.
- [x] Wallet sync checks the admitted epoch after response and parsing, then persists observations and reloads the authoritative journal BTC balance inside a separate shared lease. On-chain address balance remains evidence only; it never becomes spendable balance.
- [x] Added final-state concurrency checks to wallet sync: the BTC asset must still exist and remain BTC; if the request did not explicitly supply a replacement address, a concurrently changed saved address causes a retry error rather than a stale write.
- [x] Refactored Bitcoin transaction reconciliation: transaction/hash preflight and quota reservation use a short lease; Blockstream status/tip reads run outside the global lock; the admitted epoch is checked before the idempotent state/journal mutation lease.
- [x] Reconciliation still verifies the latest transaction hash inside the mutation callback, retains prior block proof on finality loss, and keeps journal reversal/re-credit rules and approval requirements intact.
- [x] Kept the private-object storage deletion critical section under the shared lease because the remote DELETE is irreversible. Releasing that lock without a cancellation/compensation policy could let an already-dispatched deletion race a newly committed STOP.
- [ ] These edits are source-level only. No TypeScript compilation, Node tests, PostgreSQL integration, Gradle, APK, emulator, or physical Android 10 test is claimed. GitHub Actions jobs have not yet provided a runner-backed result.
- [ ] Remaining release blockers: complete cloud queue cancellation/revocation and device-bound short-lived execution leases; prove prompt STOP and stale-work rejection with race tests; configure a real HTTPS backend origin before phone/server sync tests; restore a functioning CI runner.
- [x] PR #52 remains draft/open/unmerged. No deployment, live wallet operation, or funds movement.

**PR #52 implementation commits:** `2e76cd2` (settlement dispatch fencing), `7599c87` (wallet sync dispatch fencing), `8233210` (reconciliation dispatch fencing), `4172660` (wallet sync closure correction), `e224093` (stale-address concurrency guard). Current branch head at this ledger update: `e224093834cce0664d587bee7cc875e281e7b04e`.


## 36. Verification attempt for Bitcoin dispatch-fencing changes — 2026-12-06

- [x] GitHub Actions automatically triggered for PR #52 head `e224093834cce0664d587bee7cc875e281e7b04e`: push Jerry CI run `47600324022`, pull-request Jerry CI run `47600328737`, and Android Native Verification run `47600328739`.
- [ ] All three runs failed before any workflow step was created. Job IDs `145926798248`, `145926814119`, and `145926814416` expose `steps=null` and `logs_url=null`. No package install, TypeScript compilation, Node test, PostgreSQL integration, Gradle, Kotlin, APK, emulator, or Termux command ran.
- [x] The failure pattern is consistent with the previously observed hosted-runner provisioning problem, but still does not establish whether the account-level cause is Actions minutes, billing, concurrency, storage, or a GitHub service issue.
- [ ] No source-level verification is claimed. The new code remains uncompiled and untested.
- [x] PR #52 remains draft/open/unmerged at head `e224093834cce0664d587bee7cc875e281e7b04e`.


## 37. Private storage upload now participates in emergency-stop fencing — 2026-12-06

- [x] Reviewed all remaining `fetch()` sites in `server.ts` against shared execution leases. The private object upload route previously performed a remote PUT without a shared STOP admission/epoch check.
- [x] Updated `POST /api/storage/upload`: the S3-compatible PUT is dispatched under `dispatchWithSharedExecutionLease`, then awaited without holding the global STOP-row lock.
- [x] After the PUT succeeds, the handler records the object key for compensation and checks the admitted epoch. If STOP/epoch changes during the upload, it does not register metadata and attempts an idempotent cleanup DELETE.
- [x] Metadata registration is performed under a separate shared lease; metadata persistence and the success response are linearized inside that lease. The cleanup marker is cleared only after metadata is durable, preventing a post-commit release error from deleting an object whose metadata has already been committed.
- [x] Cancellation returns HTTP 423 after attempting compensation. Cleanup remains best-effort; if the storage provider is unavailable, an orphaned unregistered object may require later owner-reviewed cleanup.
- [x] Kept the private object deletion route's DELETE + metadata removal in one critical section. It remains intentionally serialized against STOP because the external DELETE is irreversible and there is no rollback for a successfully deleted object.
- [ ] No TypeScript compile, Node tests, storage integration test, PostgreSQL integration, Android build, APK, emulator or physical-device test has run. The latest GitHub Actions runs observed for head `e224093` still failed before steps; the later storage commits have no confirmed runner-backed result yet.
- [x] No PR merged, no deployment, no wallet operation, and no funds moved.

**PR #52 storage-fencing commits:** `cc68b5a` (dispatch/compensation), `07a25e0` (423 cancellation response), `36839ac` (linearized metadata response), `4a03385` (preserve committed object and avoid duplicate response). Current PR head at this ledger update: `4a0338535839461c75a2f7b9f7917b50d2115fbb`.


## 38. Runner availability check after storage upload fencing — 2026-12-06

- [x] Actions triggered for PR #52 head `4a0338535839461c75a2f7b9f7917b50d2115fbb`: push Jerry CI `47600472876`, pull-request Android Native Verification `47600476576`, and pull-request Jerry CI `47600476598`.
- [ ] All three failed before any job step was created. Job IDs `145927272339`, `145927283857`, and `145927283895` report `steps=null` and `logs_url=null`. No compilation, tests, Gradle, APK, emulator or Termux commands executed.
- [ ] This continues the runner-provisioning failure pattern; exact account-level cause remains unknown and is not attributed to a quota without evidence.
- [x] PR #52 remains open/draft/unmerged at head `4a0338535839461c75a2f7b9f7917b50d2115fbb`.

## 39. Provider response-body epoch race closed at source level — 2026-12-06

- [x] Continued review of the short-lived provider dispatch lease and identified a narrow race: the adapter checked the shared STOP epoch after receiving HTTP headers but before consuming/parsing the response body. A STOP could commit while a slow body was being read, after the first check.
- [x] Updated `src/lib/providerAdapters.ts` to recheck the shared execution epoch after response-body parsing and before accepting the provider payload.
- [x] Added a regression test in `src/lib/providerAdapters.test.ts` that makes the first epoch check pass and the second fail, proving a stop during body parsing rejects the stale result and does not fall back to another provider.
- [x] Source commit: `6442f1a8bfa1a4b1cf27da810d461227e88ea3f4`; regression-test commit: `025db7ba428cd173a2327f95b8333b2a9cec37e1` on PR #52 branch `feature/android-independent-emergency-stop`.
- [ ] The new test has not executed. No TypeScript compile, provider test suite, PostgreSQL integration, Android build, APK, emulator, or physical Android 10 test is claimed.
- [ ] CI runner provisioning remains unresolved: run `47600472876` and the paired Android/PR CI runs failed before job steps (`steps=null`, no logs). The exact account-level cause remains unknown.
- [x] PR #52 remains draft/open/unmerged; no production deployment, autonomous cloud execution, live wallet operation, or funds movement.

## 40. Verification attempt after provider response-body epoch fix — 2026-12-06

- [x] New PR #52 head is `025db7ba428cd173a2327f95b8333b2a9cec37e1`; PR remains draft/open/unmerged.
- [x] Pull-request Jerry Android Native Verification run `47601256700`, job `145929754755`, and Jerry CI run `47601256756`, job `145929786746`, both completed as failure before any step was created. Both report `steps=null` and `logs_url=null`.
- [x] The push-triggered Jerry CI run `47601252088` was cancelled by a subsequent push; its job `145929742037` then reported failure with no steps/logs.
- [ ] No provider regression test, TypeScript compilation, Node test suite, PostgreSQL integration, Gradle, Kotlin, APK, emulator, or Termux command ran in these jobs. This remains an infrastructure/runner provisioning failure pattern, not a code-test result.
- [ ] No claim is made that the epoch-race fix compiles or passes tests. A runner-backed verification remains required before merge or release.

## 41. Dispatch-lease test cleanup and remaining self-upgrade STOP contention — 2026-12-06

- [x] Reviewed the current PR #52 source after the latest dispatch-fencing and storage changes.
- [x] Removed one redundant duplicate test case named `dispatch lease releases the shared row lock before the provider response settles` from `src/db/executionControl.test.ts`. The retained test checks that dispatch begins under the lease, COMMIT and RELEASE happen while the provider promise remains pending, and completion can settle afterward. A separate test covers synchronous dispatch initiation failure and lease release.
- [x] Source commit removing the redundant duplicate test: `29039659b782188acbcbe627ea1b273157229406`.
- [!] Found a remaining STOP-latency issue in `POST /api/jerry/self-upgrades/:id/verify`: the route still wraps the complete `runIdempotentWorkspaceCommand` callback in `withSharedExecutionLease`, and that callback awaits `runIsolatedTestsWithStop`. Although the runner helper itself dispatches under a short lease, the outer route transaction continues holding the singleton STOP-row lock during the runner response. Therefore the earlier short-dispatch refactor does not yet make this route prompt-stop safe.
- [ ] Required follow-up: split self-upgrade verification into (1) short owner-scoped proposal/idempotency preflight, (2) isolated runner dispatch and wait outside the global row lock, and (3) short final persistence that revalidates the exact proposal version and shared execution epoch before recording the result. Preserve idempotency and do not mark verification passed from stale runner output.
- [ ] No compilation, tests, PostgreSQL integration, Android build, APK, emulator, or physical-device test has run. GitHub Actions runner provisioning remains unresolved; no source test is claimed to have passed.
- [x] PR #52 remains open/draft/unmerged. No deployment, autonomous execution enablement, wallet operation, or funds movement.

## 42. Verification attempt after test cleanup and ledger update — 2026-12-06

- [x] Latest workflow runs were checked after commits `29039659b782188acbcbe627ea1b273157229406` and `b87fd2d5fec2513f5f63c9aa69eacbdcd177707c`.
- [ ] For PR #52 head `29039659b782188acbcbe627ea1b273157229406`, Jerry CI push run `47601733082`, Jerry CI pull-request run `47601738158`, and Android Native Verification run `47601738131` all failed before any job step was created. Job IDs `145931255774`, `145931273307`, and `145931273387` report `steps=null` and `logs_url=null`.
- [ ] For PR #54 ledger head `b87fd2d5fec2513f5f63c9aa69eacbdcd177707c`, Termux Preflight Script Check run `47601772149` and Release Candidate Build Verification run `47601772148` also failed before steps. Job IDs `145931379404` and `145931379218` report `steps=null` and `logs_url=null`.
- [ ] No workflow command ran: no shell validation, package install, TypeScript compilation, Node tests, release build, Gradle, Kotlin, APK assembly, emulator, or Termux checks.
- [ ] The repeated zero-step failure remains an infrastructure/runner provisioning blocker; the exact account-level cause is not established. No quota or billing explanation is asserted without usage evidence.
- [x] PR #52 remains draft/open/unmerged. PR #54 remains open/unmerged. No deployment or external operation was performed.

## 43. Self-upgrade verification no longer holds the global STOP lock across remote tests — 2026-12-06

- [x] Refactored `POST /api/jerry/self-upgrades/:id/verify` on PR #52 into three phases.
- [x] Phase 1 takes a short shared execution lease, reads the owner workspace and exact persisted proposal, and captures the lease epoch.
- [x] Phase 2 runs the isolated verifier outside the singleton execution-control row lock. The runner helper still dispatches under a short lease and rejects a result if its own dispatch epoch becomes stale.
- [x] Phase 3 reacquires a short shared lease and persists through the existing idempotent workspace command only if the shared epoch still matches the preflight epoch and a SHA-256 fingerprint of the proposal's security-relevant fields remains unchanged.
- [x] A stop/resume epoch change rejects stale test results; proposal edits, approval changes or concurrent verification state changes reject overwrite with a conflict. Idempotent persistence remains owner-scoped and transactionally serialized.
- [x] Source commit: `b2943a3d36c5ba6139ffe105177db3ee00564294`.
- [ ] No route integration test, TypeScript compilation, unit test, PostgreSQL test, Android build, APK, emulator or phone verification has run.
- [ ] Latest CI run `47602055282` (job `145932276233`) and Android run `47602055283` (job `145932276121`) failed before any steps; both report `steps=null` and `logs_url=null`. No test command ran.
- [x] PR #52 remains draft/open/unmerged; no deployment or autonomous execution was enabled.

## 44. Follow-up source review after STOP-safe self-upgrade refactor — 2026-12-06

- [x] Re-read the updated self-upgrade route and confirmed the only remote isolated test call now occurs between the short preflight and final persistence leases, not inside either lease.
- [x] The final persistence lease compares its epoch to the preflight epoch; a STOP or RESUME transition during testing causes stale output rejection. Proposal fingerprint comparison also rejects stale output after code/test/approval/verification changes.
- [x] Removed a duplicated, unreachable identical `execution.signal.aborted` guard in `runIsolatedTestsWithStop`; retained one clear pre-dispatch abort check. Commit: `5aa8a5ed2144c677815769c99017955e405d4081`.
- [ ] Workflow for this latest PR #52 head `5aa8a5ed2144c677815769c99017955e405d4081` completed as failed run `47602113952`, job `145932465634`, with `steps=null` and `logs_url=null`. No workflow step ran. Earlier CI/Android/Termux/release runs on adjacent commits also failed before steps with no logs.
- [ ] No compile, test, database integration, Android build, APK, emulator or physical phone test has been verified.
- [x] PR #52 remains draft/open/unmerged. No production deployment or autonomous execution enablement.

## 45. Follow-up STOP, owner-boundary and financial reconciliation audit — 2026-12-06

- [x] Re-read the current PR #52 implementation at head `5aa8a5ed2144c677815769c99017955e405d4081` and traced the remaining `withSharedExecutionLease` call sites relevant to external work.
- [x] Confirmed `POST /api/wallet/financial-truth/backfill` invokes only PostgreSQL-backed historical journal/reconciliation routines in `src/db/financialReconciliation.ts`; no external provider/network request is made while its shared lease is held. The lease currently serializes the multi-entry idempotent backfill against STOP and other journal mutations. Kept this protection rather than weakening the financial write boundary without a transaction/compensation design.
- [x] Confirmed `GET /api/wallet/financial-truth` is read-only and does not dispatch external work. It remains a diagnostic query and does not mutate the wallet ledger.
- [x] Audited the owner authorization boundary: `src/middleware/auth.ts` wires Firebase ID-token verification with revocation checking into `createRequireAuth`; production requires a configured `JERRY_OWNER_UID`, rejects all other Firebase UIDs, and `/readyz` reports not-ready when the production owner UID is missing.
- [x] Read `src/middleware/auth.test.ts`: source tests cover owner allow/deny, missing production owner configuration (503 before token verification), owner enforcement in non-production when configured, malformed/missing bearer tokens, and revoked tokens. These tests have not executed in this environment.
- [!] Non-production deliberately permits any valid Firebase UID when `JERRY_OWNER_UID` is unset. This is not the production policy; local/staging environments must set `JERRY_OWNER_UID` whenever they contain real owner data or connected services.
- [ ] No source code changed in this audit. No TypeScript compile, Node tests, PostgreSQL integration, Android build, APK, emulator, or physical Android 10 test has been verified.
- [ ] GitHub Actions runner provisioning remains the active verification blocker. The latest recorded PR #52 run `47602113952` / job `145932465634` failed before any steps (`steps=null`, no logs); no source tests ran.
- [x] PR #52 remains draft/open/unmerged; PR #54 remains open/unmerged. No merge, deployment, autonomous execution enablement, wallet operation, or funds movement.


## 46. Background wallet-journal worker STOP-boundary review — 2026-12-06

- [x] Traced the periodic wallet-journal outbox worker in `server.ts`, its process-local cancellation registration in `src/lib/executionRegistry.ts`, and durable claim/post/finalize flow in `src/db/walletJournalOutbox.ts`.
- [x] Confirmed the worker checks the shared PostgreSQL execution-control row before starting, registers a cancellable execution, and passes its AbortSignal into the outbox drain. The 250 ms shared-control poll propagates a durable STOP to active process-local controllers; a database read failure sets the local registry stopped (fail closed).
- [x] Confirmed outbox rows are claimed under a short shared execution lease; each ledger-posting operation is separately guarded by a shared lease. If STOP is observed before posting, unstarted claims are returned to pending. Journal posting is idempotent; if STOP is observed after posting but before outbox finalization, the row is returned to pending for safe replay rather than discarded or falsely counted complete.
- [x] Confirmed stale claim ownership is fenced by claim_token, so an old worker cannot finalize a row reclaimed by a newer worker. PostgreSQL SKIP LOCKED supports concurrent workers.
- [!] STOP may wait for a currently admitted database journal-posting critical section to finish. This is intentional for financial consistency: STOP must not claim the ledger mutation was interrupted after it has already entered the atomic journal operation. The current code does not hold the lock across a remote provider call in this path.
- [!] The outbox integration test is opt-in and requires a disposable PostgreSQL database. The checked-in source test includes crash replay, concurrent delivery, stale claim fencing and an already-aborted STOP signal case, but it has not been executed here.
- [ ] No source change was made in this review. No TypeScript compile, unit test, PostgreSQL integration, Android build, APK, emulator, or physical Android 10 test is verified.
- [ ] CI remains blocked before workflow steps; do not interpret this source review as a passing automated test.
- [x] PR #52 and PR #54 remain open/unmerged. No deployment, wallet operation, or funds movement.


## 47. Latest runner check after background-worker audit — 2026-12-06

- [x] Rechecked PR #52 pull-request workflows for source head `5aa8a5ed2144c677815769c99017955e405d4081`: Jerry CI run `47602118507` / job `145932480147`, and Jerry Android Native Verification run `47602118567` / job `145932480739`.
- [ ] Both jobs completed as failure before creating any steps; both expose `steps=null` and `logs_url=null`. No compiler, test, Gradle, APK or emulator command ran.
- [ ] The runner/account-level cause remains unconfirmed; no quota or billing cause is inferred.
- [x] Background-worker audit documentation committed to PR #54 branch as `4f6c631b4e59b2322c7c8a5e431ba811a94da2a5`. PR #54 remains open/unmerged; no PR merged and no deployment or financial action occurred.


## 48. Task completion authority and execution-adapter audit — 2026-12-06

- [x] Inspected the current PR #52 server imports and task persistence implementation in `src/db/users.ts`. The server imports `recoverStaleTaskExecutions`, but does not import or call the durable `startTaskExecution` / `completeTaskExecution` functions from the inspected route module.
- [x] The durable task persistence helpers exist in source: start creates a durable `task_executions` row and consumes fresh approval for tasks classified as approval-required; completion records a deliverable and explicitly keeps revenue projected rather than realized. Stale running executions are marked interrupted and require external-side-effect reconciliation before retry.
- [!] Critical task-authority gap: the legacy `PUT /api/state` and `PUT /api/cloudsql/workspace` routes accept client workspace state and call `mergeClientWorkspaceState`. That merge protects wallet assets, transactions, approvals and self-upgrades, but currently takes `tasks` from the incoming client object. A modified client can therefore submit task status/deliverable fields without a server-owned execution receipt. This means the UI state is not proof that a task actually ran.
- [!] No production task adapter/worker was identified in the inspected server module. Do not represent task status as verified execution, do not enable autonomous task execution, and do not treat a client-submitted `completed` state as evidence of work or revenue.
- [ ] Next safe implementation step is a server-owned task-state merge boundary: preserve execution-owned fields for existing tasks, validate new task creation separately, and require a durable execution record plus adapter evidence for completion. Add unit/route tests for forged completion, approval-required tasks, replay and STOP/epoch races before enabling any worker.
- [ ] This section records a source audit only; no task code was modified and no tests, compile, PostgreSQL integration, Android build, APK, emulator or physical Android 10 test has run.
- [x] PR #52 and PR #54 remain open/unmerged. No merge, deployment, autonomous execution enablement, wallet operation or funds movement.


## 49. Legacy workspace task-forgery boundary hardened — 2026-12-06

- [x] Implemented `src/lib/workspaceMergePolicy.ts` and wired it into both legacy workspace write routes through the existing `mergeClientWorkspaceState` call sites.
- [x] Ordinary client workspace saves now preserve the authoritative server-side task collection. Client-supplied task status, attempts, checkpoints, deliverables, projected/realized revenue and task deletion/insertion cannot overwrite the stored task collection through `PUT /api/state` or `PUT /api/cloudsql/workspace`.
- [x] The explicitly owner-approved workspace reset path opts into replacing tasks with the reset baseline; it remains behind its separate fresh high-impact approval reservation/finalization flow.
- [x] Added `src/lib/workspaceMergePolicy.test.ts` covering forged completion/deliverable/revenue, preserving server-owned running tasks, and approved-reset replacement.
- [!] This deliberately means legacy workspace saves can no longer create/edit/delete tasks. A dedicated authenticated server task-command API is still required for safe task creation and lifecycle changes. Durable `startTaskExecution` / `completeTaskExecution` are not yet wired to a real execution adapter; do not enable autonomous task execution or claim tasks are actually performed.
- [ ] No compile or tests were run because the GitHub Actions runner issue remains unresolved. Source tests are added but unexecuted; no PostgreSQL, Android build, APK, emulator or physical Android 10 verification is claimed.
- [x] Source changes are on PR #52 branch `feature/android-independent-emergency-stop`; PR #52 and PR #54 remain open/unmerged. No deployment, external commitment, wallet operation or funds movement.

## 50. Authenticated task intake API and server-owned task defaults (2026-12-06)

- Added `src/lib/taskCommandPolicy.ts` with strict bounded parsing for task briefs: required goal/title/description/idempotency key, enumerated task category, and finite non-negative bounded money values.
- Task creation derives approval requirements server-side. Financial category, positive expected revenue, positive financial impact, or an explicit approval request yields `awaiting_approval`; clients cannot turn these conditions off by submitting `requiresApproval:false`.
- Server constructs the task with deterministic ID derived from authenticated UID + idempotency key, zero attempts, no deliverable, no realized revenue, background execution disabled, and an explicit checkpoint that no execution has occurred.
- Added authenticated `POST /api/jerry/tasks` in `server.ts`. It uses `requireAuth`, `requireExecutionEnabled`, per-user idempotent workspace command persistence, and requires the referenced goal to exist in the same authenticated workspace. Repeated requests replay the original result.
- Added `src/lib/taskCommandPolicy.test.ts` for default queued state, forced financial approval, forged execution/evidence field rejection, invalid category/money/key rejection.
- Source commits on PR #52 branch `feature/android-independent-emergency-stop`: policy `ebc9d26936b180a550fefc3db02bc1e82560ae27`; tests `4da1578af12ddebab3b2d1cf6227f90f1ba0e1e4`; route `a20173b254d11be85b94b8480b37c30cc3dbdd3d`.
- Verification: files were re-fetched from GitHub and the route/policy/test paths confirmed present. Automated tests, TypeScript check, database integration, CI, and phone tests have NOT run; recent Actions runner provisioning failures remain unresolved.
- Critical limitation retained: `POST /api/jerry/execute-task` remains fail-closed (501) because no independently verifiable task execution adapter is configured. This intake API only creates a queued/approval-needed record; it does not start work, create execution receipts, mark completion, or establish revenue.
- PR #52 remains unmerged. No production deployment or external side effects were performed.

## 51. Task approval request is created atomically with gated task intake (2026-12-06)

- Follow-up review found that task intake correctly set `awaiting_approval` but did not yet create the corresponding `ApprovalRequest`; this would leave the task waiting without an approval item in the owner approval queue.
- Updated `POST /api/jerry/tasks` so a task requiring approval creates a pending `autonomous_task` approval request in the same idempotent workspace transaction as the task itself.
- The approval request is scoped to the exact task ID, has a server-generated approval ID, and is returned alongside the task. No approval is granted automatically.
- Existing `POST /api/approvals/:id/decision` resolves the approval and moves an approved task to `queued` or a rejected task to `rejected`; the durable execution start helper still independently consumes a fresh unused approval inside its DB transaction.
- Follow-up source commit on PR #52 branch: `9958eaff79be52ef17dcecbbf937631ed9b877d7`.
- Tests, typecheck, database integration, CI and Android verification remain unrun. This remains task intake/approval plumbing only; the execution endpoint is still fail-closed pending a real adapter.

## 52. Task-intake idempotency payload binding (2026-12-06)

- Final route review found that a fixed command name would allow the same idempotency key reused with a changed task brief to replay the prior result without detecting the changed payload.
- Updated the idempotency command identity to include a SHA-256 fingerprint of the normalized parsed task input. Reusing a key for the same request replays; reusing it for a different request hits the existing command-mismatch guard.
- Commit on PR #52 branch: `c5ebdbc0ea8d875767d0b872dbbde15f5fd00a10`.
- This is source-reviewed only; tests and typecheck remain unrun.

## 53. Task completion now requires a server-signed adapter evidence receipt (2026-12-06)

- Added `src/lib/taskExecutionEvidence.ts` with a canonical HMAC-SHA256 receipt format binding the durable execution ID, adapter ID/version, operation ID, artifact SHA-256, deliverable SHA-256, and ordered start/completion timestamps.
- Receipt verification uses timing-safe signature comparison, validates bounded identifier formats and hashes, requires the output hash to match the submitted deliverable, rejects reversed/invalid timestamps, and fails closed when `JERRY_TASK_EVIDENCE_SECRET` is absent or shorter than 32 characters.
- Updated `completeTaskExecution` in `src/db/users.ts` to require a valid receipt tied to the exact durable execution ID before any completion write. It also rejects empty/oversized deliverables, invalid projected-revenue amounts, and execution rows outside running/completed states. Projected revenue remains distinct from realized revenue.
- Added `src/lib/taskExecutionEvidence.test.ts` for valid signatures, missing/weak secrets, execution/output replay, tampered metadata, and invalid time order.
- Commits on PR #52 branch: receipt policy `3e58ecf82b8bbd6b24655806384b311c7c07e267`; tests `6d358e880b78a1cb905780d02e7ad78297005ed1`; DB completion gate `8824bba339765c6bfc12f2bc8e70075e00d1d9cc`.
- Important limitation: a valid HMAC receipt proves it was produced by code holding the server-side evidence secret; it does not, by itself, prove an external side effect happened. The future adapter must verify the operation and artifact before signing. No adapter is configured, no endpoint can currently submit a completion receipt, and `/api/jerry/execute-task` remains fail-closed.
- Automated tests, TypeScript, database integration, CI and Android verification remain unrun.

## 54. Task evidence receipts now require an explicit adapter allowlist (2026-12-06)

- Tightened receipt verification: even a correctly HMAC-signed receipt is rejected unless its adapter ID is explicitly listed in `JERRY_TASK_ADAPTER_IDS`.
- The database completion gate parses this server-side setting and fails closed when absent/empty. No adapter IDs are currently configured, so task completion remains unavailable until a reviewed adapter is implemented and explicitly registered.
- Added tests for missing allowlist and unregistered adapter rejection.
- Commits on PR #52 branch: allowlist gate `378150673e8372db9a703ab9ee54e7d01a553004`; DB configuration enforcement `b1a3b8365bef24ded53f55c5051afe7ad25925ba`; allowlist tests `7c66f6a658490e2210bc9106946154bd64f63595` and `d0e9068112c5a4e6f5a13cabf2b17744ef79da16`.
- This is source-reviewed only. No real adapter exists; no receipt can be accepted in current configuration; execution endpoint remains fail-closed. Automated tests/typecheck/DB/CI remain unrun.

## 55. First restricted task adapter and execution route wired (2026-12-06)

- Added src/lib/taskResearchAdapter.ts: read-only Tavily search, restricted to research tasks. It produces a bounded Markdown research brief with source URLs, provider snippets, publication dates where present, and warnings that results require primary-source verification. It cannot send messages, change accounts, spend money, execute code, or make financial commitments.
- Added src/lib/taskAdapterRegistry.ts: allowlist-only registry. Research execution requires JERRY_TASK_ADAPTER_IDS to include jerry.research, TAVILY_API_KEY, and JERRY_TASK_EVIDENCE_SECRET of at least 32 characters. Unsupported categories fail closed.
- Replaced the previous 501-only POST /api/jerry/execute-task response with a restricted research-only flow: validate request, durably start the owner-scoped task, consume any required fresh approval in the DB transaction, dispatch under the shared execution lease, await the provider outside the lock, reject results if the emergency-stop epoch changed, then persist completion only after signed evidence validation.
- Extended startTaskExecution with an optional allowed-category guard evaluated inside the same DB transaction before task state changes. The route passes only ['research'].
- Adapter reports projected revenue as zero and does not write realized revenue. Provider summaries are not represented as verified facts.
- Added taskResearchAdapter and taskAdapterRegistry tests; added both plus prior task policy/evidence suites to the standard npm test script.
- Commits: adapter dee49c79f48157412557adc3cb37b3a275bb2f2a; tests a6f5a68fd615d9c0fe018085db7e846825fa1117; registry 04ebe58a18ad1c76f51e52945bd09513f878ce70; registry tests 906bd984a0c68ad44dab75a22471dfd38ce642df; route 6ea158e80ddb4560417ccc6049c3956f96b851ea; category guard 8dbd34643601c09d82baf6c3ffa462ae92087766; route allowlist argument 41e4267ec34fc7491d3885b3a70f06a25a389179; test script aee7a77bd48554f1fa028b2c2b1a218edbca01eb.
- Source files and route were re-fetched from GitHub. PR #52 remains open/unmerged. Automated tests, TypeScript check, live Tavily request, DB integration, CI, and Android phone testing have NOT run.
- Runtime remains disabled unless all three server settings are configured. No credentials were added, no deployment occurred, and no live research request was made from this session.
- Residual limitation: provider snippets are not independently verified facts. If a provider call fails after durable start, the task remains running until stale-execution recovery marks it interrupted; retry requires reconciliation rather than blind duplicate dispatch.

## 56. Execution request validation and branch re-verification (2026-12-06)

- Hardened POST /api/jerry/execute-task to treat absent, null, array, and non-object request bodies as an empty invalid request and return the normal 400 validation response rather than dereferencing undefined.
- Re-fetched the current route, durable start guard, research adapter, adapter registry, package test script, and PR metadata from GitHub. Task safety suites are present in npm test. PR #52 head confirmed at 102ad66362203a5290519d17aeabd8fbbe778b66, still open and unmerged.
- Commit: 102ad66362203a5290519d17aeabd8fbbe778b66.
- Re-verification remains source-level only. No test runner, TypeScript compiler, live provider, database, Actions job, or Android phone was run.

## 57. Research execution cancellation, immediate interruption and safe retry (2026-12-06)

- Added interruptTaskExecution in src/db/users.ts. It uses the per-owner transaction lock, changes only a still-running execution to interrupted, updates the matching running workspace task, records a bounded checkpoint reason, and leaves completed or already-interrupted records unchanged.
- Wired POST /api/jerry/execute-task failure handling to persist the admitted execution as interrupted when provider execution, evidence validation, STOP fencing, or completion persistence fails. If interruption persistence itself fails, the error is logged and existing stale-execution recovery remains the fallback.
- Added in-flight emergency-stop monitoring around the read-only Tavily call. Every 400 ms the route checks the shared STOP state and epoch; STOP, epoch change, or inability to verify the control state aborts the provider request through AbortController. The Tavily fetch adapter consumes the AbortSignal. The result is still checked against the same epoch before durable completion.
- Added a narrow retry policy: only category research, with research explicitly in the route's allowed adapter categories, can be retried after interruption. A new idempotency key is required; reusing the original key returns the existing interrupted execution without a second dispatch. Financial, outreach, operations, and engineering remain blocked from interrupted retry.
- Added src/lib/taskExecutionLifecyclePolicy.ts and tests for the allowlist rule; included the test in npm test. Added a provider in-flight cancellation test to taskResearchAdapter.test.ts and confirmed the lifecycle policy suite is included in package.json.
- Commits: immediate interruption DB helper 275ba889cc9a2f604e9dfc10ddb1d8ec7bd2a1ff; route failure handling 54d41f63cb1dfe8a559d04062ac8285c4a5176e4; STOP cancellation monitor e9242192c26903c375a02b4d5e84ef6c7b28255b; interrupted research retry 17ecd27d053ee8ca88d3b01d6ec456fe197f6dcc; retry policy 5094766467bf48db8a6db35814b0605c51b39887; policy tests 620df9b93542444dc8d336748bab544809a727e1; DB policy wiring bf19cc9ca42635f68b868764b6c5633bca3554b2; test script 3f274f5ca1741e9a893ae1dc91bd9fa0e267ac1c; in-flight cancellation test 80770903ed0f3f00c4aedfbb6a44b0207902d7bb.
- Source-level re-fetch confirmed route cancellation and failure path, DB interruption transition, retry policy and package test inclusion. No automated test, typecheck, live Tavily call, database integration, CI, Android build or phone test has run.
- Residual: cancellation is cooperative and depends on provider fetch honoring AbortSignal; the route also rejects stale-epoch results even if provider cancellation is delayed. If server process dies before catch executes, the existing stale-execution recovery job/endpoint remains necessary. No scheduled background recovery worker was added.

## 58. Restart recovery admission and completion-state binding (2026-12-06)

- The research execution endpoint now runs owner-scoped stale-execution recovery before admitting a new execution. It uses the existing durable task_executions.updated_at cutoff (10 minutes by default), so executions abandoned by a prior server process are moved to interrupted before a new research retry is considered. Recent running executions are not recovered. Replays of an existing idempotency key still do not dispatch a second adapter operation; the owner must use a new key to retry an interrupted research task.
- Added canCompleteTaskExecution policy and tests. Database completion now requires the exact task referenced by the durable execution to still exist in running state, have category research, use evidence from jerry.research, and report projected revenue exactly zero. The guard executes inside the same per-owner DB transaction before task/workspace completion is persisted.
- Existing signed evidence verification remains mandatory; completion still stores the signed receipt in the durable task execution resultJson and task deliverable in owner-scoped workspace state.
- Commits: completion policy bfd4e3ba8658d265e22d6183f1fe96d8d29fca84; tests 274a0639e8a88dd10c3b48f5068e62f26729eb9f; transactional DB completion guard fe23199b22d9787526d0872cf0b0f6f424f94372; automatic stale recovery before admission 32eca78a7d7681d3854e77ea8b130c2e6a377279.
- Re-fetched and verified lifecycle policy, DB completion guard, route recovery call and standard test-script inclusion. PR #52 remains a source branch only. No test execution, TypeScript compilation, DB migration/integration, Actions runner, live Tavily request, Android build or phone test has occurred.
- Residual: stale recovery is owner-triggered on the next research execution request or by the existing authenticated /api/jerry/tasks/recover endpoint; it is not a background scheduler. The ten-minute stale threshold is a conservative recovery window, not proof that an external operation did not complete. This is acceptable only for the currently read-only research adapter; non-idempotent adapters must use explicit reconciliation before retry.

## 59. Background stale-execution sweep and durable research artifact verification (2026-12-06)

- Added recoverAllStaleTaskExecutions: it finds owners with running execution rows older than the 10-minute threshold, limits each sweep to 20 owners, and delegates each owner to the existing per-owner PostgreSQL advisory-locked recovery transaction. It does not retry or mark work completed.
- Server starts a bounded 60-second recovery poller and runs one initial sweep. Each process has an in-flight guard; multiple replicas may poll redundantly, while owner-scoped advisory transaction locks serialize recovery. The sweep is wrapped in the shared emergency-stop execution lease and logs/defer failures rather than changing records without DB confirmation.
- Research adapter now returns the actual serialized source evidence payload (maximum 64 KB), not only a digest. The database completion path independently recomputes SHA-256 from the received artifact bytes, compares it to the signed receipt's artifact digest, then persists the payload with the receipt in task execution result JSON. Added digest tamper/size tests and oversized adapter-artifact test.
- Commits: bounded owner sweep + DB artifact check 4c4249a8fba983f04cafec262a15885ef4551771; background poller 955fa777ea05f4e3267932f5b3980a7f940685c5; durable artifact return 93f7935b7d308987a2b985975638d0e37685b8d7; route wiring 9682a56ccdd6561d5f1b3fb3f46c3f66349462f3; independent digest helper 6b67f56b8a9d61ded6eea82a6f51b5e63a872e46; tests 7aaa740c291b23a6060a997e9c7d36a5ec33141f, 4208250ce82845f25bcf3e4340d0cdb22fad26d9, ee16a471cc940593502754cec05757292a232b51; DB verification 5f3b2627f4a3da63f9143bb20702b930e5158cc6.
- Source re-fetch confirms the poller, bounded owner query, actual artifact payload passed through the route, DB digest verification and tests in the package test command. No tests, typecheck, DB migration/integration, GitHub Actions job, live provider, Android build, APK install or phone launch have run.
- Residual: this is periodic recovery, not a durable distributed queue. A running operation older than ten minutes will be interrupted even if a provider is unusually slow; the current research adapter has a 12-second provider timeout. Multiple server replicas may poll but owner advisory locks serialize recovery. Evidence proves the stored artifact bytes match the signed digest; it does not independently confirm that source claims are true or that source URLs remain available.

## 60. Task- and owner-bound signed evidence receipts (2026-12-06)

- Expanded TaskExecutionEvidence canonical HMAC fields to include authenticated owner UID and task ID, in addition to execution ID, adapter identity/version, operation ID, artifact/output digests and timestamps.
- Research adapter receives owner UID from the authenticated server request through the allowlist registry; it signs owner UID and the task's actual ID into the receipt.
- Database completion compares the signed owner UID to the authenticated UID and signed task ID to the task ID on the durable execution row before accepting the receipt. This blocks copying a valid receipt between owners, tasks or execution IDs.
- Added regression coverage for cross-owner and cross-task replay, and updated adapter registry context tests.
- During this work, source inspection also found malformed escaped newline literals in earlier adapter/test edits and a missing artifactPayload property in the adapter result interface; corrected both as part of the typed adapter rewrite.
- Commits: evidence canonical binding and verifier b4709058c6396409c9cc5ed101448883686b4345; adapter type and signing 887a8ed9fbaef41ffb72334b5b5809f977cc424f; evidence replay tests e6f09cc6ad173861189bbdaface11f09d53d750a; adapter tests 82fdc582f556628dcf21afa42a0f51dfaf0b7f99; DB binding ed943c84299efdd810600282418a8f47b31390c9; registry context 12f43071c44924aec0922ff15ead5ddb89df635d; route owner propagation 8b3508d869597104c6c4ec1232df73eacfa05bb5; registry test correction 97c85ee2190359947972e3e904e67a631167879a.
- Re-fetched source confirms HMAC canonicalization includes owner/task, verifier checks expected owner/task, route passes authenticated UID, registry forwards it, and DB compares receipt fields against durable execution ownership. Test files are included in package test command.
- No test execution, typecheck, CI job, DB integration or Android verification has occurred. This is source-level verification only.

## 61. Conservative research source audit and artifact reporting (2026-12-06)

- Added pure researchSourceAudit helper and regression tests. It records normalized host, HTTP/HTTPS transport, publication date/age, query-term overlap, duplicate snippet detection and warnings for missing/old dates, HTTP, low relevance and duplicate content.
- Multiple distinct hostnames are labelled "corroborated leads" only, never verified facts. Audit payload explicitly records limitations: no primary-source inspection, no proof of independent ownership, no claim-level entailment/contradiction analysis, no source authenticity check, and no live URL retrieval.
- Research adapter includes this audit alongside source summaries in the durable artifact and research brief. Search snippets remain clearly labelled as leads requiring source inspection.
- Enforced the 64 KB artifact cap using UTF-8 byte length both when producing the artifact and when verifying persisted payload, avoiding multibyte character size bypass.
- Fixed a malformed escaped newline in the existing research adapter test discovered during source review; updated test assertions to parse the new {schemaVersion,sources,audit} artifact envelope.
- Commits: audit helper 68617bcf29540b445de3e49abecc6d47cf9b1c47; audit tests ae3cf7c9c1cf9a4f3049a1182644c74255029179; adapter integration 111cebbc474b6bf3854ee857b669c66c42786a3d; package test registration 0e6fc17d8d290eb962237c5c62682ad8d1257bfc; adapter test repair 925915af69f62fd5c8a7459796a9998ea2e46914; byte-size enforcement 079114e15115516c17ccfc38d011cb903786f7ca and 5f33d614946229bc9ed859fd3d71c6da144535f9.
- Source re-fetch confirmed audit module, tests in package script, adapter inclusion, UTF-8 byte cap and test assertion cleanup. No automated test, TypeScript check, CI, live URL/source retrieval or Android test has run.
- Explicit boundary: this is conservative source triage, not independent factual verification. Next required stage is safe primary-source retrieval with SSRF protections and claim-to-source evidence review; do not upgrade any result to verified based only on domain diversity or snippet overlap.


## 61. Research source provenance and conflict assessment (2026-12-06)

- Added a conservative HTTPS source URL admission policy: rejects non-HTTPS schemes, embedded credentials, nonstandard ports, localhost/local/internal hostnames and IP-literal hosts. URL fragments are removed for canonical comparison. The research search path uses this policy before retaining provider results.
- Added provenance assessment to research evidence: records raw and normalized publication dates, source-content SHA-256, assessment timestamp, admissibility issues and explicit `provider_summary_unverified` status. It never upgrades a provider snippet into a verified fact.
- Detects the same canonical URL returned with different content digests and labels those records `conflicting_evidence`; source audit overall status now exposes this conflict instead of describing the results as corroborated leads.
- Research artifacts and rendered briefs now persist/display the provenance assessment alongside the existing lexical relevance, age, duplicate-snippet and distinct-host lead review. Distinct hosts remain leads only; host diversity is not proof of independent ownership or truth.
- Added tests for HTTP/unsafe/local/IP URL rejection, credentials, invalid dates, missing metadata, URL-fragment canonicalization, duplicate canonical URL conflicts, unchanged content duplicates, and artifact persistence. Added the new provenance test to the standard package test command.
- Key commits: source provenance module f672afc82e53e1ef58b85a420f0a32dfd4a87b61; HTTPS source admission 242361f3b978fedfc894a289d6e2c5f47dbc58d1; adapter provenance integration e532a4bfe3dbc53905dde41bac89bc2cfb26f468; adapter test correction a152e00e912c343e6485a4445625df701766dc21; provenance tests 246316a45becd8f496081f25623399b3c60045b9; audit integration 5a33d37345a0c68559e2b9e1469824575b325f59; artifact persistence d7ed42f87ea01f1270ec615f67427de5bb9cbcd1; conflict status 3d4d56be6415a152878676a4d83e73c8b627ca20; conflict regression tests dadbaa7d719b639328456c5b7d05455ac575280c; renderer and URL parser cleanup 8f32729a0d7060b9193e600da0921786c4032818 and afa3b0ee1ba29940e22cc26a70f0597db9831a0f.
- Source re-fetch confirms the provenance module is wired into research source audit, adapter artifact payload and Markdown output, and tests are listed in package.json. This is source-level verification only: no test execution, TypeScript compilation, database integration, live Tavily request, CI job, Android build, APK install or phone launch has run.
- Important boundary: this is metadata/URL admissibility and digest/conflict assessment, not independent source-page retrieval or claim-level verification. No arbitrary source URL is fetched; safe independent verification still needs controlled egress, DNS/private-address checks, redirect restrictions, timeouts, response-size/content-type limits and claim-to-source entailment review.


## 62. Publication-date edge-case correction (2026-12-06)

- Corrected source audit age calculation so an unparseable publication date remains explicitly unknown (`null`) instead of producing `NaN` and silently bypassing the missing-date warning.
- Added a regression test checking the unknown age, warning and provenance issue code.
- Commits: audit correction 9fac07c71e9d551bc2dc0049516cc6b8b9bf9377; regression test d09a382052697305ed1065075fd93ba7030f7c27.
- Source-level only; test execution and TypeScript compilation remain blocked by unavailable GitHub Actions runner jobs and the user's Termux environment still lacks Bun.

## 62. Fail-closed primary-source retrieval boundary (2026-12-06)

- Added `src/lib/primarySourceFetch.ts` as a dedicated retrieval boundary for the next research-verification stage.
- Requires HTTPS, standard port 443, no URL credentials, no localhost/local/internal hostnames, and no IP-literal hosts.
- Resolves all DNS answers and rejects the request if any address is non-public. IPv4 filters reject private, loopback, link-local, carrier-grade NAT, documentation, benchmarking, multicast and reserved ranges. IPv6 is restricted to global-unicast space with special-use/documentation/6to4 exclusions.
- Redirects are disabled at the transport contract and followed manually, with a maximum of three and full URL/DNS revalidation on every hop.
- Only HTML/plain-text/XHTML responses are admitted; timeout, cancellation, response-size and content-type checks are applied.
- Critical security boundary: no default fetch transport is supplied. The caller must provide a pinned transport that connects only to one of the validated IPs, preserves original hostname for TLS SNI/Host, disables automatic redirects, and enforces byte limits while streaming. An ordinary fetch implementation is explicitly rejected. This avoids claiming DNS validation protects against rebinding when the HTTP client does not pin its socket.
- Added regression tests for private/special-use IPs, URL schemes/credentials/ports/IP literals, mixed public/private DNS answers, redirect-to-private host, redirect limits, content types, byte limits and missing pinned transport. Registered the suite in package.json.
- Commits: retrieval boundary d48e0827989e34c1a443381667abdd044cebd8b9; tests 6df2ce65233385773da67c1ae02f9a6e3a4b56df; package registration 57a0d6cbcc7101b40db013f3d676fd0e8b8ae9dc; extra IPv6 special-use exclusions ea19455eb3feb7dd1cd8637152f47c046288d402; IPv6 regression coverage 848e31b770ea5b1e1109736b15ccf210edb380fd.
- Source-level verification only. No test suite/typecheck/CI has run. No concrete pinned HTTP transport is implemented or configured, and this retrieval boundary is not yet wired into the research adapter. Jerry therefore still does not fetch primary pages. This stage intentionally fails closed until a vetted pinned transport exists.
- Next: implement and test a transport adapter that actually pins socket connections to vetted DNS addresses with correct TLS hostname verification, bounded streaming, and redirect-disabled behavior; then integrate only after security review.
- Follow-up source review explicitly corrected the IPv6 documentation-prefix exclusion (`2001:db8::/32`) and added tests for 2001:20::/28, 3fff::/20 and a normal global-unicast resolver address. The primary-source test file was re-registered after a concurrent package.json update replaced the test list; latest registration commit: 259aec36d5e647b3b7ed0f5b1981e491ba56f678. IPv6 correction commit: 403892adaa538051c5d4a81e6a3fcb760dea679c; tests commit: 848e31b770ea5b1e1109736b15ccf210edb380fd.

## 63. Pinned HTTPS transport implementation (2026-12-06)

- Added `pinnedHttpsSourceTransport` using Node's HTTPS request API. It refuses unsafe or mismatched hostname/address input, rechecks the supplied DNS address family, pins socket lookup to one already-vetted address, preserves original hostname for TLS SNI and Host, requires certificate verification, does not follow redirects automatically, and enforces the response byte cap while streaming.
- The outer fetch boundary still resolves and validates every DNS answer and revalidates each redirect destination before invoking the transport. The transport independently rejects unsafe addresses and family metadata mismatches.
- Added tests for the pinned transport's pre-connect rejection of unsafe DNS and URL/hostname mismatch. Existing tests cover DNS rebinding/redirect, size, scheme and special-use address policies.
- Commits: transport cdb76214ee7b94d4d219e69a22f4f3a082096c7b; address-family hardening 07fee7f1036558fbca849251eeb873a02c19c5e7; tests 324dff169bf9c82399907873b17b89d16fb79877.
- Re-fetched source confirms socket lookup pinning, TLS verification/SNI, streaming cap, manual redirect handling, DNS family validation and package test registration.
- Important: no test/typecheck/CI run has occurred. This transport is not yet wired into the research adapter. Before enabling primary-page retrieval, run tests/typecheck, perform an independent security review of Node HTTPS lookup/TLS behavior and response handling, then add safe HTML-to-text extraction and claim-to-source comparison. Until then, Jerry continues to use search-provider summaries only.

## 64. Bounded primary-page text extraction and lead comparison (2026-12-06)

- Added `src/lib/primaryTextAssessment.ts`: bounded extraction of page title, description, canonical URL and visible text; removes comments, scripts, styles, templates, SVG/canvas, embedded frames, forms and navigation/footer/header regions; decodes common/numeric entities; caps input at 512 KB and extracted text at 40 KB.
- Added lexical comparison between the provider-supplied lead summary and extracted page text. Results are only `text_overlap_only`, `not_found_in_extracted_text` or `insufficient_text`; every result carries an explicit caveat that overlap does not establish entailment or truth.
- Integrated extraction and comparison into the research adapter's existing primary-source retrieval path. Up to two source pages are fetched using the pinned HTTPS transport; extracted excerpts, title/canonical metadata, digest, word count, truncation state and lexical assessment are included in the durable signed artifact.
- Untrusted excerpts are escaped and rendered as quoted text in the brief to reduce Markdown/HTML content spoofing. The artifact remains subject to the existing 64 KB UTF-8 cap.
- Added extraction and comparison regression tests, adapter assertions, and package test registration. Source review caught and corrected malformed over-escaped regexes and paragraph separators before completion.
- Commits: extractor/tests 1e77f629ebd2d448812602de047fb0ecf5b1790b and 075000e833a0cb77baf2b6bf6739defc6039c180; adapter integration ac099f27d672524ca89100a971aef3d870f2f9e8; test registration c776d538ef019c0cc16b8be72d07fdfe4b6eab4a; regex repairs b56e67fe390dc0017bbe61bc3d2eb886bc0797c1, 32fda99cb18ec6adbf5f86752dc0fe5f4633c1d5, 57cbf4ed52c65843a8a55c9fb9d085994753916; untrusted excerpt escaping 9921358f0542fd854eef6b76e3dab4a9ede5404b; adapter test 64e355e56b1599093f86759b63512027b70eb781.
- Re-fetched six source files and confirmed extraction regexes, hidden-content removal, input/output bounds, lexical caveat, live adapter wiring, pinned transport use, persisted assessment, excerpt escaping and package test registration.
- No tests, typecheck, CI, live source retrieval or Android test has run. Lexical overlap is not semantic entailment, source authenticity, contradiction resolution or fact verification. HTML extraction is deliberately lightweight and may omit content on JavaScript-rendered sites, PDFs, paywalls or unusual markup.
- Next: add claim-level structured review and source diversity/independence checks, then get the research-specific test suite executing in a working CI runner before enabling broader autonomous research.

## 65. Structured claim-level evidence and source-independence triage (2026-12-06)

- Added `src/lib/claimEvidenceAssessment.ts` to extract up to 12 deduplicated candidate factual sentences from provider summaries and map each candidate to the best-matching sentence in retrieved primary-page text.
- Each claim receives source-specific evidence records with matched/missing terms, overlap, quoted passage and one of: `text_overlap_only`, `no_matching_passage`, `insufficient_text`, or `potential_conflict`. Numeric-token mismatches and simple polarity/negation mismatches are flagged as potential conflicts for review; they are not declared contradictions or proof of falsity.
- Overall claim statuses are `text_overlap_only`, `no_matching_passage`, `insufficient_evidence`, or `potential_conflict`. Every record carries a caveat that lexical matching does not establish entailment or truth.
- Added source-independence triage: counts hostnames, flags heuristic shared-domain groups and duplicate text, but always reports independence as `unknown`. It explicitly does not claim that different hosts have independent owners or origins.
- Integrated claim candidates, source-specific passage assessments and source-independence warnings into research artifact schema version 3 and the human-readable research brief. Untrusted claim text, passages, source titles, URLs and snippets are escaped/quoted before rendering.
- Added five pure-function regression tests and adapter assertions; registered the new suite in package.json.
- Commits: assessment module 30e56a07818bea4bf453c9012ec8dd7446515b43; tests 1104e527132eb44bc17b2ba5560690456289addf; adapter integration 8ea5b6941100c327a716de71ccb867ff8049a528; package test registration 55862caeb75893281d5a6976fa0dbed8aff10aed; adapter assertions d9cb70baecd2adf587b0cc4b52f9f2f8f1295e99; untrusted-content escaping 32cb6c3b7790ae9bf612225d20eca876953bc724.
- Re-fetched five source files. Source-level checks confirmed candidate extraction, sentence matching, numeric/polarity warning paths, explicit no-truth caveats, unknown independence status, adapter schema-v3 persistence, escaped rendering and package test registration.
- No automated tests, TypeScript check, CI, database, live research or Android run has executed. Heuristic sentence splitting and lexical matching can miss paraphrases, context, tables, negation scope, units and nuanced contradictions. This is evidence triage, not fact-checking.
- Next: make claim assessments more context-aware (preserve nearby sentences, numeric units/dates, attribution and negation scope), improve publisher/ownership independence evidence without guessing, and get the research suite running in CI before relying on it for autonomous decisions.


## 66. Context-aware claim evidence review (2026-12-06)

- Upgraded `src/lib/claimEvidenceAssessment.ts` to schema version 2. Candidate claims now retain the immediately preceding and following provider-summary sentences; evidence matches retain the best anchor sentence plus an adjacent source-text context window.
- Numeric comparison now compares only values sharing an explicit unit (for example percent-to-percent or MW-to-MW), rather than treating unrelated numbers or bare year tokens as conflicting measurements. Reporting years are separately flagged only when both statements contain date/period cues and different years.
- Added conservative review flags for possible polarity/negation differences and attribution wording (for example, an attributed statement versus an allegation). Attribution differences remain review notes, not automatic contradiction classifications. Numeric/date/polarity signals are also review heuristics, not proof of falsity.
- Integrated surrounding claim/source context and review notes into the human-readable research brief; persisted artifact schema advanced from version 3 to version 4. Source independence remains explicitly `unknown`; no publisher ownership is guessed.
- Added regression cases for adjacent-sentence context, non-comparable units/year numbers, reporting-year mismatch and attribution preservation. Existing numeric and polarity conflict tests remain.
- Commits on PR #52 branch: context-aware assessment ca0703b47985e13fc5b16f8308c2a8386580e815; tests bc31e4690d21fc64173e449922917f2e2568f774; adapter integration 8c0110921a5381d75664e5e5e99383d50574f947; explicit nullable context typing 0d17f80dce9a58a183e613bb5a0251c52b1bb0bc; adapter schema assertion 36ca3228528fd295c3f0c3b2c625c974d917a5c3.
- Re-fetched source files to verify context-window fields, unit-scoped measurement comparison, date cue logic, attribution review notes, artifact schema version 4 and new regression cases. These are source inspections only: no automated tests, TypeScript check, CI, database, live research or Android test ran.
- Known limitations: sentence segmentation remains heuristic; context windows can introduce unrelated neighboring facts; unit aliases/conversions are not normalized (for example MW versus GW); date matching is year-level only; attribution cues are not full speaker/entity resolution; lexical overlap still cannot establish entailment. Human review remains required.
- Next: harden the research artifact against context bleed by binding each evidence passage to its exact extracted claim and adding source-to-claim attribution/period metadata; then obtain an actual runnable research test job before expanding autonomous research authority.


## 67. Exact claim-to-source binding and provenance metadata (2026-12-06)

- Upgraded `src/lib/claimEvidenceAssessment.ts` to assessment schema version 3. Every source-specific evidence record now carries the exact `claimId` and `claimText` it assesses, plus source URL, title, canonical URL, provider publication date and fetch timestamp when available.
- Candidate claims retain origin source title/date, a bounded attribution cue and reporting-year metadata. Evidence records separately retain claim-side and evidence-side attribution cues and reporting years. These fields are descriptive metadata; provider dates and extracted page metadata are not independently authenticated.
- Corrected the matching boundary: lexical overlap is now calculated against the exact candidate claim sentence only. Adjacent context remains attached for human review but cannot inflate the match score. This directly reduces context bleed from neighboring statements.
- Integrated source title, canonical URL, publication date and fetch timestamp from primary-page retrieval into evidence records and the rendered research brief. Research artifact schema advanced from version 4 to version 5.
- Added regression coverage for exact claim binding, publisher/source metadata, publication dates, attribution cue and reporting-year metadata, plus a test proving adjacent context cannot inflate exact-claim overlap. Adapter assertions verify durable claim/source IDs and timestamps.
- Commits on PR #52 branch: evidence schema/binding 93b2ad512f401f0bb1ea164358dd854a8cec0641; attribution/period metadata fix 5c257c633e518556da4dbb4450ab9b49246ccaee; adapter metadata integration 22e3a0739b3c69ae67200bf565924d4ec5f131c3; nullable date fix 9b12773e020257792eba89e3a2bdeedc170a80d1; claim tests ebe0155d17a20d8236022d036367857dec9ad1da; adapter schema test 939613a17912b8b32fd61103eac0dde2f6cab99b; durable binding assertions efd32d413f28f26aad34504eb6c7eb39860cef31.
- Re-fetched module, adapter, live research types and tests. Source inspection confirms exact-claim-only scoring, claim/source ID binding, nullable provider dates, source publication/fetch metadata, schema v5 and regression assertions. No automated tests, TypeScript check, CI, database, live research or Android test was executed.
- Known limitations: attribution extraction is a small heuristic, not entity resolution; dates can be missing or provider-supplied; publication date does not establish when the claim itself was true; canonical URL metadata is not proof of publisher ownership; lexical overlap remains non-semantic. Source independence remains `unknown`.
- Next: attempt a focused research-suite execution on a runner that actually provisions; if unavailable, continue source-level hardening and keep research execution disabled from higher-risk autonomy.


## 68. Focused verification retry and runner diagnosis (2026-12-06)

- Corrected the attribution/date regression expectation: a reporting-year mismatch is a review note, not automatically an overall `potential_conflict`; numeric and polarity warnings retain the conflict classification. Commit: `ec95b341b07d745acc3ffac29d2d6ced7e797be3`.
- GitHub Actions created fresh PR checks for head `ec95b341b07d745acc3ffac29d2d6ced7e797be3`: Jerry Android Native Verification run `47625376478` / job `146005551960`; Jerry CI run `47625376480` / job `146005552156`.
- Both jobs completed with failure before creating any workflow steps. Separate job-step queries returned empty lists for both jobs. No install, test, TypeScript, Gradle, emulator or build command ran. This is a pre-step runner/job-provisioning failure signal, not a code-test failure and not evidence identifying a specific billing/quota cause.
- Previous head runs `47625319188` and `47625319196` showed the same pattern. The latest checks therefore do not provide runtime verification of Milestone 67.
- PR #52 remains open, draft and unmerged, based on `feature/android-keystore-device-signing-v2`. No deployment or external action was taken.
- Next: resolve GitHub Actions runner provisioning/account availability, then execute the focused claim-evidence suite, TypeScript check and Android API 29 instrumentation before treating these changes as verified.


## 69. Claim assessment parser repair and allegation-attribution hardening (2026-12-06)

- Re-inspected the latest PR #52 source after the previous milestone and found a malformed literal `\\n` embedded in a TypeScript comment/code line in `claimEvidenceAssessment.ts`. This would prevent the module from parsing. Replaced it with a real source newline. The file was re-fetched to confirm the comment and `const claimTerms` now occupy separate valid lines, and no literal escaped-newline sequence remains in that module.
- Fixed an attribution review edge case: the prior second condition compared full actor-plus-cue strings with bare cue words, so one-sided allegation language could escape the specific warning. Added cue-kind extraction and now flags allegation/claim language present on only one side, while preserving actor/cue differences when both sides are attributed.
- Added a regression test where a provider summary says a report "alleged" a claim while the primary passage states the claim without qualification. It expects a human-review note, not an automatic contradiction classification.
- Commits on PR #52 branch: parser repair `329a3e1db9cf038d5e4ee3c0caa6ec8e16ec0218`; attribution review hardening `0f6a255ce1b6f28dc25781f83463caef69985b36`; one-sided allegation regression `aa3b426a8cf1fb515438fe015b6c49e25e60196b`.
- Source inspection confirms the parser line break is repaired, no literal escaped-newline remains in the assessment module, and the one-sided allegation regression is registered in the claim evidence test file. No automated test, TypeScript check or CI execution is claimed; GitHub Actions runner provisioning remains the verification blocker.
- Scope remains read-only research. Attribution is heuristic and does not establish who actually made a statement; all allegation flags require human review. PR #52 remains unmerged; no deployment or external action.
- Next: obtain a real test execution path (GitHub-hosted runner or owner-run Termux Node environment) and run the focused claim-evidence tests plus TypeScript checks before further increasing research autonomy.


## 70. Attribution cue matcher correction (2026-12-06)

- Follow-up inspection of the one-sided allegation change found that the new cue-kind matcher was not using JavaScript word-boundary escapes correctly. Corrected the helper so it recognizes cue words such as `alleged` and `claimed` with proper word boundaries.
- Re-fetched the final PR #52 head source and confirmed the helper is present as a complete function with the intended regular expression; the allegation regression test remains present in `claimEvidenceAssessment.test.ts`.
- Final source commit: `0bc9716ecb43dabb3367f7ffa721f919ba7f7bb3`.
- A fresh Jerry CI run `47625664862` was created but again completed before creating any workflow steps (`steps=null`). No test or typecheck command ran. This is not a passing verification.
- No runtime test, TypeScript check, live research, Android build, APK install or emulator test is claimed. PR #52 remains open and unmerged; no deployment or external action.
- Next: secure a working execution environment for the focused claim evidence test and TypeScript checks; do not expand research autonomy until this code is executed and reviewed.


## 71. Claim-evidence artifact integrity gate (2026-12-06)

- Added `src/lib/claimEvidenceIntegrity.ts` with a fail-closed validator that runs after claim assessments are generated and before the research artifact is rendered, serialized and signed.
- Validator checks unique/non-empty claim IDs; exact claim ID/text binding on every evidence row; one-to-one coverage of retrieved primary-source URLs; duplicate and unknown source URLs; source-host consistency; anchor/context passage presence in retrieved source text; and finite overlap scores within 0..1.
- Integrated the gate in `taskResearchAdapter.ts`. Any integrity error rejects artifact creation rather than signing or accepting a mismatched evidence payload.
- Added five focused regression tests for valid bindings, claim ID/text substitution, unknown source URL, forged passage/host substitution, duplicate claim IDs, missing evidence, invalid overlap and duplicate retrieved URLs. Registered the suite in the package test command.
- Source re-fetch confirmed the final whitespace and hostname normalization regular expressions, adapter fail-closed gate, test registration, and 5 test cases. This is source inspection only: no test runner, TypeScript compiler, live source retrieval or signing execution was available in this turn.
- Latest PR #52 head: `75d1e37814ed9021cccf7a16666e2026f9c15753`. PR remains open and unmerged; no deployment or external action.
- Important limitation: this validator checks internal consistency and exact text containment against the retrieved in-memory documents. It does not authenticate publishers, prove page ownership, prove semantic entailment, or establish that the retrieved page is truthful.
- Next: get this focused suite and TypeScript check to execute in a functioning runner/Termux environment, then review any runtime failures before expanding research capability.


## 72. End-to-end research source provenance chain (2026-12-06)

- Extended `PrimarySourceDocument` to preserve every validated HTTPS URL in redirect order, beginning with the requested URL and ending with the final response URL. Each redirect target continues to be DNS-resolved and checked before the next request.
- The research adapter now records and persists: original provider URL; provider title SHA-256; provider summary SHA-256; full redirect chain and redirect count; final URL; fetch timestamp; content type; raw response-body SHA-256; exact extracted-text excerpt; and SHA-256 of that excerpt.
- Upgraded research artifact schema to version 6. The human-readable research brief now includes requested/final URLs, redirect chain, and provider-title/provider-summary/raw-body/extracted-text fingerprints.
- Added `validateResearchProvenance` and a fail-closed integration gate before claim assessment and artifact signing. It verifies source-to-record URL binding, record coverage for the actually fetched top-two subset, provider title/summary fingerprints, redirect continuity/count/HTTPS shape, fetch timestamp, content type, raw digest format, and exact extracted-text digest.
- Added six provenance validator tests, a redirect-chain test and adapter assertions including the bounded top-two retrieval case. Registered `researchProvenance.test.ts` in the package test command.
- Re-fetched the final PR #52 source set and verified redirect-chain capture, schema v6, adapter validation call over `research.sources.slice(0, 2)`, visible artifact provenance fields, seven adapter fetch fixtures, six provenance tests and package test registration.
- Latest PR #52 head: `5dfb43d89c9058553440719143d2daeb996ae6a1`. PR remains open and unmerged; no deployment or production action.
- Verification boundary: these are source inspections only. No test runner, TypeScript compiler, live retrieval or Android test executed. The raw-body digest is captured at retrieval and its format is checked later; the raw HTML itself is not retained in the artifact. A digest does not authenticate the publisher or prove page truth.
- Next: execute the focused retrieval/provenance/claim-integrity suites and TypeScript check in a working runtime; review any failures before relying on this pipeline.


## 73. Durable task evidence read-back verification (2026-12-06)

- Added `verifyStoredTaskExecutionResult` in `src/lib/taskExecutionEvidence.ts`. It validates the persisted deliverable and bounded artifact payload, recomputes the artifact SHA-256, verifies the signed receipt against the server-only HMAC secret and adapter allowlist, and binds the receipt to the expected owner UID, task ID and execution ID.
- Tightened receipt timestamp validation to reject completion timestamps more than five minutes in the future. Historical durable evidence is not given an arbitrary expiry, so valid completed records remain verifiable after long-term storage.
- Integrated the verifier into the completed-execution replay path in `src/db/users.ts`. If the stored `resultJson` is absent, altered, malformed, mismatched or cannot be verified with the configured server secret, the replay fails closed instead of returning the completed workspace as if its evidence were intact.
- Added regression cases for valid stored read-back, artifact alteration, digest substitution, output alteration, receipt tampering, owner/task/execution replay, malformed signature, missing signing secret, future timestamps and null/malformed records. The existing `taskExecutionEvidence.test.ts` suite was already registered in the package test command.
- Commits on PR #52 branch: verifier `02e8e917fe53f16e40db7e42fea82d801b3c8b09`; completed-replay integration `02fd7c0aa5998ec0329288113e2bd8a84a8fa051`; regression tests `ca94c9830f92a6cdbfa071638488c3fd3934b1da`.
- Verification status: source changes committed; no runtime test, TypeScript check, PostgreSQL integration test or CI workflow step has executed. The previously observed GitHub Actions jobs failed before step creation; no test success is claimed.
- Security boundary: HMAC and digest verification establish server-key-backed record integrity and identity binding, not that an external real-world operation occurred, that a source is independent, or that research claims are true. No HMAC secret is exposed to clients. PR #52 remains open and unmerged; no deployment or external action.
- Next: run the focused task-evidence/task-lifecycle tests and TypeScript check in a functioning runner, then inspect the task-result read APIs to ensure they do not independently present unverified evidence as verified.


## 74. Owner-authenticated verified task-result retrieval (2026-12-06)

- Inspected task-result surfaces after Milestone 73. The execution POST returns the newly generated deliverable; legacy workspace reads expose cached task status/deliverable fields but do not expose the stored HMAC receipt or evidence payload. The durable result itself is stored in `task_executions.result_json`.
- Added `getVerifiedTaskExecutionResult(uid, email, taskId)` in `src/db/users.ts`. It scopes the query to the authenticated owner's user row and exact task ID, selects a completed execution, and reruns the stored-result verifier before returning any result bytes.
- Added owner-authenticated `GET /api/jerry/tasks/:taskId/result`. It returns the deliverable and bounded research artifact only after receipt, digest and identity checks succeed. On integrity failure it returns a generic 503 and does not return the artifact or describe it as verified; absent results return 404.
- Response labels the scope as integrity verification and explicitly states that this is not proof of external real-world action or research truth. The HMAC signature itself is not returned to the client.
- Commits on PR #52 branch: database retrieval helper `1bd7a8dc2c722a1a5692a428b775b0377c2982ea`; owner-only route `bea2b03fe44eb808780d3e03076d9625773c8a46`; import correction `16b10c1a904fbb05998c4bcaca0035ab71821ccb`.
- Re-fetched the modified database helper and route and confirmed the query is owner-scoped, the stored-result verifier is called before response, and the route does not return a result on verification failure. No route-level integration test, TypeScript check, PostgreSQL test or runtime test has run.
- Remaining limitation: existing legacy workspace-state reads still contain cached task status/deliverable fields; this new endpoint is the authoritative integrity-verified read-back path. A subsequent UI integration should use this endpoint before presenting stored research evidence as freshly verified.
- PR #52 remains open and unmerged; no deployment or external action. Next: integrate the verified-result endpoint into the task detail UI and run focused tests/typecheck in a working runner.


## 75. Tasks UI integration with verified research execution (2026-12-06)

- Replaced the task UI's outdated execution request body. It previously posted a title/description/category payload to `/api/jerry/execute-task`, while the secured server route requires a durable server-owned task ID and idempotency key. The old UI request could not satisfy the current endpoint contract.
- `src/App.tsx` now admits eligible research tasks through authenticated `POST /api/jerry/tasks`, with bounded task brief, zero financial impact, zero expected revenue and no approval bypass. Non-research categories are explicitly not dispatched by the current read-only research adapter.
- Admission idempotency is stable across retries and remains stable after the server task ID replaces the temporary client task ID. Execution has its own stable idempotency key and sends the server-issued task ID to `POST /api/jerry/execute-task`.
- After execution reports completion, the UI immediately calls the owner-authenticated `GET /api/jerry/tasks/:taskId/result`. It only marks the task completed locally after the response says `integrity_verified`; if read-back verification fails, the UI does not apply a local completion or revenue fallback.
- Added `onFetchVerifiedTaskResult` to `TasksRecovery`. Completed task cards can explicitly refresh verification and inspect the stored research artifact in a bounded scrollable detail area. The UI displays the integrity-verification scope and its limitation that record integrity is not proof of real-world action or research truth.
- Commits on PR #52 branch: `ab3dbd8c69af5a72339fa2d1715f11163a8c1e6d` (server-backed admission/execution/read-back), `7952e7b10a632c7b188eb43b79bbe563d0e3b74e` (verified evidence display), `096d53ed068948b8160fb360eadc09ca064f7d15` (stable admission idempotency), `470d4840824c5c39e9f893fa5b5dbd8b8ae11fe3` (research request boundary).
- Source re-fetch and inspection only. No Vite build, TypeScript check, component test, browser test, PostgreSQL integration test, live Tavily request or Android build has executed. CI runner provisioning remains blocked before workflow steps; no passing result is claimed.
- Safety/feature boundary: current adapter supports read-only research only. Operations, finance, outreach and engineering categories are not executed by this adapter; no revenue, payment, wallet transaction or external commitment is created. PR #52 remains open and unmerged; no deployment.
- Next: obtain a functioning CI runner, run typecheck/build/tests, then test authenticated research task admission → execution → verified result display end-to-end against the configured backend.


## 76. Server-authoritative task queue admission and approval (2026-12-06)

- Changed the task creation flow from local-first queueing to authenticated server admission. `handleCreateTask` now posts the bounded task brief to `POST /api/jerry/tasks` and adds it to the visible queue only after the server returns the durable task and any generated approval request.
- The task creation idempotency key is derived from the client task's stable key and stored on the returned server task. Retries preserve the same admission identity.
- The UI awaits task admission for both custom tasks and preset tasks. Failed admission is reported and does not create a local-only task that appears durably queued.
- Server-generated approval requests are added to the Approval Center state. The task's Approve/Reject controls now call the authenticated `POST /api/approvals/:id/decision` endpoint with a stable idempotency key, and update the local view only after the server confirms the decision.
- The execution handler locates the already-approved task authorization and includes its exact approval ID when required. It avoids replaying task admission for server-issued task IDs; this prevents an idempotent creation replay from returning an old pending approval snapshot and overwriting a newer approved task state.
- Legacy locally-created task records are still admitted server-side on their first eligible research execution; the same original task idempotency identity is preserved.
- Commits on PR #52 branch: `addf57ca4ba8c1734a854a5992844cb7c3e5953a` (durable task admission), `b87e62274088302bead23ee4ac49b62f7da53d3d` (async UI admission), `271997d496241f0d4ff433fac1e9336c37f6934c` (server approval decision), `34316b5d875ccd6b82314358e144632bd523f28a` (UI awaits approval), `cf7cd2df3c2edfa8e87d8364ed4f23421849adc9` (approved authorization binding), `701bfd1a16f7c485ecd3ca183d3329554f8e2270` (avoid stale admission replay after approval).
- Source re-fetch/inspection only. No Vite build, TypeScript check, UI test, browser test, PostgreSQL integration test or live task execution has run. CI is still failing before any job steps are created.
- Security boundary: financial-impact/revenue tasks remain pending until the server approval route records an owner decision. The currently registered adapter remains read-only research only. No external commitment, payment, settlement or revenue realization is created by this flow.
- Next: validate approval-to-execution idempotency and task-state consistency in a working test runner; then exercise the complete authenticated workflow with the configured backend and research provider.


## 77. Approval-state retry boundary correction (2026-12-06)

- Follow-up review found the server-approval branch in the task UI could also catch an already-approved task being resumed from an interrupted state. That would incorrectly search for a still-pending approval and block recovery.
- Narrowed the server approval-decision call to tasks whose current state is specifically `awaiting_approval`. Rejected/approved decisions still go through the authenticated server endpoint; already-approved interrupted tasks no longer attempt to re-decide a consumed approval.
- Commit on PR #52 branch: `37d6e70c5f18595a5befa1aea625ca4cd0799967`.
- Source inspection only; no typecheck, runtime test or CI step has run.


## 76. Task UI authority and financial-label hardening (2026-12-06)

- Corrected task admission so `handleCreateTask` persists the task to the authenticated server workspace before adding it to the visible local queue. Server-generated task ID/status and any pending approval request are used as the UI record; network or admission failure leaves the task out of the local queue.
- The task form and preset creation handlers now await the server admission result and surface failures rather than implying a task was queued when only local state changed.
- Corrected task-card revenue semantics: expected revenue is labeled **forecast only** until a positive `realizedRevenueUsd` value exists; only that realized field is labeled verified realized revenue. This prevents expected revenue from appearing as earnings.
- Execution controls now appear only for `research` tasks, the only supported server adapter. Queued/running non-research tasks show an explicit “Adapter not enabled · no execution” state. The approval action is labeled “Approve Task” rather than “Approve & Run”, because approval is a separate authorization decision and does not itself execute the task.
- Commits on PR #52 branch: `addf57ca4ba8c1734a854a5992844cb7c3e5953a`; UI boundary and forecast labeling `795c1fb7359ab65f4c639e2262800ee004067f49`.
- Source inspection only. No TypeScript check, Vite build, component/browser test, database integration test, live adapter execution or Android build has run. CI runner provisioning remains unverified; no passing result is claimed.
- PR #52 remains open and unmerged; no deployment. Next: inspect task status refresh and approval UI after server decisions, then get a functioning runner to run focused checks.


### Milestone 76 follow-up — approval and interrupted-research retry correctness

- Restricted the UI task-status handler so it can only submit a server-backed owner decision for a task currently awaiting approval. It no longer locally fabricates running/completed/interrupted/rejected states through this handler.
- Approval decisions are posted with a deterministic idempotency key; the UI requires the server to return the authoritative updated task and approval before updating local state.
- Interrupted research now retries through the real execution handler instead of merely changing local status. Each attempt uses a deterministic key incorporating the server task ID and server-maintained attempt count: network retries of the same attempt reuse the same key, while a later retry after durable interruption receives a new key. This matches the server rule that interrupted research may retry with a new idempotency key.
- Removed the old “Simulate Interruption” control, which only changed local UI state and did not cancel or interrupt the durable server execution. Non-research interrupted tasks display reconciliation required and cannot be retried by this adapter.
- Related commits: approval flow `34316b5d875ccd6b82314358e144632bd523f28a`, `271997d496241f0d4ff433fac1e9336c37f6934c`, `cf7cd2df3c2edfa8e87d8364ed4f23421849adc9`, `701bfd1a16f7c485ecd3ca183d3329554f8e2270`, `37d6e70c5f18595a5befa1aea625ca4cd0799967`; status/idempotency hardening `726878b1807f7d41ff138241bd656f7cb800716b`; retry UI `f8d331399a18707e29a6c23b7fa2fd91e2310fe2`; unused-control cleanup `7d02bbe73429301db31312d4bfd6512127feb23d`.
- Re-fetched App, task component, server approval route and database execution admission. Source inspection confirms approval is consumed transactionally by `startTaskExecution`, and only a fresh unused approval bound to the task can authorize a protected task. No runtime tests, typecheck, build, DB integration or phone tests have run.



## 77. Durable research result read-back integrity audit (2026-12-06)

- Re-fetched the current PR #52 branch versions of `src/lib/taskExecutionEvidence.ts`, `src/db/users.ts` and `server.ts`.
- Confirmed `GET /api/jerry/tasks/:taskId/result` is owner-authenticated and queries the completed execution by the authenticated user's database identity plus task ID. Before returning the result, `getVerifiedTaskExecutionResult` calls `verifyStoredTaskExecutionResult`.
- The stored-result verifier recomputes the artifact payload SHA-256 digest, recomputes and timing-safely compares the server HMAC, validates the output digest, checks the configured adapter allowlist, and binds owner UID, task ID and execution ID to the expected authenticated request and durable execution record. Invalid stored evidence is not returned as integrity-verified.
- The verifier also bounds payload/output sizes, rejects malformed digests/signatures and rejects invalid or future completion timestamps. The verified scope is integrity and identity binding only; it does not establish publisher authenticity, real-world side effects or truth of research claims.
- Confirmed task attempt count is incremented transactionally by `startTaskExecution`. Found a UI consistency defect: after an interrupted attempt, the UI could still hold the pre-increment task snapshot and derive the old idempotency key, causing the server to correctly replay/reject the existing interrupted execution rather than start a new attempt.
- Corrected `src/App.tsx` to refresh authenticated `GET /api/state` before executing an already server-issued task, use the latest durable task attempt count and approvals, and fail closed without dispatch if the refresh fails or the task is no longer present.
- PR #52 branch commit: `4bd0962260005d19bbd317d8e77222e59190b38c`.
- Source-level inspection only. No TypeScript check, unit/integration test, build, live provider execution or Android test has run. PR #52 remains open/unmerged; no deployment or external action.
- Next: inspect other task entry points for legacy local-only completion/approval shortcuts, then run focused lifecycle tests and typecheck once a GitHub Actions runner can execute workflow steps.


## 78. Server-authoritative overview approval and stale-task reconciliation (2026-12-06)

- Continued the task lifecycle audit and found two remaining UI-only paths in `src/App.tsx`: the overview approval callback locally changed a task to `running` and wrote a success memory without consuming the server approval; the “Resume Interrupted Tasks” control used a local helper to rewrite task statuses without reconciling durable execution records.
- Replaced overview approval with the same authenticated server approval-decision handler used by the task queue. If the server decision fails, no local approved/running state is fabricated and the UI returns to the task queue for review.
- Replaced local recovery mutation with authenticated `POST /api/jerry/tasks/recover`. The UI now applies only the returned server task list and reports the number of stale executions reconciled. The control is relabeled “Reconcile Stale Executions”; it no longer claims that interrupted work was resumed.
- Updated `TasksRecovery` to await the server reconciliation call, handle failure explicitly, and show the count of running tasks rather than mislabeling interrupted tasks as resumable.
- Removed the obsolete local `recoverInterruptedTasks` import from `App.tsx`.
- PR #52 commits: `7a84fe08bb9a2dfe6f37563c37b9e2d2a76e3471` (server-backed overview approval and recovery), `19eba084a1d923b39dc83f35658e11c42a962a16` (async reconciliation UI), `ebd1123198714f0cb1bdaf8c301dcbb7f1c08c2f` (remove obsolete local recovery helper).
- Source inspection only. No typecheck, unit/integration tests, build, database integration, live provider execution or Android tests have run. CI runner provisioning remains blocked before workflow steps. PR #52 remains open, draft and unmerged.
- Next: audit remaining legacy financial/daily-profit entry points and remove any local success claims that are not backed by server task execution or verified settlement records.


## 79. Daily-profit and learned-opportunity execution boundary (2026-12-06)

- Audited the older daily-profit and learned-opportunity UI paths against the currently enabled server adapter, which is read-only research only.
- Removed the legacy daily-profit handler that submitted an unsupported `operations` task and then locally marked a seeded task as completed, set a hard-coded $1,125 projected-revenue figure, and advanced the daily-run marker. The handler now fails closed with an explicit explanation; it does not dispatch, mutate task status, create a revenue forecast, or update a daily completion marker.
- Removed local learned-opportunity “execution” and rotating-mix simulation paths that incremented execution counts or marked work adopted without an operations adapter. Corresponding UI execution controls are disabled and labeled as unavailable.
- Changed opportunity “Queue Task” to await authenticated server admission as a non-financial, read-only `research` task with zero financial impact and zero expected revenue. It does not authorize spending, operational execution or external commitments. The UI reports the server admission result only.
- Corrected the asynchronous queue callback contract in `SelfGrowthStudio`; it now awaits the server admission result rather than reading `Promise.ok` synchronously.
- PR #52 commits: `0522c15cada1b73eccfb9c017b6fced3a47577fa` (daily-profit fail-closed), `8b074ff0f96eade4af3c152a66097315fc17dc89` (remove local learned execution simulation), `50a40aa8fe1805780437958f4887b54631790276` (server-admitted research review tasks), `5f8a57627ac8037c5914aaa0fdbb19a0edc638a7` and `48d60bf1bca2d259e96c3b4a06de9e49d8b57afa` (disable/remove unsupported overview execution control), `d8272b8a6f59c3210b6529fdd7392b5bd5cee684` and `36466d058926eedf7558029d5411c8c98ee0a2ba` (remove obsolete execution callbacks), `5b34ada1341e9286d89c7dad4a99195514090c3a` (async research-review UI), `4c2d44d68379c54de83c2095d5797c63aa21d621` (avoid unsupported discovery status mutation).
- Source inspection only. No TypeScript check, unit/integration tests, build, database integration, live provider execution or Android test has run. CI runner provisioning remains blocked before workflow steps. PR #52 remains draft/open/unmerged; no deployment.
- Next: inspect server-admitted research queueing, goal binding and UI result labels; then obtain a functioning runner for focused typecheck/tests.

- Additional audit: `executeRevenueTask` never creates a wallet transaction, but its positive-projection checkpoint text incorrectly claimed that business revenue had been recorded in Jerry Wallet. Corrected the checkpoint to explicitly label the amount as a projected opportunity and state that no verified settlement or wallet credit was created. Commit: `af8506d89e6ac77c5b0ec30e961e9a5cd9658f16`.


## 80. BTC settlement, USD valuation and Profit Reserve audit (2026-12-06)

- Traced the authenticated `POST /api/wallet/commands/record-income` path, Bitcoin evidence validator, settlement approval transition, reconciliation route, wallet journal and authoritative revenue calculator on PR #52 head `af8506d89e6ac77c5b0ec30e961e9a5cd9658f16`.
- Positive finding: incoming settlement admission is limited to BTC / Bitcoin Mainnet, requires a 64-hex txid, matches the transaction's outputs exactly to configured workspace receiving addresses and the submitted satoshi amount, checks the transaction status and current tip, and requires at least six confirmations. Duplicate tx hashes are rejected within the authenticated workspace. Owner approval is a separate step; the settlement status helper only confirms a record with complete finality evidence. Journal posting is separately idempotent, and reconciliation can mark a transaction reorged and reverse its journal entry.
- Critical limitation found: the income-recording route creates the transaction with no `usdValue`, `usdValuationAt` or `usdValuationSource`. The settlement approval transition only changes status; it does not obtain or attach an authoritative USD valuation. The revenue calculator excludes records without a positive `usdValue`. Thus the reviewed path can establish a BTC ledger settlement after approval, but it cannot currently turn that settlement into verified USD business revenue.
- Profit Reserve finding: the audited settlement, approval and wallet-journal path contains no settlement-derived, idempotent Profit Reserve credit. `profitReserveUsd` exists as workspace state, but this audit did not find a server-side credit transaction tied to a verified settlement. It must not be inferred from projected revenue or a UI balance.
- Scope limitation: the current wallet type and settlement route support BTC only. ETH, USDT and USDC are not independently verified or credited by this flow. No real transaction or payment was initiated.
- No source change was made in this milestone because adding an arbitrary price or a workspace-state increment would manufacture financial truth. Next implementation should add a trusted, timestamped valuation record bound to the exact verified satoshi amount and settlement identity, then a separate double-entry, idempotent reserve allocation/credit with reorg reversal and audit history. The owner must explicitly authorize the reserve allocation policy before funds are assigned to a reserve.
- Source inspection only: no typecheck, tests, database integration, live blockchain request, valuation-provider test or Android verification has run. PR #52 remains draft/open/unmerged; PR #54 remains the separate progress-ledger branch.


## 81. Remove fabricated financial seed records (2026-12-06)

- Inspected new-workspace bootstrap and the server-owned financial merge boundary. Ordinary client workspace PUTs already preserve authoritative `walletAssets`, `externalWallets`, `transactions`, `profitReserveUsd`, approvals and wallet sync metadata; client-supplied values cannot overwrite these fields through that route.
- Found the default `INITIAL_JERRY_STATE` still seeded a $1,450 Profit Reserve, two historical profit entries, a 0.145 BTC holding with a hard-coded BTC price and a hard-coded receiving address, three ventures with monthly revenue/expense/customer figures, three closed-sales reports and three active income streams. None of these records were backed by the verified settlement ledger.
- Removed those fabricated financial seed records for newly initialized workspaces: reserve starts at $0; daily profit history, wallet assets, ventures, sales reports and income streams start empty. Real business ideas/opportunity research remain separate from realized revenue.
- Added `src/lib/financialSeedSafety.test.ts` and registered it in the package test command. It asserts new workspaces contain no fabricated reserve, holdings, profit history or business revenue records.
- Commits on PR #52 head: `984c6c8b422a9f11d817c6ca2e49b29f6d4ed375` (remove seeded reserve/profit history/BTC holding), `a2551b60ab2e3ece398c01ab36d7644810940af7` (add regression test), `9f2392732e16b1210518e636b0543bff2b82941d` (register test), `ef912e4bb8f1610108d9f8ec08937de8cab6597b` (remove sample venture/sales/income rows), `859dddadac96d29e4e41084a95ccda29007ec680` (extend regression assertions).
- Important limitation: this changes bootstrap defaults only. Existing persisted workspaces are not silently rewritten; any legacy seeded records already stored need a separately reviewed, narrowly fingerprinted migration so genuine owner data is not deleted or altered.
- Source inspection only. The regression test, typecheck, build, DB integration and Android tests have not executed because GitHub Actions jobs continue failing before workflow steps. PR #52 remains draft/open/unmerged; no deployment or real financial action.
- Next: design a safe migration/read-model for legacy demo financial rows and implement verified timestamped BTC/USD valuation; do not create Profit Reserve credits until the owner approves a reserve-allocation policy.


## 82. Refresh Bitcoin finality before owner settlement approval (2026-12-06)

- Found that the general approval endpoint previously changed a pending settlement to confirmed using only the six-confirmation evidence captured when the settlement was first submitted. An owner could leave a settlement pending, and the approval route itself did not refresh chain status before accepting approval.
- Added `src/lib/settlementFinalityPolicy.ts`: an approval can pass only when the transaction remains pending and bound to that approval, has complete BTC Mainnet evidence, and the latest Blockstream status still reports the exact same block height/hash with at least six current confirmations.
- Updated `POST /api/approvals/:id/decision`: for pending settlement approvals only, it obtains a short execution lease to read the owner workspace and reserve provider operations, releases that lease for the HTTPS status/tip requests, checks the dispatch epoch, and rejects approval with a reconciliation-required response if the transaction disappeared, changed block, lost confirmations or the provider response is unavailable. The final approval/state commit remains under the shared execution lease. Non-settlement approvals and idempotent replays retain their existing flow.
- Added `src/lib/settlementFinalityPolicy.test.ts` for unchanged finality, changed block/reorg, disappeared/unconfirmed transaction, insufficient confirmations, approval binding and incomplete stored evidence; registered it in `package.json`.
- Commits on PR #52: `7e08a958b494f72b249c6d03fc5f4b51b812a407` (policy), `db5dab4561fe621df5fa6150ace6b30473a5b79e` (tests), `e8f1acd12244fe0748c66ddaf955509a51ffc2c0` (approval-route integration), `99e588a7d173db31c281b32a308da52b91376b7d` (transport failure handling), `f9155dfc625e3e31a08fdc871f5ae3599a1142f0` (test registration).
- This reduces stale-evidence approval risk but cannot eliminate a chain reorganisation occurring after the finality refresh and before/after database commit. The independent reconciliation/reversal path remains required. No transaction or payment was initiated.
- Source inspection only. No tests, typecheck, build, DB integration, live Blockstream request or Android verification has run. The latest Android workflow is queued; no passing result is claimed. PR #52 remains draft/open/unmerged.
- Next: verify the finality approval flow with mocked HTTP/DB integration tests and then design timestamped BTC/USD valuation using a documented trusted source. Do not credit Profit Reserve until the owner approves a reserve-allocation policy.

- Follow-up hardening: transport/dispatch exceptions during the finality refresh now preserve the emergency-stop response (HTTP 423) instead of being mislabeled as provider unavailability (HTTP 503). Commit: `c49395436fc33b97ec16f9852e5179bf3ef0c8bd`.


## 83. Protect legacy financial history from client workspace sync (2026-12-06)

- Continued the legacy financial-data migration audit. The existing merge policy already preserved server-owned wallet balances/assets, external wallet links, transactions, Profit Reserve, approvals and wallet sync metadata, but it still accepted client-provided `dailyProfitHistory`, `dailySummaryReports`, `ventures`, `salesReports`, `incomeStreams` and `dailyDiscoveries`.
- This meant a legacy workspace PUT could repopulate removed demo records or submit fabricated profit/sales figures, even though the core wallet ledger was protected.
- Updated `mergeClientWorkspaceState` to preserve all six collections from authoritative server state during ordinary client sync. Approved reset continues to use the dedicated reset baseline; ordinary UI sync cannot author financial history. New business/revenue records require a future dedicated server command.
- Added a regression test that attempts to inject a $50,000 daily profit, summary, venture, sale, income stream and discovery earnings, and verifies the authoritative empty collections and $0 reserve remain unchanged.
- Commits on PR #52: `cb860cff972ac46b17da37494e50cbdb5797e485` (server-owned merge boundary), `387d9f2d39d1434beb4229c5ddf74dc907c366fe` (forged financial history regression test).
- Existing persisted records are preserved as-is, not silently erased or rewritten. This blocks further client fabrication but does not automatically distinguish old demo data from genuine historical owner records. A migration must classify records by trusted provenance and require owner review before any legacy record is archived or relabelled.
- Source inspection only. No tests, typecheck, build, DB integration or Android verification has run; CI jobs continue failing before workflow steps. PR #52 remains draft/open/unmerged. No production data migration or deployment was performed.
- Next: add explicit provenance/read-model separation for legacy sample records, then implement a trusted, timestamped BTC/USD valuation source bound to the verified settlement identity. Reserve credits remain blocked pending owner policy approval.


## 84. Remove fabricated BTC price fallback and capture optional settlement valuation (2026-12-06)

- Found an unused server helper that returned a hard-coded BTC/USD price of `88400` when Coinbase was unavailable, labelled it `Cached Market Snapshot`, and stamped it with the current time. Removed the helper so no code path can claim that invented fallback is live/cached market data.
- Added `src/lib/btcUsdValuation.ts` with strict Coinbase BTC/USD response validation (base BTC, quote currency USD, positive decimal spot, positive finite settlement amount and valid capture timestamp), USD-cent rounding and explicit source/timestamp fields. Added `btcUsdValuation.test.ts` for valid quote, malformed/wrong asset/wrong currency/zero price and invalid amount/time cases; registered it in the package test command.
- The BTC income-recording route now reserves a fourth external operation and requests Coinbase BTC-USD spot after independent Bitcoin payment/finality verification. When the quote is valid and the execution epoch remains current, the pending settlement records `usdValue`, `usdValuationAt` and `usdValuationSource`. If the provider is unavailable or malformed, the verified BTC settlement may still be recorded, but its USD valuation remains absent; no fallback amount is invented. The captured spot is a Coinbase reference quote at record time, not historical block-time pricing or proof of business revenue.
- Wallet sync now validates BTC/USD base/currency before refreshing the price. A stale stored value is labelled `Unverified stored price` when no valid quote is available; API response returns null for the current price and separately reports `priceUpdatedAt`. Added optional `WalletAsset.priceUpdatedAt` so a chain sync timestamp cannot masquerade as a price timestamp.
- Commits on PR #52: `6beafab7b45c322a927360940a8d8b6240d85f58` (valuation parser), `08c4409dde8af472d869b32ef80d98910de151a1` (tests), `e85d2be24ae8a6dd71516334d8b7fab725cec3a7` (rounding assertion), `3adbc97bb65f7d8144d24f2815be7c65028c9897` (settlement route + remove fabricated fallback), `f9dee75fcb92368c39e93589cae98ec2501101bb` (test registration), `0001b96c709bf7ba36aa11b795d1d151fac3f0d6` (price timestamp type), `1990853c20e89f7694362bdf09325eb11f414374` (wallet sync stale-price semantics).
- No Profit Reserve credit was added: a single provider's reference spot quote is valuation metadata, not an approved reserve-allocation policy. USD revenue remains subject to settlement owner approval and ledger rules. Existing stored legacy values are not automatically erased.
- Source inspection only. No tests, typecheck, build, live Coinbase/Blockstream request, DB integration or Android verification has run. PR #52 remains draft/open/unmerged; no production migration or deployment.
- Next: verify the authoritative revenue calculation consumes only owner-approved, non-reorged settlements with a valid valuation, then design a double-entry reserve allocation policy for owner review.


## 85. Remove dashboard reserve fallback and require verified BTC for profit reporting (2026-12-06)

- Found `WalletDashboard` still defaulted a missing `profitReserveUsd` prop to `1450`, so a dashboard with no reserve value could display fictional saved profit even after the workspace seed was corrected. Changed the default to `0`.
- Found `calculateAuthoritativeRevenueUsd` and daily growth aggregation accepted a confirmed-looking BTC business-revenue row with a USD value even when `isVerifiedOnChain` was false/absent. Both calculations now require explicit `isVerifiedOnChain === true` in addition to confirmed status, BTC business-revenue type and positive captured USD valuation.
- Updated the portfolio seed test to assert a new workspace with empty wallets, income streams and reserve reports zero financial holdings/revenue. The separate portfolio accounting test still tests a deliberately supplied $1,450 reserve as an isolated calculation fixture, not as seeded user money.
- Updated revenue fixtures to include explicit chain-verification state and added a regression test proving a confirmed-looking 0.1 BTC / $9,000 record without chain evidence contributes $0 verified revenue.
- Commits on PR #52: `a68974b4a747777d17160cad18916bdca46317fb` (dashboard reserve default), `6a601ab7816f17e7f2754671341743660b850e23` (verified-revenue predicates), `64e365412a074fe77c6407ef80955947cfd496f5` (portfolio/revenue test fixture updates), `9396f363009f428d4b4f357a26269e2cdc506502` (unverified revenue regression).
- Source inspection only. No tests/typecheck/build/database integration/Android verification has run; CI jobs fail before steps. PR #52 remains draft/open/unmerged; no production migration/deployment or financial action.
- Next: inspect all reporting and reserve consumers against the durable double-entry journal, especially whether `profitReserveUsd` is a display-only workspace bucket or has a genuine balanced journal account/credit/reversal lifecycle. Keep reserve credit disabled until the owner explicitly approves an allocation policy.


## 85. Remove remaining reserve fallback and require verified settlement evidence for revenue (2026-12-06)

- Found `WalletDashboard` still defaulted a missing `profitReserveUsd` prop to `1450`, contradicting the zero-reserve new-workspace baseline. Changed the UI fallback to `0`.
- Tightened `calculateAuthoritativeRevenueUsd` and daily profit-history aggregation: a BTC transaction now contributes to realized revenue only when it is confirmed, a business-revenue transaction, BTC, explicitly `isVerifiedOnChain === true`, and has a positive finite USD valuation. This prevents a task marked completed or a client-shaped transaction from becoming realized revenue merely because it has a positive `usdValue`.
- Updated the task-settlement profit-goal test: a completed task without verified on-chain settlement evidence is excluded from actual revenue. Updated historical test fixtures that represent verified BTC settlement evidence. Added/retained a negative test for a client-shaped record with `isVerifiedOnChain: false`.
- Commits on PR #52: `a68974b4a747777d17160cad18916bdca46317fb` (zero reserve UI fallback), `6a601ab7816f17e7f2754671341743660b850e23` (verified settlement requirement), `9396f363009f428d4b4f357a26269e2cdc506502` (verified-fixture updates), `60dfbfa5c4e5f929cad8f57cd166e8c66380eaa8` (unverified task-revenue expectation).
- Rechecked seed data: new workspace `profitReserveUsd: 0`, empty profit history, no seeded wallet balance or business revenue records. Existing saved owner records are not rewritten by these UI/reporting changes.
- CI triggered on the latest head, but both workflows failed before creating steps: Android job `146024316624` and CI job `146024319185` returned `steps: null`. Therefore no automated test, typecheck, build, Gradle, APK or emulator verification ran. PR #52 remains draft/open/unmerged; no deployment or financial action.
- Next: review the full financial dashboard's remaining projected-versus-realized labels and add server-side revenue provenance checks at the durable ledger read boundary, then propose a separate Profit Reserve allocation policy for owner approval.


## 86. Separate financial planning estimates from realized financial facts (2026-12-06)

- Audited the Overview and Wallet dashboards after the server-owned financial merge and settlement verification work. Found several UI claims that overstated implementation: Overview described an executable daily routine that would supposedly complete four revenue services and credit Bitcoin Profit Reserve, despite the server handler being deliberately fail-closed; Wallet described reserve as daily earned profit; and monthly income-stream aggregates were labelled as realized net profit.
- Removed the misleading daily revenue-autopilot execution button and success copy. Replaced it with an explicit notice that revenue execution and Profit Reserve allocation are not enabled, and that playbook amounts are planning estimates only.
- Relabelled income-stream aggregates as projected monthly gross/net figures. Updated daily/weekly/monthly goal indicators to state they combine projected run-rate with verified settlement receipts and are planning indicators, not proof of realized profit. Updated the Wallet reserve explanation to say it is an owner-authorized ledger balance with no automatic credits. Changed the holdings label from "invested principal" to tracked wallet asset value.
- Updated the daily summary caption so it does not promise that reports always contain live profit; financial figures are shown only when verified-ledger supported.
- Added type documentation that `IncomeStream.monthlyRevenueUsd` and `monthlyExpenseUsd` are planning estimates, not collected revenue or posted expense-ledger entries.
- Extended the workspace merge regression test to attempt forging a server-owned pending BTC settlement as confirmed, verified and valued at $999,999. The test asserts that generic client workspace sync cannot replace the authoritative transaction record, alongside the existing fake reserve/profit/sales/venture injection checks.
- Commits on PR #52: `1b79118fa81d073438c3bb1e31a4e8d3e3dac8a3` (remove daily autopilot claims), `c6dc388b8e5c95d10b0a4ebb75b515941f1d2504` (Wallet labels), `504822722e6e7a41d31df0919faedba53fc7632c` (Overview labels), `77253fda53ee11848b86ad7dd2f3f60543ee5c6b` (holdings terminology), `c769ae4cfdb58da728d4d4639bce2b379a179489` (projection documentation), `b033d5de32c74404720a82431f4f19ce20b3f098` (PortfolioSummary comments), `3d083d244007b0d4ba22053bf446bcba9a1000e2` (settlement forgery regression test), `bcbf14467a3ab7dec80b62bf9529d339e7bdf3cb` (IncomeStream estimate documentation).
- Source review only. No tests/typecheck/build/runtime/database or Android verification has run. PR #52 remains draft/open/unmerged; no deployment, live financial transaction, or reserve movement.
- Next: implement a dedicated server-side realized-revenue read model sourced only from the durable ledger and finality/approval state; keep legacy summary reports marked unverified until recomputed from that read model. Profit Reserve remains separate until owner approves an allocation rule.


## 87. Server-side realized-revenue read model (2026-12-06)

- Added `src/lib/realizedRevenuePolicy.ts` as a strict eligibility gate. A record contributes only when it is a confirmed BTC business-revenue settlement on Bitcoin Mainnet, explicitly marked on-chain, bound to an owner-approved settlement request, has at least six confirmations and valid transaction/block hashes, has a positive record-time Coinbase BTC/USD valuation captured within 15 minutes of the settlement record, and has matching unreversed journal evidence. Duplicate transaction hashes are counted once. The read model reports all-time, today, rolling-seven-day and month-to-date USD totals, transaction count and excluded count.
- Added six source-level policy tests covering positive eligibility, wrong asset/network/type, pending/unverified/insufficient finality, missing owner approval, absent/invalid/stale valuation, missing journal proof, and deduplication/period totals.
- Added `getVerifiedRealizedRevenueForUser` to `src/db/financialReconciliation.ts`. It reads normalized owner-scoped ledger rows, binds them to the matching transaction and approval objects in the server workspace JSON, and verifies exactly one active posted journal generation. The journal proof is bound to the transaction's current journal cycle and verified block hash, requires the matching satoshi amount in both the BTC wallet debit and settlement-income credit, and excludes any journal entry with a posted reversal.
- Added authenticated, read-only `GET /api/wallet/realized-revenue` with `Cache-Control: no-store`. The endpoint returns only the server-calculated aggregate with source label `verified-ledger-and-journal`.
- Registered the new policy test in `package.json`.
- Commits on PR #52: `c3592ee3327a89b70c41640e26f4f723b260a9ff` (eligibility policy), `ccb5865748c85f59b2cdf01bf9968f6cbc8ea900` (policy tests), `d9747325ed5728589fdc538bbf64c136a0d73326` (durable ledger/workspace/approval/journal read), `be469dad1b8a57d59e4a06592fe5cff9e7fa179d` (authenticated API), `2f98f5a2095b32794600ec00136b8102123f7280` (bind journal proof to current block generation), `f7573a53c13834215cee563890eb7767d7825782` (register tests), `2da63f3536a09f199643ef8c0fd03947b4bc2bd0` (safe numeric journal comparison).
- Important limitation: the Overview/Wallet UI still uses its existing local transaction calculation and is not yet wired to this new endpoint. The endpoint is a separate authoritative server read path; UI integration is the next milestone. This read model is not a real-time Bitcoin re-poll; it uses the latest server-recorded verification and reconciliation state. Reorg reconciliation remains necessary.
- Source inspection only. No Node tests, TypeScript check, build, SQL integration test, live database query, API request, Android build or device verification ran. No financial transactions, reserve credits, deployment or merge.
- Next: wire dashboard settled-revenue figures to this authenticated endpoint and fail closed when it is unavailable; keep projected income-stream run-rate visually separate. Then add DB integration tests for approval binding, current journal generation, reversal exclusion and tenant isolation.


## 88. Connect Overview and Wallet to server-verified revenue (2026-12-06)

- Connected the authenticated app to `GET /api/wallet/realized-revenue`. Requests use the current Firebase ID token, GET/no-store semantics, and validate the exact response source plus finite non-negative aggregate/count fields before accepting the result.
- The fetch is repeated when the authenticated workspace's transaction or approval collections change, so newly recorded or owner-approved settlement state triggers a fresh server read. Effect cleanup prevents an old account/request response from overwriting newer UI state.
- Added separate "Verified Realized Revenue" summaries to Overview and Wallet for today, rolling seven days, month-to-date and all-time. They display only the server response and show an explicit unavailable state with no realized total when the request fails or validation rejects the response.
- Clearly separated the server totals from the existing client-side planning indicators. Wallet's monthly/weekly/daily goal bars are now explicitly local planning indicators, not the authoritative verified-ledger total.
- Corrected the documentation above the old client-side `calculateAuthoritativeRevenueUsd` helper: it is a historical workspace/planning helper and does not independently validate owner approval or posted/reversed journal generations. Actual financial totals must come from the authenticated server endpoint.
- Commits on PR #52: `4bc068ea3eff63ed2fa322795e640646fc75526f` (authenticated fetch and validation), `d571402dee3e06770bed597ede33a97589dd245f` (Overview verified revenue panel), `d73366c19d171d581d772b27595327e107f7a30a` (Wallet verified revenue panel), `1c5c4dd15c762dc3e14abdb171231f3934cb953d` (refresh after transaction/approval changes), `acc46516829b91b1690c395cfc2f65392ab291fc` (Wallet planning labels), `add354cd9374ad2521f9d8cf1fee7380417815f9` (Overview planning labels), `e38a877d0f3356dd9e56524ea45c37cdc8a86cb3` (client helper scope documentation).
- UI integration is source-complete but not runtime verified. The server endpoint still reflects the latest recorded Bitcoin verification/reconciliation state; it does not live re-query Blockstream. No periodic background refresh is implemented; fetches occur at authenticated workspace load and when transaction/approval collections change.
- No Node tests, TypeScript check, build, SQL integration test, live DB/API request, Android build or device verification ran. No financial transactions, Profit Reserve credits, deployment or merge.
- Next: add DB-backed integration tests for the new query (approval linkage, journal generation and reversal handling, malformed workspace JSON, duplicate ledger records and owner/tenant isolation); then run CI once hosted jobs expose actual steps. Do not enable Profit Reserve credits without a separately approved accounting policy.


## 89. Add database integration coverage for verified realized revenue (2026-12-06)

- Added opt-in PostgreSQL integration suite `src/db/realizedRevenue.integration.test.ts`, guarded by `JERRY_REALIZED_REVENUE_TEST_DATABASE=1`, a non-production environment check, and a disposable database-name guard (`SQL_DB_NAME` must contain `test` or `tenant`).
- The fixture creates two isolated owners, an owner workspace containing transaction/approval records, normalized BTC ledger rows, and double-entry journal postings.
- Assertions cover owner-approved settlement inclusion; pending owner approval exclusion; exact current journal-cycle/block-generation matching (a valid settlement with a journal posting for the wrong block is excluded); tenant isolation; and removal of realized revenue after a posted journal reversal.
- Registered the integration suite in the standard `npm test` / `bun run test` script. It skips safely unless the explicit disposable-database opt-in is set.
- Commits on PR #52: `085609c542a5a01e4d7e3a675b03679840d2d687` (initial integration suite), `5a948cf8fe2674dc263962277fa05030d56ea339` (test registration), `099a07c09595e46f81e01e7f226161ada9659c40` (stale journal generation regression).
- This is test source only. The PostgreSQL suite has **not** been executed; no disposable DB credentials or runtime are available in this session. No Node test run, TypeScript check, build, SQL query, API request, or CI runner execution is claimed. The integration test must be run against a dedicated disposable PostgreSQL database before relying on it.
- PR #52 remains open, draft and unmerged. No deployment, financial transaction, wallet credit or Profit Reserve allocation occurred.
- Next: review the SQL integration fixture against the actual disposable database/migration schema, run the full Node/TypeScript/build suites when a runner starts, then add API-level response tests for the authenticated realized-revenue endpoint and malformed workspace/approval data.


## 90. Fail-closed malformed financial evidence regression (2026-12-06)

- Extended the opt-in PostgreSQL realized-revenue integration suite to replace the fixture owner's workspace transaction collection with a malformed JSON object and assert the authoritative query rejects; restored the valid fixture, then repeated for a malformed approval collection.
- The route's existing catch path maps database/read failures to HTTP 500 with a generic unavailable message, rather than returning a fabricated zero or accepting malformed approval/workspace evidence. This is a source-level control-flow observation, not an executed HTTP test.
- Commit on PR #52: `4b44d4aa672c18bf008e7ea606776cd9a35a2afc`.
- No HTTP server/auth integration harness was introduced: the repository does not currently expose a route factory or HTTP test dependency, and importing the monolithic server would start application infrastructure. API authentication/status behavior therefore remains untested at runtime.
- PostgreSQL suite remains opt-in and unexecuted; no database credentials, Node test, typecheck, build, API request or Android verification are claimed. CI runner jobs must expose actual steps before their result can be interpreted.
- PR #52 remains draft/open/unmerged. No deployment, financial transaction, reserve credit or wallet transfer.
- Next: isolate the realized-revenue route behind a testable handler factory with injected auth/data dependencies, then exercise 401/500/200 response behavior without starting the full production server. Execute the PostgreSQL suite on a disposable database when available.


## 91. Isolate and test the realized-revenue HTTP handler (2026-12-06)

- Extracted `createRealizedRevenueHandler` into `src/lib/realizedRevenueHandler.ts`; the production route continues to apply Firebase `requireAuth` first, then delegates to the isolated handler using the authenticated owner's UID.
- Handler rejects missing/blank owner identity before querying; calls only the owner-scoped read function; returns `Cache-Control: no-store`; validates all four monetary totals as finite non-negative numbers and both counts as non-negative safe integers; malformed data or read failure returns a generic HTTP 500 without leaking internal error details.
- Added `src/lib/realizedRevenueHandler.test.ts` with tests for missing identity (401/no read), owner scoping, successful payload and no-store header, database failure (generic 500), and malformed/negative/non-finite/fractional payload rejection.
- Registered handler tests in standard `npm test` / `bun run test` script.
- Commits on PR #52: `f70c322dff71e1abb0bd58dabef261e3e95e9198` (extract handler), `e54c99783afc112c51fa440d9497762f5ea81204` (strict payload validation), `135b012e647f1c023f6b4d90899e1b8d34759b7d` (handler tests), `905ed87f8211bab86089d8ae22eb16b1446260ea` (mount after requireAuth), `489fe2c6f4f43d8a5ce906fb0b8065f754795aad` (register tests).
- Source inspection confirms route middleware order is `requireAuth` then isolated handler. The isolated handler unit tests have **not** been executed; no Node test, TypeScript check, build, live HTTP request, PostgreSQL integration, Firebase auth, or Android verification is claimed.
- PR #52 remains draft/open/unmerged. No deployment or financial operation.
- Next: inspect and run tests on an actual Node/Bun environment, then add a route-level integration test proving Firebase middleware behavior and owner binding without importing the monolithic server. Continue only when CI runner provisions steps or local Termux dependencies are installed.


## 92. Compose owner authentication with realized-revenue handler tests (2026-12-06)

- Added `src/lib/realizedRevenueAuth.integration.test.ts`, a dependency-injected middleware-composition test (not a live HTTP server test). It composes the same `createRequireAuth` authentication core with `createRealizedRevenueHandler`.
- Covers absent bearer token returning 401 without invoking the financial reader; verified owner token passing only the verified UID into the reader; and a valid token for a different UID returning 403 without a financial read.
- Confirms revocation checking is requested by the auth middleware and successful handler response retains `Cache-Control: no-store`.
- Registered the composition tests in the standard test command.
- Commits on PR #52: `3b1d689b5d0ad8d79f5ff273a182c3184031592f` (test), `de7ed3c8f236cccce929c5759e3c64e51c36aed6` (deterministic downstream-await fix), `a0a7838024beb31da494b926e5423aa38df1c8ac` (test registration).
- Source inspection confirms production route order remains `requireAuth` then `createRealizedRevenueHandler`. These are injected middleware-composition tests, not a live Express listener/Firebase/PostgreSQL integration. Tests, typecheck and build remain unexecuted because the latest hosted Actions jobs fail before steps start and Termux lacks Bun.
- PR #52 remains draft/open/unmerged. No deployment or financial operation.
- Next: obtain a real test execution environment; then inspect the financial dashboard's client-side error/empty-state handling against this strict API contract, without converting unavailable data into zero revenue.


## 93. Harden client-side realized-revenue response parsing (2026-12-06)

- Audited the Overview/Wallet client fetch path against the strict server handler contract. The UI already clears stale totals before each fetch, requests `cache: no-store`, requires the expected server source label, and displays an unavailable state without rendering a zero total when the request or validation fails.
- Found the client count parser used `Number.isInteger` rather than `Number.isSafeInteger`. Although the server handler already rejects unsafe counts, the client should independently mirror the same contract.
- Extracted parsing into `src/lib/realizedRevenueClientPolicy.ts`. It requires the exact `verified-ledger-and-journal` source, finite non-negative monetary fields, and non-negative safe-integer counts. It rejects null/array/wrong-source payloads and malformed values.
- Updated `src/App.tsx` to use the shared parser; successful responses update totals only after validation. Failure still clears totals and sets status unavailable.
- Added `src/lib/realizedRevenueClientPolicy.test.ts` for valid response, missing/null/array/wrong source, negative/non-finite/non-number amounts, and negative/fractional/unsafe/non-number counts. Registered the tests in the standard test command.
- Commits on PR #52: `53cbfe8d59e138aa6952eac61b4f48fc637f2fa2` (parser extraction), `a15a86fe9d6c7e92b94aada03a4d6ffe40b47f4e` (App integration), `f940017b30da1894280fd1bc2f9b7eca9af9359e` (parser tests), `e436fd374a111ba7f6f04ede6eebe3ef29327386` (test registration).
- Source inspection only. No test execution, typecheck, build, browser run, API request, database, Firebase or Android verification. The dashboard unavailable-state behavior is source-inspected, not runtime-tested.
- PR #52 remains draft/open/unmerged. No deployment or financial operation.
- Next: run all three revenue policy/handler/client test files in a real Node/Bun environment; then verify full app build and inspect refresh/retry behavior when the endpoint recovers from unavailable to ready.


## 94. Verified-revenue fetch recovery (2026-12-06)

- Extracted the authenticated `loadVerifiedRealizedRevenue` request helper to `src/lib/realizedRevenueClient.ts`; `src/App.tsx` now delegates to it and retains the existing active-effect guard, loading/unavailable/ready states, and clearing of stale totals before each fetch.
- Helper requires a nonblank Firebase ID token, performs GET to the realized-revenue endpoint with explicit Bearer authorization and `cache: no-store`, rejects non-2xx responses, and returns only the strict parsed server payload. It never substitutes zero totals on errors.
- Added `src/lib/realizedRevenueClient.test.ts`: verifies request method/path/headers/cache, missing-token no-request behavior, unavailable response rejection, and recovery when a subsequent fresh request succeeds. Registered in standard test script.
- Commits on PR #52: `f80ce288c34c1617a1bb8689466a57465865aba8` (fetch helper), `88a194fa487e7da61b3f37e58c0bfcda5f8646d8` (App integration), `c21a2ca293c718a0e0284e6e384ea97e53a23252` (recovery tests), `fc4d6be739ef650a262d28ab735f2719b8508338` (test registration).
- Source inspection only; no runtime test, typecheck, build, browser, API, Firebase, database or Android verification. The recovery test validates the fetch helper's retryability when invoked again; it does not implement an automatic timer/retry loop.
- A transient helper-file commit was mistakenly created on the repository default branch during tool invocation; it was immediately deleted in a follow-up commit. The intended helper and all functional changes are on PR #52 branch. Default branch has no remaining copy of that file; the create/delete commits remain visible in history.
- PR #52 remains draft/open/unmerged; no deployment or financial operation.
- Next: inspect stale-response races when auth token/workspace changes during concurrent fetches; add request-generation fencing if needed, then obtain an actual test/build run.


## 95. Stale verified-revenue response fencing (2026-12-06)

- Reviewed the realized-revenue effect against authentication-token changes, backend readiness transitions, workspace transaction/approval changes and React effect cleanup. Existing per-effect cancellation already prevented updates after cleanup, but a monotonic request-generation guard now makes latest-request ownership explicit and testable.
- Added `createLatestRevenueRequestGuard` to `src/lib/realizedRevenueClient.ts`. Each new request supersedes older requests; effect cleanup invalidates the active generation.
- Integrated the guard in `src/App.tsx`. Both success and failure handlers may update verified-revenue state only while their request generation remains current. A late success or late failure from an older request cannot overwrite the current request's status or totals.
- Added tests for newer-request invalidation and effect-cleanup invalidation in `src/lib/realizedRevenueClient.test.ts`; tests are already registered in the standard test command.
- Commits on PR #52: `108f2a5db868b003066e65727ee45686e199774b` (guard), `7b38703cde58c84970258d758cfc8821fb081506` (App integration), `1025b1ca2c3b9547e62decd98241269a357a29da` (regression tests).
- Source inspection only. No Node/Bun test execution, typecheck, build, browser, Firebase, API, database or Android verification. The guard tests are authored but unexecuted.
- PR #52 remains draft/open/unmerged; no deployment or financial operation.
- Next: audit Firebase ID-token refresh behaviour and determine whether the realized-revenue fetch can obtain a fresh token without changing broader application authentication semantics.


- Integration follow-up: a source review caught that the initial App integration commit had updated the cleanup path but left the original local `active` flag in place, so the new generation guard was not yet consulted by the response handlers. Corrected in commit `e5799461cbcf3af9be8c2378aa5ab19d68544c69`: the realized-revenue effect now begins a generation and checks it before both success and failure state updates; cleanup invalidates that generation. Re-fetched source confirms the import, ref, generation check and cleanup are present.


## 96. Firebase ID-token refresh and identity-switch safety (2026-12-06)

- Replaced the AuthContext `onAuthStateChanged` observer with Firebase `onIdTokenChanged`, which observes sign-in/out and refreshed ID-token events. This keeps the app's shared `idToken` state current after Firebase refresh, allowing authenticated API effects (including realized revenue) to re-run with the refreshed token.
- Added an observer-generation and mounted-lifecycle fence so late asynchronous token retrieval cannot overwrite a newer auth event or a disposed observer.
- Added `observedAuthUidRef`: when the authenticated UID changes or signs out, the previous owner's ID token is cleared immediately before the new token is loaded. This avoids briefly sending the previous account's bearer token after an identity switch.
- Isolated `isCurrentAuthTokenResult` in `src/lib/authTokenPolicy.ts`; added five tests for current owner, superseded event, disposed observer, changed owner and signed-out state. Registered in standard test script.
- Commits on PR #52: `61d2c654006fb941223524b491215a0f8c9eae8b` (observe ID-token refresh), `70d7dee740964396fd639084a4756ea0a04ce0ce` (policy extraction), `03ab919655b15404d11bb3ce3be0dda7ac0f78b7` (stale callback guard), `6a755dd35b58aa2bb6ac15a0a9201c403db3ae5a` (tests), `d78a0c37d267e7fde79031e800e437a29c910eb5` (test registration), `975acd36aba28cb7eb5a9d10fedefd5ed746bc8c` (clear prior token on identity switch).
- Source inspection only; no Firebase runtime, token refresh, account-switch, tests, typecheck, build, API or Android verification.
- PR #52 remains draft/open/unmerged. No production deployment or financial operation.
- Next: review auth observer resubscription behavior and ensure pending native emergency-stop synchronization remains durable and does not duplicate owner-authorized requests when Firebase emits token refresh events.


## 97. Native emergency-stop token dispatch deduplication (2026-12-06)

- Audited the interaction between Firebase `onIdTokenChanged`, pending native STOP synchronization, and Android's durable retry events.
- Found that the auth observer can re-subscribe when pending-stop state changes and also fires on token refresh. Without a request/owner key, it could resend the same pending STOP when only the Firebase token changed.
- Added `nativeStopDispatchKey` and `shouldDispatchPendingNativeStop` in `src/lib/nativeStopDispatchPolicy.ts`. The auth observer now dispatches a pending STOP only once per authenticated owner + native request ID; token refresh for the same owner/request does not independently trigger another send. A new owner or new request remains eligible.
- Added an in-flight request-ID set around token acquisition to suppress concurrent duplicate STOP token handoffs. Native-originated retry events still call the sender directly, so Android's own retry mechanism remains available. Sender verifies the Firebase current user still matches the owner that obtained the token before handing it to native.
- Native STOP completion clears the remembered dispatch key. Pending STOP received while signed out is dispatched after an owner authenticates.
- Added four policy tests for same owner/request suppression, owner change, new request and empty prior key; registered in standard test command.
- Source inspection of `updateSharedExecutionControl` confirms repeated STOP with identical stopped state, reason and owner returns the existing shared control row without incrementing the epoch or adding another audit row. This makes the backend's state transition idempotent for identical retries; it is not a general request-ID idempotency ledger.
- Commits on PR #52: `1528c326a09ff3d76f26a68534ef67b76f5939bd` (in-flight and owner/request dedupe), `2980102298d759fcdf89c8d526961f0622b80929` (policy), `a67895858e4544ce81a2bf1f51c4ed375512d1b2` (integration), `9f0ab1868e8b3b2be1509e928ac851c2b6b4336f` (tests), `08f6e3106f4ccc7380f0e7b90be02230e7aa2fcb` (test registration).
- Source inspection only; no Android runtime, Firebase refresh, network retry, tests, typecheck, build, API or PostgreSQL execution.
- PR #52 remains draft/open/unmerged; no deployment or owner execution-state change.


## 98. Persist native emergency-stop retry backoff (2026-12-06)

- Audited app-process termination and offline recovery. The pending STOP request ID/reason already persist in app-private preferences; app recreation re-dispatches after the bundled WebView page finishes loading, and network availability also triggers a retry. Activity destruction cancels in-process Handler callbacks, so retry timing previously restarted from the initial delay after process recreation.
- Added `EmergencyStopRetryPolicy` with bounded exponential backoff: 5, 10, 20, 40, 80, 160, then 300 seconds maximum. Counter advancement saturates safely.
- MainActivity now restores the retry-attempt counter from the existing private stop-sync preferences, persists the next attempt before scheduling, and clears the counter on a new STOP, successful synchronization, or network-availability reset. Only a retry counter is persisted; Firebase bearer tokens are not stored.
- Added three JVM unit tests for exponential delay/cap, negative attempt handling and integer-overflow-safe counter advancement.
- Commits on PR #52: `30ca23703a81e914e920d8cd1e0454c035a6c9d8` (policy), `dba1769ccb3951f76e2061b321eb9d0ab07ef343` (tests), `6552079e45e6d18cab9b13678a1be1108c51b323` (MainActivity integration).
- Recovery limitation retained deliberately: this is not a WorkManager/background network sender. The server sync needs a fresh Firebase ID token, and the design does not persist bearer credentials to disk. If Android kills the process while offline, the pending request remains durable and is retried when Jerry next starts and obtains an authenticated session; no guarantee of immediate background delivery while the app is force-stopped or not running.
- Source inspection only; Gradle/JVM tests, Android build, process-kill/relaunch, offline/online device test and server sync are unexecuted.
- PR #52 remains open/draft/unmerged. No deployment or server execution-state change.
- Next: add deterministic tests for persisted retry-counter restore/reset behaviour or extract a small persistence policy; then seek a real Gradle/Android runtime verification.



## 99. Native emergency-stop retry persistence failure handling (2026-12-06)

- Re-reviewed `MainActivity` after Milestone 98 and found that retry-attempt preference writes were synchronous but their Boolean commit results were ignored. The in-memory counter could advance/reset even when Android did not persist the change, so the next process could restore a stale counter.
- Updated `MainActivity` on PR #52 commit `d44ac06e8f1f98b2507db14d55c961c028e5cc6c`:
  - A new STOP now writes the pending marker, request ID, reason and retry counter reset in one preference commit, avoiding a split reset/write.
  - A scheduled retry still proceeds in-process if persistence fails, but the owner receives a warning that retry timing will not survive an app restart.
  - Network-availability reset changes the in-memory counter only after the preference reset commits; otherwise it warns and retains the prior counter.
- This corrects the durability claim: the pending STOP marker/request remains the durable recovery anchor when its own commit succeeds; retry timing survives process recreation only when the retry-counter commit succeeds. It still is not WorkManager/background delivery.
- Source inspection only. No Gradle/JVM tests, Android build, API 29 emulator, process-kill/relaunch or physical Android 10 test was run. The GitHub workflow lookup for the new commit returned no associated pull-request runs; no build/test result is inferred.
- PR #52 remains open, draft, unmerged and mergeable. No deployment or server execution-state change.
- Next: continue the emergency-stop audit with durable pending-marker recovery and server-side execution-lease/revocation requirements; then seek an actual Android CI run.



## 100. Shared emergency-stop owner authorization review (2026-12-06)

- Traced the Android stop-sync request through `POST /api/security/emergency-stop` and the shared Firebase auth middleware.
- Confirmed the route requires a verified Firebase ID token (`requireAuth`). In production, `createRequireAuth` enforces the configured `JERRY_OWNER_UID` and returns 403 for a different UID; it returns 503 if production owner authorization is not configured. The production readiness endpoint also fails closed when `JERRY_OWNER_UID` is absent.
- Confirmed STOP commits the PostgreSQL shared control row before updating the local SQLite mirror; RESUME updates the local mirror first and clears the shared latch last, so a failed shared write leaves other instances stopped. The endpoint's out-of-band `JERRY_EMERGENCY_STOP=1` cannot be cleared through the app.
- This is source inspection, not an HTTP integration or live multi-instance test. Development mode does not enforce the single-owner UID unless `requireOwner` is enabled; production configuration is the security boundary and must be set correctly.
- No source change in this review. PR #52 remains draft/open/unmerged; no deployment or server execution-state change.
- Next: inspect the shared STOP lease/epoch behavior against in-flight side effects and ensure route tests cover owner rejection, production misconfiguration and STOP/RESUME ordering.


## 101. Hold cloud STOP lease through task-result response handoff (2026-12-06)

- Audited the restricted research task completion path and found a publication race: the route persisted a verified task result under `withSharedExecutionLease` but released the PostgreSQL shared STOP row lock before calling `res.json`. An owner STOP could commit in that gap, followed by a success response being handed to Express after STOP.
- Updated `server.ts` on PR #52 commit `9c253b9e54187a513a20dbdb3cf934b1db9c21`:
  - The final lease epoch must match the provider dispatch epoch.
  - The execution abort signal and response state are checked before publication.
  - Durable task completion and the HTTP success-response handoff now occur inside the same shared execution lease. STOP must wait until this handoff finishes, or if STOP committed first, the lease is denied and no success response is sent.
- Added `executionControl.test.ts` coverage in commit `6616898f978f47ff6e7ad893eba955cca7ae391b` asserting persistence and response handoff occur before lease COMMIT/release.
- Scope: this linearizes server-side response handoff, not when bytes physically arrive at a remote client. A network may deliver already-buffered bytes later. This route only publishes read-only research results; it does not authorize financial or other external commitments.
- Source review only. No Node tests, typecheck, PostgreSQL concurrency integration, build, Android build or device test has run for these commits.
- PR #52 remains open/draft/unmerged. No deployment or server execution-state change.
- Next: inspect other long-running routes for the same persist-then-release-then-publish pattern and apply the same lease boundary only where response publication represents a protected execution result.


### Milestone 101 CI follow-up
- PR #52 workflows were created for the updated head but both failed before exposing job steps:
  - Android run `47635980926`, job `146039158531`: `steps: null`.
  - Jerry CI run `47635980921`, job `146039161039`: `steps: null`.
- No workflow command, build, unit test, lint, PostgreSQL test or emulator result is available from these runs. Treat them as runner/job provisioning failures of unknown cause, not code test failures and not passing verification.
- PR #52 remains open, draft, unmerged and mergeable.


## 102. Bind Bitcoin settlement approval to refreshed evidence snapshot (2026-12-06)

- Audited the approval-decision route and found a time-of-check/time-of-use gap: the route refreshed Bitcoin finality for a pending settlement, then later acquired the shared STOP lease and committed the approval without proving the linked transaction was still the exact record that had been refreshed. A concurrent reconciliation could alter the transaction between those two phases.
- Added src/lib/settlementApprovalSnapshot.ts:
  - Captures transaction ID, approval ID, normalized transaction hash, verified block height/hash, amount and counterparty.
  - Requires the latest transaction to remain linked to the same pending approval, same settlement evidence, pending-approval status and verified state.
- Integrated the snapshot check into the final idempotent approval mutation while holding the shared execution lease. If the linked transaction changed after finality refresh, owner approval is rejected and the settlement must be reconciled again.
- Added regression tests for changed hash, block height/hash, amount, counterparty, status, verified flag, missing record and mismatched approval; registered in package.json.
- Source inspection only. No Node test, TypeScript check, build, PostgreSQL concurrency test, live Bitcoin query, Android build or device verification has run.
- PR #52 remains open/draft/unmerged. No Bitcoin transaction was broadcast, no wallet funds were moved, no approval was applied to a live account and no deployment occurred.
- Next: inspect settlement recording itself for races between Bitcoin verification, optional USD quote and the final evidence insert; keep external reads read-only and re-check the exact transaction evidence at commit.



## 103. Fence wallet journal outbox side effects to the live claim (2026-12-06)

- Audited the durable wallet journal outbox worker and found that the claim token was checked only when finalizing the queue row. A worker whose five-minute claim had been reclaimed could still reach `ensureWalletTransactionJournaled` using its stale payload; journal idempotency limited duplicate entries but did not prevent stale worker side effects from being attempted.
- Updated `src/db/walletJournalOutbox.ts` on PR #52:
  - The worker acquires the shared STOP lease before entering the journal side-effect section.
  - It opens a transaction on the outbox connection, locks the row with `FOR UPDATE`, and requires `status='processing'` plus the exact current claim token before posting.
  - The journal operation and conditional outbox finalization now complete before the outbox transaction commits and before the shared STOP lease is released.
  - If STOP aborts the batch before finalization, the outbox transaction rolls back; the existing interruption handler returns the still-owned row to pending. A superseded claim cannot enter the side-effect section.
- Extended the disposable PostgreSQL integration test to assert that the old claim token cannot lock/enter the posting section while the current token can.
- Commits: `2025297b1c5d04d90b394809d4b44933a2327a0e` (worker fencing), `66b84e70d97be6857141e5eeef5184a340a8a90d` (regression coverage).
- Source inspection only. The PostgreSQL integration test is opt-in (`JERRY_JOURNAL_TEST_DATABASE=1`) and was not executed. No Node tests, typecheck, build, database concurrency run, Android build or physical-device verification is claimed.
- No Bitcoin transaction was broadcast, no wallet funds moved, and no deployment or PR merge occurred. PR #52 remains draft/open/unmerged.
- Next: inspect the wallet outbox enqueue producer and reorg reversal lifecycle for atomicity between authoritative settlement updates, event creation and journal reversal; verify that stale or reordered reorg events cannot reverse a newer confirmation cycle.


## 104. Prevent stale Bitcoin reorg cycles from reversing legacy journal entries (2026-12-06)

- Reviewed the reorg reversal path in `src/db/walletJournal.ts`. Cycle-aware reversal first looks up the exact transaction/cycle/block journal entry, but if it was absent the code unconditionally fell back to the pre-cycle legacy key. A delayed reorg event from a later cycle could therefore find and reverse an older legacy entry even though its own generation did not match.
- Added `canUseLegacyWalletJournalFallback` in `src/lib/walletJournalPolicy.ts`. Legacy fallback is now permitted only when the incoming snapshot itself has no positive cycle, block hash or verified block height. A generation-aware reorg cannot fall back to an identity-free legacy journal entry.
- Integrated the guard into `ensureWalletTransactionJournaled` and added regression cases for cycle > 0, block-hash evidence, block-height evidence, invalid cycle and old-reorg/new-confirmation identity separation.
- Commits: `7e20c09b7e756ef31e943560a78d1d5982af5214` (policy), `a730953ab8d9b22471a3c33964d1bd62fd299fee` (reversal guard), `4211b12736b190abd6b3d169d4b0a06d8f15168e` (tests).
- Source inspection only. No unit tests, typecheck, build, PostgreSQL reorg integration, live Bitcoin query, Android build or device verification ran. Existing database reconciliation still needs a disposable PostgreSQL test that exercises old reorg delivery after a later confirmation.
- No transaction was broadcast, no wallet funds moved, and no deployment or merge occurred. PR #52 remains draft/open/unmerged.
- Next: inspect all producers that enqueue confirmation/reorg events to ensure authoritative transaction state mutation and outbox insertion are committed atomically, and stale event payloads are not generated from pre-update snapshots.


## 105. Audit Bitcoin settlement producers — atomicity gap identified (2026-12-06)

- Traced `POST /api/wallet/commands/reconcile-tx` in `server.ts` from Bitcoin provider dispatch through finality evaluation and durable mutation.
- The route fetches Blockstream status/tip outside the database lease, checks the dispatch epoch, then enters a shared execution lease and uses `runIdempotentWorkspaceCommand` to persist the updated transaction snapshot. It subsequently calls `ensureWalletTransactionJournaled` directly.
- Finding: this is not a transactional outbox handoff. The authoritative workspace transaction update and journal posting are separate persistence operations. A process crash between them can leave a confirmed/reorged workspace state without its matching journal effect until another reconciliation/backfill repairs it. Conversely, journal posting failure can return an error after the workspace command has already committed. The current worker outbox does not make this producer atomic because this route does not enqueue its event in the same database transaction as the workspace mutation.
- No unsafe patch was made: `runIdempotentWorkspaceCommand` owns the workspace command transaction internally and the current route does not expose its transaction/client to an outbox insert. Calling the existing enqueue helper afterward would still leave the same crash window and would create a false atomicity claim.
- The next safe implementation step is a transaction-aware workspace command API that accepts a transaction-scoped outbox insert callback (or a dedicated reconciliation command that writes workspace state, ledger transaction state and outbox event on one PostgreSQL client/transaction), followed by tests that inject failures before commit and after commit.
- Source inspection only. No unit tests, typecheck, build, PostgreSQL integration, live Bitcoin query, Android build or device verification ran. No funds moved, no transaction was broadcast, no deployment or merge occurred.
- PR #52 remains draft/open/unmerged. This milestone records an actionable consistency gap; it does not claim the gap is fixed.


## 106. Corrected Bitcoin producer audit — transactional outbox already present (2026-12-06)

- Re-opened the exact feature-branch source after Milestone 105 and traced the persistence implementation rather than relying on the route-level call sequence alone.
- Correction to Milestone 105: its claim that Bitcoin reconciliation persists workspace/ledger state and outbox in separate transactions was incorrect. `runIdempotentWorkspaceCommand` in `src/db/users.ts` wraps the per-owner advisory lock, workspace JSON upsert, all `ledger_transactions` upserts, eligible wallet-journal outbox inserts, and idempotency-key insert in one Drizzle `db.transaction`. The transaction-scoped `tx` is passed to `enqueueWalletJournalEvent`; PostgreSQL commit/rollback therefore covers all those writes together.
- The second persistence path, `updateWorkspaceForUserAtomic`, also performs workspace upsert, ledger upserts and eligible outbox inserts inside one transaction. `recordLedgerTransactionsForUser` performs its supplied ledger upserts and matching outbox inserts in one transaction.
- The Bitcoin reconciliation route's later `ensureWalletTransactionJournaled` call is a synchronous/idempotent fast path after the atomic outbox event is committed; it does not create the original crash gap alleged in Milestone 105. If that fast path fails, the durable outbox event remains available for worker retry.
- Milestone 105 should therefore be read as a corrected audit trail, not as a confirmed defect. No source-code fix was necessary for the alleged atomicity gap.
- Remaining audit question: inspect any call sites that use the legacy `saveWorkspaceForUser` or direct `recordLedgerTransactionsForUser` to determine whether wallet transaction mutations can bypass the transactional outbox paths. Do not infer a bypass without tracing actual call sites.
- Source inspection only; no unit tests, typecheck, build, PostgreSQL integration, live Bitcoin query, Android build or device verification ran. No funds moved, no transaction broadcast, deployment or merge occurred. PR #52 remains draft/open/unmerged.


## 107. Wallet persistence bypass audit — HTTP routes reviewed (2026-12-06)

- Traced the wallet-relevant HTTP persistence call sites in `server.ts`.
- `POST /api/wallet/commands/reconcile-tx` uses `runIdempotentWorkspaceCommand`; workspace JSON, ledger transaction upserts, eligible journal outbox events and idempotency receipt share one PostgreSQL transaction.
- `PUT /api/state` and `PUT /api/cloudsql/workspace` use `updateWorkspaceForUserAtomic`, which also persists workspace JSON, ledger rows and eligible outbox events within one transaction.
- `mergeClientWorkspaceState` preserves authoritative walletAssets, externalWallets, transactions, approvals, profit reserve, and server-owned revenue/business history. Generic client state updates therefore cannot overwrite wallet transaction history or manufacture settlement status.
- The observed `saveWorkspaceForUser` calls in `server.ts` are initialization-only: GET routes create an absent workspace with `INITIAL_JERRY_STATE`; workspace reset uses it only when the workspace does not yet exist, before the separately idempotent approved reset command. No existing wallet transaction collection is being updated through this helper in those call sites.
- `recordLedgerTransactionsForUser` has its own transaction containing ledger upserts and matching outbox inserts, but no call site for this helper was found in the reviewed `server.ts`. A full-repository import/call-site scan was not completed, so do not claim it is unused globally.
- Result: no wallet persistence bypass was identified in the reviewed HTTP routes. This is a source audit, not proof of every internal module or runtime path. Next inspect background jobs, migration/backfill utilities and any other imports/callers of the persistence helpers.
- Source inspection only; no tests, typecheck, build, PostgreSQL integration, live Bitcoin query, Android build or device verification ran. No funds moved, no transaction broadcast, deployment or merge occurred. PR #52 remains draft/open/unmerged.


## 108. Internal wallet persistence and outbox worker audit (2026-12-06)

- Continued the persistence audit into `src/db`, the outbox worker and SQL migrations.
- `saveWorkspaceForUser` remains limited to the reviewed HTTP bootstrap/reset-initialization paths; it writes only an absent workspace initialized from `INITIAL_JERRY_STATE`, not a mutation of an existing wallet transaction set.
- `recordLedgerTransactionsForUser` is a transactional ledger-upsert + outbox-insert helper. No caller was found in the reviewed `server.ts`; a complete branch-wide caller scan remains unverified because GitHub code search does not expose the feature branch in its indexed results.
- The worker is started by `startServer` unless `JERRY_DISABLE_JOURNAL_OUTBOX_WORKER=1`; it attempts an initial drain and then polls every 15 seconds. It pauses if shared execution control is stopped or unavailable, registers with the shared execution registry, and passes its abort signal into the outbox drain. An in-process guard prevents overlapping timer ticks; PostgreSQL `SKIP LOCKED` and claim tokens provide cross-process fencing.
- Migrations `0006_wallet_journal_outbox.sql` and `0011_wallet_outbox_claim_fencing.sql` create the durable event queue and claim-token column/index. The unique `(user_id,event_key)` constraint matches enqueue idempotency.
- No confirmed wallet persistence bypass was identified in the inspected source. The branch-wide caller inventory remains incomplete; do not state that every internal caller has been proven safe.
- No source change was warranted. Next milestone: examine wallet outbox recovery/operational observability and verify whether poison events or repeated worker failures can remain pending indefinitely without owner-visible alerting.
- Source inspection only; no tests, typecheck, build, PostgreSQL migration application/integration, live Bitcoin query, Android build or device verification ran. No funds moved, no transaction broadcast, deployment or merge occurred. PR #52 remains draft/open/unmerged.


## 109. Wallet journal outbox retry backoff (2026-12-06)

- Found that every non-STOP processing failure was re-queued after a fixed 15 seconds. A persistent malformed/poison event or unavailable dependency could therefore be retried by every worker cycle indefinitely at a high frequency; no owner-visible outbox alert/failed-event review surface was found in the inspected worker/schema/UI paths.
- Added `getWalletJournalRetryDelayMs(attempts)`: exponential retry starting at 15 seconds, doubling per attempt and capped at one hour. Invalid/non-positive attempt values safely normalize to the first delay; exponent is bounded to avoid overflow.
- Outbox claim now returns the incremented attempt count and uses the policy delay when re-queuing a failed event. STOP-interrupted rows remain immediately pending and are not treated as processing failures.
- Added deterministic policy tests for initial/doubling/capped delays and invalid/very large attempt counts.
- Commits on `feature/android-independent-emergency-stop`:
  - `9bb5cf9fe86f7901708b75a5b06a6121e42ddae0` — retry policy
  - `c0e7a4e55d19c8481b67ed49c23a3227f36e7aa3` — worker integration
  - `a91766894067f639160361335f3fc6cb5c67edd5` — regression tests
- Important remaining gap: retries remain indefinite and there is no verified owner-facing alert, dead-letter review/repair workflow, or alert acknowledgement. Do not describe a failed event as resolved merely because it backs off.
- Source inspection only. Tests/typecheck/build/PostgreSQL integration not run; Actions runner has previously failed before steps. No financial operation, funds movement, transaction broadcast, deployment or merge.


## 110. Owner-visible wallet journal health (2026-12-06)

- Added authenticated `GET /api/wallet/journal-health`, scoped by the verified Firebase UID. It returns only that owner's queue metadata: pending count, processing count, count of unprocessed events at five or more attempts, oldest pending timestamp, and whether a latest processing error exists.
- The query does not return transaction payloads, tx references, counterparties, event keys, or raw internal exception text. Detailed diagnostics remain in server logs.
- Added a Financial journal processing panel to Jerry Wallet with manual refresh, pending/processing counts, repeated-failure warning, oldest-pending timestamp, and explicit unavailable-state warning. It does not claim that wallet transaction state is equivalent to journal posting.
- Repeated failures are visible but not yet individually reviewable/retriable from the UI. No dead-letter state, owner acknowledgement, or repair action was added; avoiding a manual retry control prevents bypassing the normal retry/backoff and authorization path before a safe design exists.
- Commits on `feature/android-independent-emergency-stop`:
  - `1203591816ad3945c24e8aaab5a4f0c962d0b136` — owner-scoped health query
  - `97b0e7bbd7ba3b6b040115c613556a8bab5e51a5` — authenticated endpoint
  - `6fe6d3f2c0e38d765390d5ac01bf20e43ab7f718` — wallet status panel
  - `97b0b8c749a5ca4bb17f51a8659401a3689f778a` — keep raw internal diagnostics out of API response
- Verification remains source-only. No typecheck, build, tests, live API/DB query, Android build or device check ran. No financial operation, funds movement, transaction broadcast, deployment or merge.
- Next: add a bounded owner review workflow for repeated failures that preserves immutable event payloads and audit history, with no discard or silent mutation path.


## 111. Owner review and immutable acknowledgement for repeated wallet journal failures (2026-12-06)

- Added a bounded `GET /api/wallet/journal-reviews` endpoint. It returns at most 20 current unprocessed events for the authenticated Firebase UID with at least five attempts. The response is limited to an opaque outbox reference, attempt count, pending/processing status, timestamps, error-presence flag and latest review timestamp. It never returns financial payloads, transaction references, counterparties, event keys or raw exception text.
- Added `POST /api/wallet/journal-reviews/:id/acknowledge`. It accepts only a numeric outbox reference and inserts a review audit record only when that event belongs to the authenticated UID, remains unprocessed, and meets the repeated-failure threshold.
- Added migration `drizzle/0012_wallet_journal_outbox_reviews.sql`. The audit table uses a composite owner/event foreign key; database trigger rejects UPDATE and DELETE so review history is append-only.
- Jerry Wallet now shows a bounded owner review queue and an acknowledgement control. The UI explicitly says acknowledgement is not approval, does not alter financial records, and does not stop normal retries. Failed status retrieval/acknowledgement is surfaced as unavailable.
- Acknowledgement does not retry, pause, delete, settle, reverse or modify the original outbox event. No dead-letter state or automated discard was introduced.
- Commits on `feature/android-independent-emergency-stop`:
  - `b9cb5ce0fc615b66ccc42ff0d6e63d87ec6dc240` — owner review query and acknowledgement persistence
  - `d5042be5a69533b257e6ec5239f9e0f805a84ffd` — authenticated review endpoints
  - `f04297f7d378690ec0077e41933762728111e740` — wallet owner review queue UI
  - `2c8d55416bb46605f732ae0ce76c8550d4f91f6d` — initial audit migration
  - `78666392bc98963ab16169b8c3c1ccba0108ebcc` — idempotent acknowledgement guard
  - `8054464d6e486a9215ac2a489016d2e3f0e460cf` — composite owner/event foreign key
  - `246dab67b1c0123f7277c4af06c1b17056d7ec84` — callback ordering correction
  - `babefa2dadd67202b0b6c9f369ea12c2597bd0f7` — immutable audit trigger
  - `f6601440d49ae149fe82e13d1688fc45a68f127e` — visible UI failure handling
- Verification is source inspection only. No migration applied, TypeScript check, build, tests, live DB/API, Android build or device verification ran. CI runner provisioning previously failed before steps. No funds moved, wallet signing, transaction broadcast, deployment or merge.
- Next: verify migration compatibility/idempotency and add integration tests for cross-owner rejection, append-only audit behavior, bounded list and acknowledgement semantics; then resume the broader Jerry milestone plan.


## 112. Wallet journal review migration and integration-test hardening (2026-12-06)

- Confirmed the SQL migration runner discovers numbered `NNNN_*.sql` files in sorted order and applies each inside a transaction protected by a PostgreSQL advisory lock; migration `0012_wallet_journal_outbox_reviews.sql` is therefore in the runner's discovery pattern.
- Hardened review acknowledgement IDs to positive PostgreSQL bigint range and review list limits to integers 1–50. Added deterministic tests for invalid, zero, negative, leading-zero, overflow, non-integer and injection-shaped IDs/limits.
- Added one-acknowledgement-per-owner/event uniqueness and a foreign key from `reviewed_by_uid` to `users.uid`. Existing composite (owner,event) foreign key ensures the event belongs to the same user.
- Made acknowledgement retry-safe: a repeated request for an already acknowledged, still-reviewable event returns acknowledged without appending a duplicate row.
- Added opt-in PostgreSQL integration coverage (requires `JERRY_JOURNAL_TEST_DATABASE=1`, disposable DB name containing test/tenant, and migration 0012 applied) for cross-owner rejection, valid acknowledgement, duplicate idempotency, owner-scoped visibility and UPDATE/DELETE trigger rejection. Test runs in a rollback transaction and uses a dedicated pool.
- Registered both test files in the package test script.
- Commits on `feature/android-independent-emergency-stop`:
  - `750c4f19262b3cc4ba256e79a5c43a87d77a46af` — bounded ID/limit policy
  - `514198d8a10835fc408550b9ad635d6dc19b80ab` — policy tests
  - `3f4b587df4cc30e31e98a85a5da5fbe45be64de5` — use policy and idempotent acknowledgement
  - `caa0411e85f19da3cf50a37ba5b4de2510e0d53d` — unique acknowledgement and UID foreign key
  - `94a8f4e1c831fcb75e63aa8d362ef4e3e2864553` — PostgreSQL integration test
  - `9244c453dfe286f27fcd580b652b98bfda52d5ee` — register integration test
  - `5dc21ef4e4fbb4444d2c01fe7def53b107c0ded7` — isolate test database pool
  - `20b0e317354cc3dff4e8834192f95a324abaf3c5` — register deterministic policy tests
- Source/migration inspection only. Neither deterministic tests nor PostgreSQL integration test were executed; migration was not applied to any database. No typecheck, build, Android build/device check or CI workflow step has run. No funds moved, transaction signed/broadcast, deployment or merge.
- Next: verify full test/build pipeline when a runner is available; then continue wallet reconciliation correctness and broader Android 10 compatibility work.


## Milestone 113 — Bitcoin journal eligibility boundary (2026-12-06)

- Audited the wallet journal writer, Bitcoin settlement finality policy, historical reconciliation and backfill path.
- Found that `ensureWalletTransactionJournaled` relied on outbox admission/callers to enforce BTC + Bitcoin Mainnet eligibility. Its own reorganisation branch could otherwise attempt a reversal for an ineligible transaction if called directly by a future repair path.
- Added a final-boundary `isEligibleWalletJournalEvent` guard before journal identity lookup, database access or posting/reversal. Confirmed BTC Mainnet events retain existing behavior; non-BTC and non-mainnet reorg events return `not-eligible`.
- Added deterministic policy tests for ETH reorg rejection, Bitcoin Testnet reorg rejection and eligible Bitcoin Mainnet reorg acceptance.
- Commits on `feature/android-independent-emergency-stop`:
  - `b7e90f04835f825d68f2047325530e57890764db` — enforce eligibility at journal boundary
  - `c6b61ebfc9e49eafd057da2ff81eeb078cfec992` — add eligibility regression tests
- Source-level changes only. Tests/typecheck/build, PostgreSQL integration, migration application, live Bitcoin verification, Android build and Android 10 device verification have not run. No funds moved, wallet signed, transaction broadcast, deployment or merge.
- Next: audit generation-specific reorg reversal selection and settlement approval/reconciliation consistency, then resume executable verification when Actions runner provisioning works.


## Milestone 114 — generation-specific reorganisation audit (2026-12-06)

- Reviewed the journal writer's exact-generation lookup and legacy fallback. The live writer first seeks the cycle/block-specific original key; legacy fallback is restricted to generation-free snapshots.
- Found a separate historical-backfill risk in `backfillHistoricalWalletJournal`: for a ledger row marked `reorged`, it selects every posted confirmation key for that transaction reference (base key and all cycle-aware prefixes) and reverses each one. If the same transaction reference has a later reconfirmed generation, a backfill of an older reorg state could reverse that newer generation too.
- Did not change the backfill query yet. The ledger table does not itself expose the workspace journal-cycle/block generation in the selected row; a safe correction must bind the reorg event to the exact persisted generation and retain explicit legacy handling.
- Corrected escaped newline characters accidentally introduced in the preceding source/test edits. Commits: `2f17f42db687c7fcac4d5f6e587cbc300dc6eaac` (source) and `4e4cd8e663981a3133c9c67b2a913d1a31d5b142` (test).
- Source inspection only. No tests/typecheck/build, database migration, PostgreSQL integration, Android build or device verification ran. No funds moved, transaction signed/broadcast, deployment or merge.
- Next: bind historical reorg backfill to the exact workspace generation (cycle and block hash), add a regression test proving a newer confirmed generation remains posted, and preserve the explicitly permitted legacy case.


## Milestone 115 — exact-generation historical reorg reversal (2026-12-06)

- Replaced the historical backfill's broad selection of every confirmation key for a transaction reference with an exact-generation lookup.
- Backfill now reads the transaction's persisted workspace `journalCycle` alongside the ledger's original verified block hash/height, builds the same cycle/block identity as the live journal writer, and selects only that exact posted confirmation entry.
- Legacy compatibility is limited to the exact identity-free legacy key when the snapshot has no cycle, block-hash or positive block-height evidence. Missing generation evidence cannot select cycle-aware keys; it fails closed and increments skipped for owner review.
- Added deterministic regression coverage proving an older cycle/block identity differs from a later reconfirmed generation and that later-cycle snapshots cannot use legacy fallback.
- Commits on `feature/android-independent-emergency-stop`:
  - `b9e3341017646957e69292d54522bc0c9d0074cc` — exact-generation backfill lookup
  - `af0ba7947c270157dfb2040feb016d831058325b` — generation isolation regression test
- Source inspection only. Tests/typecheck/build and PostgreSQL integration have not run; no database changed. No funds moved, transaction signed/broadcast, deployment or merge.
- Next: inspect transaction lifecycle persistence to ensure reorg snapshots retain the original block identity and journal cycle before relying on this repair path; add database-level regression coverage for old-reorg/new-confirmation coexistence.


## Milestone 116 — transaction generation lifecycle hardening (2026-12-06)

- Audited Bitcoin reconciliation state transitions. Confirmed that a detected finality loss preserves the previous verified block height/hash while marking the transaction reorged and clearing its verified flag; an independently final, owner-approved reconfirmation stores the new block evidence and advances the journal cycle.
- Confirmed generic client workspace merges preserve the server-authoritative transaction collection, so clients cannot overwrite the cycle/block audit fields through ordinary workspace sync.
- Extracted cycle advancement into `src/lib/walletTransactionGenerationPolicy.ts`. It advances only for a reorged transaction that is final and still owner-approved; invalid/negative counters and exhausted safe-integer generations fail closed instead of reusing an identity.
- Added deterministic policy tests for first/later reconfirmation, unfinalized chain, missing approval, normal confirmed/pending transactions, invalid counters and overflow.
- Commits on `feature/android-independent-emergency-stop`:
  - `2fec6e2034037ea23c2a5487cb3bb9e19256e724` — generation policy
  - `1a61748e0a35305b836d3452894d6ff5a9368224` — reconciliation integration
  - `ca23cb417395cfca746fc9ec507c77f56af0b599` — regression tests
- Source-level only: no TypeScript tests, build, live Bitcoin lookup, database integration or Android verification executed. No database changed, funds moved, transaction signed/broadcast, deployment or merge.
- Next: add opt-in PostgreSQL integration coverage that journals generation 0, records its reorg reversal, confirms generation 1 and proves a delayed generation-0 backfill cannot reverse generation 1.


## Milestone 117 — delayed backfill across confirmation generations (2026-12-06)

- Added the missing `journalCycle` field to the confirmed-transaction object constructed by `backfillHistoricalWalletJournal`. Previously the SQL query read the current workspace cycle, but the confirmed branch discarded it before calling the live journal writer; a delayed backfill could therefore reuse cycle 0 for a later confirmation.
- Added an opt-in PostgreSQL integration scenario to the existing disposable-database outbox test: post generation 0, mark it reorged and reverse it, post generation 1 with a new block, persist the current workspace/ledger state, then run historical backfill. Assertions require the newer cycle-1 key to remain posted and the older generation's reversal link to remain present.
- Test cleanup now removes the fixture workspace before deleting its owner row.
- Commits on `feature/android-independent-emergency-stop`:
  - `8633778a1bb7ae87b86e8d32e41a68c4f50f0f85` — preserve cycle in confirmed backfill
  - `f27b54d4425a8163e6f97e258968be9e3479b0ca` — PostgreSQL regression scenario
- Source and test code committed; integration test is opt-in and has NOT been executed. Requires `JERRY_JOURNAL_TEST_DATABASE=1` and a disposable PostgreSQL database name containing `test` or `tenant`. No database was connected/changed during this work, no funds moved, no transaction signed/broadcast, deployment or merge.
- Next: run this test and the TypeScript/build suite once a working disposable PostgreSQL environment and GitHub Actions runner are available; inspect SQL/runtime behavior before marking verified.



## Milestone 118 — historical backfill and live reorg concurrency audit (2026-12-06)

- Traced historical reorg backfill through `backfillHistoricalWalletJournal`, live event processing through `ensureWalletTransactionJournaled`, and the common reversal writer in `src/db/journal.ts`.
- Confirmed both historical and live paths converge on `reversePostedJournalEntry`. That writer holds the shared execution STOP lease for its complete PostgreSQL transaction, takes a per-owner/per-original-entry transaction advisory lock, locks the original posted journal row with `FOR UPDATE`, then checks for an existing posted reversal before inserting another.
- Therefore two concurrent callers using different reversal idempotency keys for the same original entry serialize on the original-entry lock; the later caller returns the already-posted reversal rather than posting a second reversal. This also makes the historical entry-ID reversal key and live generation-key reversal converge on one reversal relationship.
- The live outbox worker additionally holds its claim row lock and shared execution lease while posting/finalizing. The backfill's initial candidate read can be stale, but the reversal writer revalidates the original entry under lock and is idempotent. Exact-generation selection from Milestones 115–117 prevents a stale reorg snapshot from selecting a later confirmation generation.
- No code change was justified: the reviewed supported paths already serialize and converge. Correction recorded in Milestone 119: migration `drizzle/0004_double_entry_journal.sql` does define `UNIQUE (reversal_of)` (PostgreSQL permits multiple NULLs). This database constraint independently prevents a second reversal row for the same original, while the application advisory/original-row locks provide orderly idempotent convergence. Direct SQL writes remain subject to the constraint.
- Source inspection only. No concurrency test, TypeScript test, build, PostgreSQL integration, migration, Android build or device verification was executed. No database was connected/changed, no funds moved, no wallet transaction signed/broadcast, deployment or merge.
- Added an opt-in PostgreSQL race scenario to `src/db/walletJournalOutbox.test.ts`: a live `ensureWalletTransactionJournaled` reorg reversal and `backfillHistoricalWalletJournal` run concurrently against the same original journal entry while using their distinct caller idempotency keys. The assertion requires exactly one posted row with `reversal_of` pointing to that original entry.
- Corrected an integration-test temporal-dead-zone defect discovered during this audit: the test previously called the dynamically imported journal/backfill functions before their `const` import bindings were initialized. Both imports now occur before first use.
- Regression-test commit on `feature/android-independent-emergency-stop`: `40f0a225999a27f6ab3ccdb9807467e300418498`.
- This test is source-only and opt-in; it has NOT been run. The existing PostgreSQL fixture must run in a disposable database with `JERRY_JOURNAL_TEST_DATABASE=1`. No database, wallet, migration, funds, signing, broadcast, deployment or merge was touched.
- Next: audit every wallet-journal reversal call site and the reconciliation report's treatment of missing versus ambiguous generation evidence.


## Milestone 119 — reversal call-site and generation-reconciliation audit (2026-12-06)

- Enumerated production wallet-journal paths: `server.ts` invokes `ensureWalletTransactionJournaled` for transaction reconciliation; `src/db/walletJournalOutbox.ts` invokes the same writer for durable live events; `src/db/financialReconciliation.ts` invokes it for confirmed historical postings and `reversePostedJournalEntry` for reorg backfill. `src/db/walletJournal.ts` is the shared wallet event adapter. Other direct reversal calls found in integration tests exercise the same public journal writer; no alternate production reversal writer was found in the inspected `src/db`, `src/lib`, and `server.ts` sources.
- Verified migration `drizzle/0004_double_entry_journal.sql` declares `UNIQUE (reversal_of)`, in addition to the per-owner/per-original transaction advisory lock and `FOR UPDATE` original-row lock in `reversePostedJournalEntryWithinLease`. The prior Milestone 118 statement that no database unique constraint had been established was incorrect; this entry corrects it. The migration has not been applied or tested against a live database in this work.
- Found a reporting gap: `reconcileFinancialTruth` previously reported a transaction as unreversed if any generation remained active, but did not tell the owner whether the current reorg's exact original generation was identified or whether only a different generation existed. It also lacked an explicit ambiguity field.
- Added `auditReorgedWalletTransactionGenerations`. It binds each reorged ledger row to its persisted cycle/block identity, allows the legacy key only when no generation evidence exists, reports an identified active original as `unreversedReorgedTransactions`, and reports a nonmatching/invalid generation with journal evidence as `ambiguousReorgGenerationTransactions`. Ambiguity is included in `integrityClean` failure.
- Reconciliation now reads the cycle from the matching workspace transaction and the original verified block evidence from the ledger. JSON transaction arrays are type-guarded so malformed/non-array workspace state does not crash SQL set expansion; missing generation evidence is handled conservatively by the audit.
- Added four deterministic tests in the release-suite-registered `src/lib/financialReconciliation.test.ts`: exact current-generation missing reversal vs older-generation ambiguity; malformed cycle metadata; legacy-key compatibility vs cycle-aware ambiguity; and mis-keyed reversal classified as ambiguous rather than missing. A duplicate set was also added to `src/db/financialReconciliation.test.ts`, which is not currently listed in the package test script.
- Commits on `feature/android-independent-emergency-stop`:
  - `ea97e74a37f9220b7b15323456afe55881fbb363` — exact-generation reconciliation status
  - `db69b23aa916e6e01b81044a58d6235009a2a0c1` — regression tests
  - `2cb35773ab2fa30529582cff6c1bc6b348b91193` — guard malformed workspace transaction arrays
  - `d2429483aae06cf65b42739fe8c2e556396f63fa` — classify mis-keyed reversal as ambiguous
  - `71ff420edb2f2b0bb97b86ab6611e903ae0dda82` — regression test for mis-keyed reversal
  - `66e67b4d135e15b7510ff23dd37a9460eddec4e7` — register all four generation-audit tests in the package release suite
- Existing `src/db/journal.integration.test.ts` already includes concurrent same-original reversal attempts and a historical-backfill/live-outbox reorg race. Milestone 118's additional `walletJournalOutbox.test.ts` scenario exercises direct live journaler vs historical backfill. These are opt-in PostgreSQL tests; none were executed here.
- Source inspection and test authoring only. No TypeScript test, build, PostgreSQL migration/integration, Android build/device test, real wallet operation, signing, broadcast, deployment or merge was performed.
- Next: inspect client/API consumers of the expanded financial-truth report and add end-to-end response assertions for missing vs ambiguous generation fields; run the unit and disposable-PostgreSQL suites when the runner/database environment is available.

## Milestone 120 — financial truth report surfaced in Jerry Wallet (2026-12-06)

- Traced the authenticated `GET /api/wallet/financial-truth` route in `server.ts`; it serializes the complete `reconcileFinancialTruth(uid)` report. The report includes both `unreversedReorgedTransactions` and `ambiguousReorgGenerationTransactions`, and sets `integrityClean=false` when generation ambiguity exists.
- Found that `WalletDashboard.tsx` did not consume this endpoint, so the improved generation audit was not visible in the owner-facing wallet UI.
- Added a typed, read-only financial-truth fetch to the wallet dashboard, with manual refresh, explicit unavailable state, balanced/integrity status, journaled-versus-eligible counts, and separate displays for identified missing reversals and ambiguous reorg generations. It also shows other integrity finding counts and the BTC satoshi reconciliation values.
- The UI explicitly states that ambiguity is not classified as a confirmed missing reversal and that the audit does not automatically repair or move funds. Failed report retrieval does not imply a clean wallet.
- Commit on `feature/android-independent-emergency-stop`: `bd8833d217bd32df9851ca1da88add831f5a9669`.
- Source inspection after commit confirmed the UI consumes the authenticated endpoint and renders both generation categories. The endpoint itself is a direct authenticated serialization route; no separate HTTP route test harness was found in the inspected application structure, so no endpoint-level test was added in this milestone.
- No test suite, typecheck, build, browser session, PostgreSQL integration, Android build/device test, financial backfill, wallet operation, signing, broadcast, deployment or merge was performed. PR #52 remains open/draft/unmerged; its base is `feature/android-keystore-device-signing-v2`.
- Next: review the wallet dashboard's data-loading lifecycle and error/retry behavior, then inspect the complete PR diff for unintended scope before selecting the next safe source-only improvement.

## Milestone 122 — generation-bound native STOP/RESUME recovery (2026-12-06)

- Audited native STOP/RESUME synchronization after Milestone 121. Existing UI blocked resume while a pending STOP request was recorded, but did not bind the recorded server confirmation to the exact local emergency-stop sequence. A lost pending-sync marker after process recreation could therefore leave insufficient evidence about whether the current local STOP generation had reached the server.
- Added `EmergencyStopResumePolicy`: resume eligibility requires a positive, non-exhausted local STOP sequence exactly equal to the persisted server-confirmed sequence, and no interrupted-resume marker.
- On successful server STOP synchronization, MainActivity atomically clears pending retry metadata and stores the exact confirmed local sequence. New STOP requests persist their local sequence.
- Before sending a server RESUME, MainActivity now requires the matching confirmation and durably commits a `resume_pending` marker. If confirmation is missing/stale or an earlier resume was interrupted, Jerry remains locally stopped and first re-synchronizes the shared STOP. The interrupted-resume marker is preserved until that STOP is actually confirmed.
- After successful server RESUME, the local emergency-stop controller is released; its sequence advances, so the previous server-confirmed STOP generation cannot authorize another resume. A failed server resume leaves the durable interrupted-resume marker, forcing STOP reconciliation before another attempt.
- Added four JVM policy tests for matching sequence, missing/stale confirmation, interrupted resume, and zero/exhausted sequence. Test source is committed but not executed.
- Commits on `feature/android-independent-emergency-stop`:
  - `1d7d2b6278aec53a28a30a884a938c1ada0b2a16` — policy
  - `f132cdd3b4e091fe278798a560bc0165d416de39` — initial tests
  - `4249dab61fd3262f4a12b9c9e7a672f66224212e` — MainActivity sequence-bound STOP confirmation and resume recovery
  - `ada1f498a9b3a661c9acbaf3a97af4e204ee6b48` — policy import
  - `bff3fb03d8127f260d757a855eea6b24630c8e50` — preserve interrupted-resume marker until STOP confirmation
  - `46888134d1fdff071cb9d33e113dbc93825f3377` — fail closed at exhausted generation counter
  - `1edb3305754766d8bbc8ac9f6babfdf1b4acac0a` — exhausted-generation regression test
- Repository hygiene correction: an intermediate contents-API write omitted the feature-branch argument and briefly added a duplicate MainActivity file on the default branch (commit `852b88a97c62f3be9f918f4a5ec7cd84d28efa01`). This was immediately removed in commit `812217c92e679c90bd91f988fae53e9a3bad72ff`. The intended changes are now on the feature branch; no merge, release or deployment occurred.
- Source review only. No Android/Kotlin tests, Gradle build, APK build, emulator/device run, backend integration or server request was executed. PR #52 remains open/draft/unmerged.
- Next: inspect native STOP/RESUME event delivery and retry callback behavior for duplicate or lost WebView bridge events, then re-check the full PR state and CI runner provisioning.

## Milestone 123 — native emergency-stop bridge-ready replay (2026-12-06)

- Reviewed the native-to-React event delivery path. MainActivity previously replayed pending STOP after a fixed 500 ms page-finished delay, but there was no acknowledgement that React had installed its AuthContext STOP/RESUME event listeners. If the event arrived before listener registration, it could be lost without a retry being scheduled.
- AuthContext now posts a small `emergencyStopBridgeReady` message after registering the native STOP/RESUME listeners. The existing trusted HTTPS localhost main-frame WebMessageListener handles that message and asks MainActivity to replay any durable pending STOP request.
- The readiness message carries no credential or authorization. Native origin and main-frame restrictions remain in force, and request-ID validation still applies.
- Retained the page-finished delayed replay as a secondary recovery path. Duplicate STOP event delivery remains idempotently coalesced by the React request-ID in-flight guard and the native active request ID.
- Updated `android-native/EMERGENCY_STOP.md` with the generation-bound RESUME and bridge-ready recovery behavior.
- Commits on `feature/android-independent-emergency-stop`:
  - `37c91078c8c7f154aa891660e473c21521453bc7` — AuthContext bridge-ready signal
  - `7fc6bdd1e167944c7341a812214d2de2041914ed` — native trusted bridge-ready handler
  - `0505dfcd255a02d25f62b48c51b8ef4cfc12ea7c` — emergency-stop documentation
- Re-fetched source and confirmed both sides of the handshake and the documentation are present. PR #52 remains open/draft/unmerged and mergeable at the time of inspection.
- No TypeScript tests, Gradle/JVM tests, APK build, emulator/device test, backend request, database operation, deployment or merge was performed. CI was not triggered by the final documentation-only commit; prior runner failures remain unresolved.
- Next: inspect whether the native bridge-ready signal can race the native WebView initialization or be replayed before pending state is restored, then perform a final branch/PR safety check.


## Milestone 125 — retry-aware duplicate native STOP delivery (2026-12-06)

- Follow-up inspection corrected an overstatement in Milestone 123: the React in-flight Set coalesced concurrent STOP token requests, but removed its key as soon as token retrieval completed. A duplicate native replay after that point could request another token before MainActivity's retry timer fired.
- Added `shouldDispatchNativeStopDelivery` in `src/lib/nativeStopDispatchPolicy.ts`. It permits the first delivery, suppresses repeats inside the 5-second native retry interval, and permits a new attempt once that interval has elapsed. Invalid timestamps/intervals and clock rollback fail closed.
- AuthContext now keys both in-flight and recent-delivery tracking by owner UID plus native request ID. The in-flight key is captured before asynchronous token work and removed using that exact key in `finally`, even if the authenticated user changes during the request.
- Kept the existing owner/request pending-auth policy. No permanent sent marker was introduced: native retry after the 5-second interval can request a fresh Firebase ID token, preserving recovery after offline, signed-out, or token-refresh failures.
- Added three deterministic tests covering duplicate suppression inside the retry window, re-dispatch at the retry boundary, and invalid timestamp/interval handling. These tests are committed but have not been executed.
- Commits on `feature/android-independent-emergency-stop`:
  - `c5e0f508e1b1685ad163a10b1b42463336c2c68f` — retry-window delivery policy
  - `659a9782f768e44b1c2a6cacf8c77fe57f1777e9` — policy regression tests
  - `542528434f1372bed79abd77e9b651084b3e8638` — AuthContext duplicate-delivery coalescing
  - `a32d9a8eee8add9510e85327f594b0d60b321818` — stable in-flight key across auth changes
- No native origin restrictions, owner authorization, server endpoint, STOP persistence, or RESUME rules were weakened.
- Source changes only. No TypeScript tests, typecheck, Gradle/JVM tests, APK build, emulator/device test, backend request, deployment, or merge was performed. PR #52 remains draft/open/unmerged pending final status recheck.


## Milestone 126 — interrupted RESUME crash recovery (2026-12-06)

- Audited the durable `resume_pending` lifecycle and found a crash window: after the server accepted RESUME and the local encrypted STOP record was released, the app ignored the Boolean result of clearing `resume_pending`. If the process crashed in this window, startup did not consult the marker, so the local controller could restore RUNNING while the durable marker still said an owner resume was interrupted.
- Added `EmergencyStopResumePolicy.shouldReengageAfterInterruptedResume`. On app startup, before WebView construction/navigation, a durable interrupted-resume marker now restores local STOP when the encrypted controller otherwise restores RUNNING. Existing STOPPED or LOCKED states are preserved; recovery does not overwrite an unverified LOCKED state.
- After server-confirmed RESUME, MainActivity now checks the commit result when clearing `resume_pending`. If cleanup fails or the controller is not RUNNING, it restores STOP when safely possible and requests shared STOP re-engagement. A LOCKED controller remains LOCKED while shared STOP re-engagement is attempted.
- Added a JVM policy regression test for interrupted-resume recovery after process recreation.
- Commits on `feature/android-independent-emergency-stop`:
  - `f413e6bba52d074481f13c36437c99defec76049` — initial recovery policy (subsequently corrected for Kotlin object scope)
  - `d639350b18826b85c0da5948d2e3d2fc7b7d53d2` — initial test placement (subsequently corrected for test class scope)
  - `9e6bf3aac818c7e3c9273f84fba0c0009ead98b1` — MainActivity startup and resume cleanup recovery
  - `15ae33d57a36b0ad371ecdd92765579b1b326415` — corrected policy object scope
  - `7ff4320c3e8cc89d4e0988a807d846ef2a63db27` — corrected test class scope
  - `8630ff2a9495dfb7d40bfa47f20f483d9130031a` — preserve LOCKED state during recovery
- Source review only. No Kotlin/JVM tests, Gradle build, APK build, emulator/device test, backend request, deployment or merge was performed. PR #52 remains open/draft/unmerged.


## Milestone 127 — encrypted STOP latch crash-boundary regression (2026-12-06)

- Audited the Android Keystore AES-GCM record and separate synchronous latch write ordering.
- Confirmed the intended release sequence is encrypted RUNNING record first, then clear the independent STOP latch. Reads prioritize an engaged latch over the encrypted record. Thus a crash after the encrypted RUNNING write but before latch-clear persistence must still restore STOP.
- Added an Android instrumentation regression test, `engagedLatchWinsOverNewerEncryptedRunningRecordDuringInterruptedRelease`, which simulates that exact persisted-state combination and asserts the latch wins, including its STOP sequence and reason.
- Commit on `feature/android-independent-emergency-stop`: `09054e11f6dea8b31f8e2b4af378fa51d2bf07ec`.
- Existing tests also cover a missing encrypted record while the latch remains engaged, a missing record with a surviving Keystore key, fresh initialization, and corrupted ciphertext.
- Source/test authored only. Instrumentation test has not run; no Gradle/APK/emulator/physical-device verification, backend request, deployment or merge.


## Milestone 128 — ignore late native sync callbacks after Activity destruction (2026-12-06)

- Reviewed the native STOP/RESUME request lifecycle across Activity recreation and process recovery.
- Confirmed pending STOP request IDs and intent are persisted in app-private preferences; a recreated Activity restores the request ID and replays it after the trusted bridge becomes ready. The native retry Handler is removed on destroy and the connectivity callback is unregistered; a new Activity registers its own callback.
- Identified a late-response edge case: the native HTTPS worker could finish after its Activity was destroyed, then its queued UI callback could still attempt to mutate synchronization state or display stale feedback from the dead Activity.
- Added a lifecycle guard at the start of the UI response callback. If the Activity is finishing/destroyed, it leaves durable STOP/RESUME recovery markers untouched. The next Activity instance replays pending STOP; an interrupted RESUME marker causes startup to re-engage local STOP before WebView creation.
- Commit on `feature/android-independent-emergency-stop`: `c65a0996597e4e66de7c2c86966ca57f59e05526`.
- Source inspection and edit only. No Kotlin/Gradle tests, APK build, emulator/physical-device test, backend request, deployment or merge.


## Milestone 129 — deduplicate overlapping native STOP/RESUME submissions (2026-12-06)

- Reviewed repeated dispatch sources: bridge-ready replay, page-finished replay, network-availability callbacks, and bounded retry scheduling can all request delivery of the same persisted STOP request.
- React-side retry-window suppression reduces duplicate token delivery, but the native bridge previously had no final in-flight guard for an identical action/request ID. A repeated message could start a second HTTPS call while the first was still running or its UI result was queued.
- Added an Activity-local concurrent request-key set keyed by action plus request ID. Only the first matching native submission starts HTTPS; overlapping duplicates receive an accepted/duplicate acknowledgement without starting another request. The key remains claimed through the UI result/state-commit callback and is released in its finally block.
- This is an in-process duplicate guard only. A new Activity/process can replay the durable request, so backend STOP/RESUME endpoints must remain idempotent; this change does not create cross-process exactly-once delivery.
- Commits on `feature/android-independent-emergency-stop`:
  - `82af5bd42345e19d6abe11d42a35c65b48286e14` — add native in-flight deduplication
  - `c7446149a7e5c0929856ee7d207221cabdcc2da0` — hold deduplication through UI state handling
  - `85aa48226e76901519027f93b2a1d67f38220269` — correct worker lifecycle block
- Source review/edit only. No Kotlin compile, tests, Gradle build, APK, emulator/device test, backend request, deployment or merge.


## Milestone 130 — durable backend idempotency for native emergency STOP/RESUME (2026-12-06)

- Re-audited the current Android client and corrected the previous finding: the native client already includes its stable `requestId` in the JSON request body. The missing link was backend acceptance and durable processing, not Android request generation.
- Added migration `drizzle/0013_emergency_stop_request_idempotency.sql` creating owner-scoped `jerry_emergency_stop_requests` receipts with a composite primary key on owner UID + request ID, action, SHA-256 payload fingerprint, resulting epoch and creation timestamp.
- Added `src/db/emergencyStopRequestStore.ts`. It validates request identity and payload, serializes identical owner/request pairs with a PostgreSQL transaction-scoped advisory lock, rejects reuse of an ID with a different action/reason, locks the singleton shared-control row, updates the shared STOP epoch and audit row in the same transaction, and records the idempotency receipt atomically.
- Replay handling does not reapply the historical action. It synchronizes the local mirror from the current canonical shared state, preventing an old RESUME receipt from clearing a newer STOP.
- Preserved the fail-safe resume ordering: for a fresh RESUME, the local instance is released inside the database transaction before the shared latch is changed; if the transaction fails, the route re-engages local STOP and the execution registry remains blocked. Duplicate RESUME receipts do not repeat the local release callback.
- Updated `POST /api/security/emergency-stop` to require a stable 8–128 character request ID, call the durable store, return request ID/replay status, return 409 for same-ID/different-payload reuse, and fail closed on persistence errors.
- Added `src/db/emergencyStopRequestStore.test.ts` covering one-time processing across retries, payload-conflict rejection, local-before-shared resume ordering, and no local release callback on replay. Registered it in the package test script.
- Relevant commits on `feature/android-independent-emergency-stop`:
  - `63d3f0c219a3467531a60265654254ac3a616fdd` — durable idempotency store
  - `6542fd3fdcd7792a95e610be31fe3dd769e1436b` — database migration
  - `28b60db0453c28576e7431ede30f6e9340084dfb` — resume callback ordering
  - `4c837cf6f6a5d4b4582dcf3d29c185e5783cb771` — route integration
  - `6d5d7594cbab12649fbf60232122e6e59be9e97a` — local STOP re-engagement on failed transaction
  - `51a5d7d9200de46a2adeedd9962edd4dbd20686f` — idempotency regression tests
  - `86c86c85bf72528d7f1d2b95f1eb2b1e9ca97712` — register tests in release suite
- PR #52 remains open, draft, and unmerged. The latest PR head observed during this milestone was `24322c720d8886c056307186254d421a92bfc1ad`; compare showed no commits behind the observed base. No merge or deployment was performed.
- Source and tests authored only. No TypeScript tests, typecheck, build, PostgreSQL migration/integration test, Android compile, APK build, emulator/phone test, or live backend request was executed. Migration 0013 must be applied to the configured database before this endpoint can accept requests successfully.


## Milestone 130 — durable backend emergency STOP/RESUME idempotency review and regression coverage (2026-12-06)

- Audited the native STOP/RESUME request from Android through the authenticated backend route and PostgreSQL request store.
- Confirmed the feature branch contains a durable jerry_emergency_stop_requests receipt table keyed by (owner_uid, request_id), with action, SHA-256 payload fingerprint, resulting epoch and creation time.
- applyEmergencyStopRequest serializes the same owner/request pair with a transaction-scoped PostgreSQL advisory lock; checks an existing receipt before changing shared state; rejects request-ID reuse with a different action/reason; and commits the shared control-row mutation, audit entry and idempotency receipt in one transaction.
- A replay returns the current shared execution-control row and a replayed marker. The server route synchronizes local state from the current shared row rather than reapplying the original STOP/RESUME action, preventing a delayed duplicate STOP from undoing a later RESUME or a delayed duplicate RESUME from clearing a later STOP.
- Confirmed the native HTTPS request now transmits its persisted request ID alongside action/reason. The backend requires a bounded request ID, keeps owner authentication, and retains explicit RESUME confirmation and the out-of-band hard-stop guard.
- Added src/db/emergencyStopRequestStore.test.ts covering atomic STOP/audit/receipt flow, replay without a second state transition, conflicting request-ID reuse, and rollback on audit failure. Registered it in the release test script.
- Commits authored in this continuation include:
  - 96926ee5264b89dad42feb47757ff28d313d84e5 — add request-store regression tests
  - a0586a3c5eb97f2d3725a726909fd2dd4a9d124c — register tests in release suite
  - f32ecc0cccd754a31045a4059b9fac56425b4976, 24322c720d8886c056307186254d421a92bfc1ad, c0abc9ce78cceff332e620955bc6240af4ebeb65 — remove redundant, unused duplicate implementation/tests/import discovered during source review
- Existing migration drizzle/0013_emergency_stop_request_idempotency.sql is retained because it creates the table used by the actual request store.
- Source review and test authoring only. No TypeScript test execution, typecheck, database migration, live HTTP request, Kotlin/Gradle build, APK, emulator/device verification, deployment or merge. PR #52 remains open/draft/unmerged.

- Additional Milestone 130 coverage: added a disposable-PostgreSQL integration test that runs two concurrent copies of the same owner/request ID, asserts exactly one epoch transition, exactly one durable receipt, and one replay result. Commit: 0c0dd37111a3b8d727eb403943e80980200e8807. This test is gated by JERRY_JOURNAL_TEST_DATABASE=1 and has not been executed.


## Milestone 131 — generation-bound RESUME and STOP/RESUME race fencing (2026-12-06)

- Concurrency review found that checking only `sharedControl.stopped` was insufficient: a RESUME request created for an earlier STOP could wait behind a newer STOP and still release it.
- Every distinct STOP request now advances the shared execution-control epoch, even when the latch was already stopped. Same-request retries are intercepted by the durable receipt and do not advance it again.
- RESUME now requires the exact positive `expectedEpoch` of the server-confirmed STOP generation. The backend validates it while holding the singleton shared-control row lock. A stale epoch or already-running state returns HTTP 409 without invoking the local release callback.
- The expected epoch is included in the idempotency payload fingerprint, so a request ID cannot be reused with a different generation.
- Android stores the shared epoch only after a successful STOP response with a valid positive epoch and a durable preference commit. A RESUME request sends that exact epoch; missing epoch or failed persistence keeps the phone stopped.
- Added unit coverage for every-distinct-STOP epoch advancement and stale/already-running RESUME rejection. Added a PostgreSQL integration race test: concurrent distinct STOP and RESUME from a stopped fixture must end stopped; either RESUME wins first and STOP fences it afterward, or STOP wins first and stale RESUME is rejected.
- Removed a duplicate test-file entry from the package test script.
- Commits on `feature/android-independent-emergency-stop`:
  - `8a6bd48084009f3efbd7af999228b30cd028fa8f` — advance epoch on each distinct STOP and reject RESUME when running
  - `ac4a7a15a36685689663c22523d896ba9e039e89` — add unit tests for epoch fencing
  - `ad5e68db826acd2f8d90d42f98ac70b7110ccdb0` — add PostgreSQL STOP/RESUME race test
  - `e7ef122fdd42291fdeb3a2f163c8bf16c02ff854` — remove duplicate test registration
  - `f72019bd2f451cfb135e26d93dc147ba034cd1b4` — require exact confirmed STOP epoch in store
  - `b91757ef4ba28a7e08d060069bc83203548f4c84` — enforce expected epoch in backend route
  - `cc4e5d961a9ecef38662c8543d728689855421e9` — native Android stores/sends confirmed shared epoch
  - `9b17dea239fcbb9e813e31cb4ee6f7497d553578` — update tests for expected epoch
  - `2cbd7e065f80ada741e31f30baa13adb5525ce5c` — fix fresh-RESUME test fixture
  - `d4f550f4dd73232d463f439dac16dd6777f3cf2f` — fail closed when STOP response omits shared epoch
- PR #52 remains open, draft and unmerged. No merge, deployment or production database migration was performed.
- Source/tests authored only. No TypeScript/JVM tests, typecheck, build, PostgreSQL race test, Gradle/APK build, emulator or physical-device test, or live backend request was executed.

- Follow-up regression: `bf4f3a603884046ab7d523ca0ed85cab9fcc402a` adds a deterministic test proving that a newer STOP invalidates a waiting RESUME even while the shared latch remains stopped; the local-release callback must not run.


## Milestone 132 — Android STOP completion epoch preservation and worker-launch recovery (2026-12-06)

- Audited native STOP/RESUME recovery and found a regression introduced by generation-bound RESUME: successful STOP cleanup called `SharedPreferences.Editor.clear()`, which also erased `server_shared_stop_epoch`. The local STOP confirmation sequence remained, but the next RESUME would fail closed because its required server epoch had disappeared.
- Added `EmergencyStopResumePolicy.stopSyncCompletionState(serverEpoch, localStopSequence)`. It returns a completion record only when both values are valid positive, non-exhausted generations.
- STOP completion now clears transient retry/request metadata while explicitly retaining the confirmed shared server epoch and local STOP sequence. If either value is invalid, cleanup does not commit and STOP synchronisation remains pending.
- Added JVM unit tests verifying both values are retained for valid completion and invalid generations cannot finalize cleanup.
- Hardened the native HTTPS worker launch: if `Thread.start()` throws a runtime exception, the Activity releases the in-flight request key; STOP remains pending and retry is scheduled, while RESUME remains stopped and its pending in-memory request is cleared with owner-visible feedback.
- Re-reviewed Activity destruction handling: late callbacks return without clearing durable markers; startup still restores local STOP when an interrupted-resume marker survives. Network callback and retry Handler cleanup remain in `onDestroy()`.
- Commits on `feature/android-independent-emergency-stop`:
  - `f5ef2404a4476976889c478811c7e49d1b4e4863` — preserve confirmed server epoch through STOP metadata cleanup
  - `fa6b81e126aca2f59f1824519231538e2156ce81` — recover if native worker thread cannot start
  - `36835b172c8681344aec0797e81e24c5734ef397` — add validated STOP completion state policy
  - `3053f70ad66f0ff682be11d70846f6bcad43e77e` — integrate completion state into MainActivity
  - `4f5c414c8976a330dd555ce5965c61b910e20528` — add STOP epoch-preservation tests
  - `cc2e07f9a4a43073614c3b42235574e16be4c110` — make test assertions Kotlin-null-safe
- Source and tests authored only. No Gradle/JVM tests, Kotlin compile, APK build, emulator or physical-device test was run. No server deployment or merge.


## Milestone 133 — monotonic Android server STOP epoch persistence (2026-12-06)

- Follow-up concurrency audit identified an out-of-order response race: two distinct STOP requests can be in flight; a delayed response for the older request could arrive after a newer STOP response and overwrite the saved server epoch with a lower value.
- Added `EmergencyStopResumePolicy.newestConfirmedServerEpoch(currentEpoch, responseEpoch)`, rejecting invalid response generations and selecting the greater valid epoch.
- Native STOP response persistence now reads/merges/commits the epoch under a shared-preferences synchronization block. This prevents a delayed older STOP response from rolling back the newer server generation. The existing request-ID callback guard still prevents an obsolete response from clearing current pending STOP metadata.
- Added JVM unit tests for both response orderings and invalid epochs. The policy test file now contains nine test methods.
- Commits on `feature/android-independent-emergency-stop`:
  - `49a6bbc4eb21be9629c373ebbdf5d472e8f3ed40` — monotonic epoch policy
  - `8e6a1a392f6127901872b7cea5bb9aef27f893cd` — synchronized monotonic persistence
  - `096721f629f131b625f1892b3f6ecab923c9e164` — regression tests
- Source/tests authored only. No Kotlin compile, JVM/Gradle test execution, APK build, emulator or physical-device verification, backend deployment or merge.


## Milestone 134 — strict server STOP epoch response validation (2026-12-06)

- Continued native response-boundary audit. The previous code used permissive `JSONObject.optLong`, which can coerce numeric strings and accept values that were not represented as a valid integer JSON epoch.
- Added `EmergencyStopResumePolicy.parsePositiveServerEpoch`. It accepts only actual integral JSON number types in the positive, non-exhausted Long range; rejects strings, fractional values, non-finite values, zero, negatives and exhausted values.
- Native STOP confirmation now requires strict epoch parsing before persisting the shared STOP generation. It then applies the monotonic epoch merge from Milestone 133 under synchronized preference read/commit.
- Added JVM regression coverage for Long, Int and integral Double values plus string, fractional, zero, negative and Long.MAX_VALUE rejection.
- Commits on `feature/android-independent-emergency-stop`:
  - `76fad23925d11f644859ee693dd0d6fd7c1fd709` — strict epoch parser
  - `588c59e7ce3ec60b2dc0e8fbe5e3f945a20b31a0` — require strict parsing in native response handling
  - `9d59a61bcde572d91df17cbf9781897e78f40322` — parser regression tests
- Source/tests authored only. No Kotlin compile, JVM/Gradle test execution, APK build, emulator or physical-device verification, backend deployment or merge.


## Milestone 135 — interrupted RESUME restores the shared STOP (2026-12-06)

- Lifecycle audit found a cross-device recovery gap: after the backend committed RESUME, Android could crash before local release/recovery-marker cleanup. Startup restored the phone's local STOP, but did not necessarily re-engage the shared server STOP, potentially leaving cloud execution enabled while the phone appeared stopped.
- Startup now checks the durable `resume_pending` marker and, unless a durable `pending_stop` already exists, creates a fresh owner-authenticated STOP request with a new idempotency request ID before WebView construction. The existing trusted bridge-ready flow replays it after authentication becomes available.
- The existing interrupted-resume marker is preserved until the fresh STOP is server-confirmed. If preference persistence fails, the marker remains the recovery anchor for the next launch; local STOP remains engaged.
- Added `EmergencyStopResumePolicy.shouldQueueServerStopAfterInterruptedResume` and JVM unit coverage for queueing when needed, preserving an already-pending STOP, and ignoring absent interrupted-resume markers.
- Commits on `feature/android-independent-emergency-stop`:
  - `57571eca262468ad92421a4cdcf18be043177931` — add shared STOP recovery policy
  - `15c4c01af03a3d641097761850aab410f43ea8ef` — add regression tests
  - `72f844bb1430ee32fb26c048b2e6db683d22d082` — queue shared STOP during interrupted-resume startup recovery
- PR #52 remains open, draft and unmerged. Source and tests authored only. No JVM/Gradle test, Kotlin compile, APK build, emulator or physical-device test, live backend request, deployment or merge was performed.


## Milestone 136 — reassert shared STOP after uncertain RESUME (2026-12-06)

- Extended the RESUME failure-path audit. A rejected/uncertain server RESUME, unavailable owner-auth token, or native worker-thread launch failure previously left the phone locally stopped but could leave the shared server state dependent on the reason for failure.
- Each of those failure paths now creates a fresh durable native STOP request through the existing owner-authenticated synchronization flow. The local STOP remains engaged, the interrupted-resume marker remains until shared STOP confirmation, and the standard retry/backoff path handles unavailable network/authentication.
- Successful RESUME behavior is unchanged; failures never release the local controller. Existing release/marker-cleanup failures already re-engaged shared STOP and remain covered by that path.
- Commit on `feature/android-independent-emergency-stop`: `a64e4e25980f7a8e6eab0ed0dd3084ce5ba44b4a` — reassert shared STOP after uncertain resume.
- PR #52 remains draft/open/unmerged. Source-only change; no Kotlin/JVM/Gradle test, compile, APK, emulator/device, live backend request, deployment or merge was performed.


## Milestone 137 — bind owner RESUME to the exact confirmed STOP epoch (2026-12-06)

- Native concurrency audit found a time-of-check/time-of-use gap: the worker read `server_shared_stop_epoch` when constructing the HTTPS request, after the owner had confirmed RESUME. A newer STOP response arriving between confirmation and worker dispatch could therefore change the epoch sent by the already-confirmed RESUME.
- RESUME now snapshots the valid server STOP epoch synchronously when the owner confirms, and atomically persists it as `resume_expected_epoch` with the durable `resume_pending` marker. The HTTPS worker reads only this captured epoch; it never substitutes a newer value from the shared-epoch preference.
- Added `captureConfirmedResumeEpoch` policy and JVM regression coverage for valid, missing, zero and exhausted generations. MainActivity now validates the snapshot through this policy before persisting/sending it.
- Commits on `feature/android-independent-emergency-stop`:
  - `b9bc201d42d02c0edceffde8ecd9ed605713740f` — bind owner RESUME request to captured epoch
  - `bc1b61dcaf4190fdb9ca715f48083ace704dbe0b` — add epoch capture policy
  - `30be1a4d653a671f4482fc0b59acd3ef83028be5` — add regression tests
  - `537e8679d2bc99aba445553276bdc46dc7e95c74` — validate and persist captured epoch in MainActivity
- Source/tests authored only. No Kotlin/JVM/Gradle test execution, compile, APK build, emulator/physical-device test, live backend request, deployment or merge was performed.


## Milestone 138 — verify exact backend RESUME response epoch (2026-12-06)

- Backend response audit found native RESUME release relied on HTTP 2xx plus `sharedControl.stopped=false` and `executionBlocked=false`, but did not verify the returned epoch corresponded to the exact owner-confirmed STOP generation.
- Added `confirmsEmergencyStopServerEpoch`: STOP requires a valid positive returned epoch; RESUME additionally requires a valid captured `expectedResumeEpoch` and exact returned epoch `expectedResumeEpoch + 1`. Missing, malformed, stale, unexpected or exhausted epoch values fail closed.
- Integrated the epoch policy into `postEmergencyStopToOwnerBackend` before the response can be treated as confirmed; the existing caller releases local STOP only after this validation and the other strict shared-state checks.
- Added JVM unit coverage for exact expected epoch, mismatched/stale/missing/exhausted values, STOP epoch presence and unknown actions.
- Commits on `feature/android-independent-emergency-stop`:
  - `c524218afabffac8c6c4b7dddded1b70f40cce11` — response epoch policy
  - `36f995202edadd38a943e24b0290f8ce90927952` — regression tests
  - `5c731002479d43b3ebf108fe2490a648b4dad7d0` — MainActivity integration
- Source/tests authored only. No JVM/Gradle test execution, Kotlin compile, APK build, emulator/physical-device test, live backend request, deployment or merge was performed.


## Milestone 138 — prevent duplicate owner RESUME submissions (2026-12-06)

- Native lifecycle review found the STOPPED button remained visually available as a fresh RESUME action while `resume_pending` or an in-memory pending resume request was already active. A second tap could enter the generic invalid-resume path and unnecessarily create a new shared STOP request.
- STOPPED UI now explicitly shows `RESUME PENDING • STOPPED` while server confirmation is in progress. Repeated taps show a keep-stopped explanation and do not create another request. Jerry remains stopped until the original server response is validated and local recovery completes.
- Commit on `feature/android-independent-emergency-stop`: `fb6000c0512e22af8b1f70d298344c4aa7392697` — prevent duplicate owner resume while confirmation pending.
- PR #52 remains draft/open/unmerged. Source-only UI/lifecycle change; no Kotlin compile, tests, Gradle, APK, emulator/physical-device test, backend request, deployment or merge.


## Milestone 139 — bind backend acknowledgements to the native request ID (2026-12-06)

- Response-validation audit found native code validated HTTP status, shared STOP state and epoch, but did not compare the backend's echoed `requestId` with the exact UUID submitted by this Activity. A mismatched/stale response could otherwise be considered for local state transition if its other fields happened to match.
- Added `matchesEmergencyStopRequestId` and integrated it before parsing/accepting shared control state. Missing, malformed or different IDs fail closed for both STOP and RESUME.
- Added JVM policy tests for exact match, missing ID, mismatched ID and invalid submitted ID.
- Commits on `feature/android-independent-emergency-stop`:
  - `7486892af237e136e1c5297d2a92ea73a13abae7` — require exact native request ID in stop acknowledgements
  - `f44223de796f32ca76a943007c809119074dade6` — add response request-ID regression tests
  - `6af0da9c9190282764523ca9dd9f937989940244` — reject mismatched acknowledgement IDs in MainActivity
- Source/tests authored only. No Kotlin/JVM/Gradle tests, compile, APK, emulator/device verification, live backend request, deployment or merge performed.


## Milestone 140 — verify current shared state before accepting RESUME (2026-12-06)

- Race review found a delayed successful RESUME POST response is only a transaction-time snapshot. A newer STOP can commit on another owner-authorized session before the phone receives that response; the old response could still show the expected resulting epoch and running state.
- Native RESUME now performs a second authenticated GET of the exact emergency-stop status endpoint after validating the POST acknowledgement. Local STOP release is accepted only if the current shared state is still running, execution is not blocked, and the current epoch remains exactly the generation produced by the confirmed RESUME. A newer STOP, unavailable status endpoint, malformed state, or changed epoch fails closed and follows the existing shared STOP reassertion path.
- Extended the exact endpoint policy to allow only GET status reads and POST owner updates; all other methods, hosts and paths remain rejected. Added regression tests for GET allowlisting, non-POST/GET method rejection and stale/current RESUME readback.
- Commits on feature/android-independent-emergency-stop: 7b2785cf0310ee6f56f9052e819eb54d520810e3; a36feb45e77f6f16ae5325acb9e8e55d3c84e4a8; 53712919069eb2b90412dfaf4ad34c01323743bb; 1e667c20c5b3a89ebeb52ff82e18385b465d60c4; 4b9120d235a306ae12735eeab7158f07ea9dcbd9.
- Source and tests authored only. No Kotlin/JVM/Gradle tests, compile, APK build, emulator/physical-device test, live backend request, deployment or merge performed. The additional GET narrows the stale-response race but cannot make a phone-local UI transition atomic with future server-side STOPs; the shared server execution gate remains authoritative.


## Milestone 141 — clear captured RESUME generation on durable completion (2026-12-06)

- Follow-up lifecycle review confirmed the successful RESUME path durably cleared resume_pending but retained the captured resume_expected_epoch preference. The stale value was not reused while the marker was false, but retaining it was unnecessary recovery state and could confuse later diagnostics.
- The successful local-release completion now removes resume_expected_epoch in the same synchronous preference commit that clears resume_pending. If the commit fails or the process is interrupted, both recovery markers remain available and the existing fail-closed recovery path remains active.
- Commit on feature/android-independent-emergency-stop: 9056cae63e25ab2949278bd698594459db72b5bc.
- Backend review confirmed GET /api/security/emergency-stop is owner-authenticated, reads PostgreSQL shared execution control, synchronizes the local SQLite mirror by shared epoch, and returns sharedControl plus executionBlocked. The fresh GET readback therefore uses the intended canonical state and fails closed on store/synchronization errors.
- Source-only review/change. No Kotlin/JVM/Gradle tests, compile, APK build, emulator/physical-device test, live backend request, deployment or merge performed.


## Milestone 143 — atomic local STOP compare-and-release (2026-12-06)

- Follow-up concurrency review found that Milestone 142's Activity-level sequence comparison and subsequent controller release were two separate synchronized operations. A concurrent native STOP could theoretically engage between the comparison and release.
- Added `EmergencyStopController.releaseIfSequence(ownerConfirmed, expectedSequence)`. It checks the exact positive, non-exhausted local STOP generation and performs the durable release under the controller's single lock. If a newer STOP acquired the lock first, the method returns null and leaves STOP engaged; if the release acquires the lock first, a later STOP runs after it and re-engages STOP. This closes the local check/release TOCTOU window.
- MainActivity now uses the atomic controller API and routes a superseded/failed release through the existing fail-closed shared STOP reassertion path. Updated feedback no longer claims every failure necessarily means LOCKED.
- Added controller tests for stale-generation rejection, exact-generation success and required owner confirmation.
- Commits on `feature/android-independent-emergency-stop`: `7e765b1dfd0292c3c5b7a91608aeb63f2c967d08`; `cdb8b455a253da37bc3fb5bbf9389399de38d93f`; `78eaa2568d2a2ec622833b1b67af5b08119073f6`; `471dae5b4d270e91df25b95890cf6b966ae59b06`.
- Source/tests authored only. No Kotlin/JVM/Gradle tests, compile, APK build, emulator/physical-device test, live backend request, deployment or merge performed.


## Milestone 144 — test atomic RESUME persistence failure (2026-12-06)

- Reviewed the encrypted STOP store and controller release failure path. If `releaseIfSequence` passes the generation check but the durable RUNNING write fails, `persistOrLock` must leave the in-memory controller LOCKED; the memory store's previously persisted STOP record must remain engaged. The Android encrypted store also writes the RUNNING ciphertext before clearing its independent latch, so a failed latch clear remains fail-closed.
- Added controller regression tests proving atomic RESUME persistence failure transitions to LOCKED while the stored STOP remains engaged, and zero/exhausted expected local sequences are rejected without changing STOP state.
- Commit on `feature/android-independent-emergency-stop`: `1a7631c6eb0f8bc3d09a846940d9a7a2e0e43db0`.
- Source/test authored only. No Kotlin/JVM/Gradle tests, compile, APK build, emulator/physical-device test, live backend request, deployment or merge performed.


## Milestone 145 — reject release at exhausted local STOP generation (2026-12-06)

- Reviewed both native controller release APIs. `releaseIfSequence` already rejected `Long.MAX_VALUE`, but the general owner-confirmed `release()` path reached `releaseLocked()` and could persist RUNNING with the exhausted generation unchanged. That created inconsistent release semantics and removed the local STOP latch without a fresh generation.
- `releaseLocked()` now rejects an exhausted sequence before timestamp or persistence work. The controller therefore remains STOPPED and the existing durable STOP record remains engaged. Added a regression test initializing an exhausted persisted STOP and proving the general owner release throws while preserving STOPPED/sequence/record.
- Commits on `feature/android-independent-emergency-stop`: `a3283ec415c1930b6f976b4219581d4413c76323` (controller guard), `cdbbe39e43ef67312186b7ed6e8a6e8352ea1f45` (regression test).
- Source/test authored only. No Kotlin/JVM/Gradle tests, compile, APK build, emulator/physical-device test, live backend request, deployment or merge performed.


## Milestone 146 — native emergency-stop recovery audit (2026-12-06)

- Reviewed the latest native Android emergency-stop controller, encrypted store, and MainActivity at feature head `cdbbe39e43ef67312186b7ed6e8a6e8352ea1f45`.
- Generation exhaustion is fail-closed: STOP can remain engaged at Long.MAX_VALUE, while both release paths reject an exhausted generation. Production MainActivity uses the atomic `releaseIfSequence` method; a newer local STOP cannot be released by an older RESUME callback.
- Encrypted persistence ordering remains conservative: STOP commits the independent latch before the encrypted record; RESUME commits encrypted RUNNING state before clearing the latch. A failed persistence operation leaves the controller blocked/LOCKED or the durable latch engaged.
- RESUME captures the owner-confirmed server epoch and local STOP sequence before dispatch. Interrupted/uncertain resume paths reassert shared STOP. The native worker's Thread.start RuntimeException path removes its in-flight key and routes to retry/reassertion; this previously identified edge is already handled.
- No new code change was justified by this audit. PR #52 remains draft/open/unmerged. No Kotlin/JVM tests, Gradle compile, APK build, emulator/physical-device test, live backend request, deployment or merge was performed.


## Milestone 147 — Android network and app-boundary audit (2026-12-06)

- Reviewed native emergency-stop URL allowlisting, its unit tests, AndroidManifest.xml, and android-native/app/build.gradle.kts at PR #52 head `cdbbe39e43ef67312186b7ed6e8a6e8352ea1f45`.
- Native sync allowlist permits only GET/POST to the exact configured HTTPS emergency-stop origin/path and rejects alternate/lookalike hosts, extra paths, query/fragment, user-info credentials, HTTP, and mismatched ports.
- Manifest disables Android backup and cleartext traffic. App minSdk is 29 (Android 10), targetSdk 35, compileSdk 35; backend origin build configuration rejects non-HTTPS or path/query/user-info-bearing origins.
- No concrete defect identified; no code change warranted. Source review only; no Kotlin/JVM tests, Gradle compile, APK build, emulator/device test, live backend request, deployment or merge performed.


## 9. Verification update — 2026-12-06 (Milestone 148)

- [x] Audited Android native Activity startup and lifecycle recovery at PR #52 head `cdbbe39e43ef67312186b7ed6e8a6e8352ea1f45`: startup restores an interrupted local RESUME to STOP before WebView construction and queues a fresh shared STOP when a prior RESUME may have reached the server.
- [x] Confirmed pending STOP metadata is persisted before dispatch; bridge-ready and page-finished callbacks replay pending delivery after the web bridge is available. Network callbacks and retry handlers are unregistered/removed on Activity destruction.
- [x] Confirmed an HTTPS worker completing after Activity destruction leaves durable markers untouched; a later Activity can recover. Duplicate native submissions are suppressed per Activity/request/action, while backend idempotency remains the cross-instance safety boundary.
- [x] Audited Firebase token delivery: token retrieval is followed by a current-UID check; token-observer results are generation/UID guarded; pending STOP is retried after sign-in; listeners are removed on provider teardown.
- [x] Confirmed the WebMessageListener accepts only the trusted `https://localhost` main frame, STOP synchronization remains available while stopped, and device-approval signing rechecks the local execution gate at confirmation time.
- [!] No source change was justified by this source review. A RESUME request ID is Activity-local; if the Activity is recreated mid-RESUME, startup deliberately treats the durable `resume_pending` marker as interrupted and reasserts STOP rather than attempting an automatic resume. This is conservative and fail-closed.
- [!] Source inspection only. No Kotlin compilation, JVM/instrumentation tests, Firebase token exchange, live backend request, emulator, APK installation or physical-device lifecycle test was run. Backend origin remains a deployment prerequisite.
- [x] PR #52 remains open, draft, unmerged and mergeable at the reviewed head. No merge or deployment performed.


## 10. Verification update — 2026-12-06 (Milestone 149)

- [x] Audited the native Android device-signing key lifecycle and WebView bridge commands at PR #52 head `cdbbe39e43ef67312186b7ed6e8a6e8352ea1f45`.
- [!] Found that the trusted-main-frame bridge exposed `deleteDeviceSigningKey` as a direct destructive operation without a separate native owner confirmation.
- [x] Patched `MainActivity.kt` on PR #52: key deletion now requires the emergency-stop execution gate to be open, displays an Android-native confirmation dialog, and rechecks the gate immediately before deletion. Cancel/back paths report rejection; web content cannot silently erase the key.
- [x] Commit: `e1a14b18a5abceaaf863333f2d53bb9bff24fd9b`.
- [!] Source inspection and patch review only. No Kotlin compile, unit/instrumentation test, APK build, emulator or physical-device test was run. The UI callback's cancellation and dialog lifecycle behavior remain to be covered by Android tests/device verification.
- [!] Public-key retrieval remains non-destructive; signing still requires the native owner approval dialog and rechecks the emergency-stop gate. The private key remains non-exportable Android Keystore material.
- [x] PR #52 remains draft and unmerged; no deployment or external action performed.


## 11. Verification update — 2026-12-06 (Milestone 150)

- [x] Audited device enrollment and approval challenge implementation at PR #52 head `e1a14b18a5abceaaf863333f2d53bb9bff24fd9b`: `deviceRegistrationStore.ts`, `deviceApprovalChallengeStore.ts`, `deviceApprovalSigningProof.ts`, schema migration `0021`, related tests, and the `/api/devices` routes in `server.ts`.
- [x] Confirmed new registrations are pending by default; approval requires an active, separately enrolled approver with a signing public key; approver and target registrations must differ.
- [x] Confirmed the ECDSA P-256 proof binds purpose, challenge ID, nonce, owner UID, approver device ID, target registration ID and expiry; server fetches the challenge under authenticated owner scope and verifies against the active approver's stored public key.
- [x] Confirmed 5-minute challenge lifetime at issuance, shared owner rate limiting on enrollment/challenge/complete routes, and transactional challenge consumption + target activation with row locks and conditional updates. A consumed challenge cannot activate a target a second time.
- [x] Confirmed direct registration activation helper is not imported by `server.ts`; the reviewed HTTP activation path uses the signed challenge flow.
- [!] No confirmed self-approval or replay bypass found in this source review. No source change justified.
- [!] Remaining assurance gaps: no runtime route/database concurrency tests or penetration test were run in this milestone; Android signing key is configured with `setUserAuthenticationRequired(false)`, so it relies on the native confirmation UI and app process boundary rather than per-signature biometric/device-credential gating. Consider a future opt-in biometric-bound key design with explicit recovery/re-enrollment behavior; do not silently change it because it materially changes device UX and recovery.
- [!] Source inspection only. No test/build/database migration/live Firebase/API/emulator/device verification performed.
- [x] PR #52 remains draft and unmerged; no deployment or external action performed.


## 12. Verification update — 2026-12-06 (Milestone 151)

- [x] Audited device revocation and recovery at PR #52 head `e1a14b18a5abceaaf863333f2d53bb9bff24fd9b`: device registration schema/store, challenge store, server routes, Firebase auth middleware, Android Keystore signing store and instrumentation test sources.
- [x] Confirmed registration status supports `pending`, `active`, and `revoked`; `revokeDeviceRegistrationForUser` updates active registration to revoked, owner-scoped in SQL.
- [!] Confirmed the reviewed `server.ts` exposes list/register/approval-challenge/approval-complete routes, but no device revocation route. The store-level revoke helper is not imported by the server.
- [!] Confirmed `requireAuth` verifies Firebase ID tokens (and production owner UID), but does not bind requests to an active device registration or check registry revocation. Therefore registry status alone does not immediately revoke a Firebase session or block that device's other authenticated API requests. Device registry is not yet an access-revocation enforcement layer.
- [!] No complete lost-device recovery or signing-key rotation workflow found in the reviewed files. Android Keystore signing key is non-exportable and has a delete operation, but deleting a local key is not server-side session/device revocation.
- [!] No code change made: adding a superficial revoke endpoint would not solve API access while the API authenticates bearer Firebase tokens without device binding. Correct remediation requires an explicit device-bound session/request authorization design, revocation checks on protected routes, secure owner recovery, and tests for existing sessions/in-flight requests. This changes the security architecture and must be implemented coherently rather than by adding an isolated endpoint.
- [!] Source inspection only. No runtime tests, build, database migration, live Firebase/API, emulator or device test performed.
- [x] PR #52 remains draft and unmerged; no deployment or external action performed.


## 13. Implementation update — 2026-12-06 (Milestone 152, foundation)

- [x] Added `src/lib/deviceRequestProof.ts` on PR #52: canonical newline-delimited request proof binds protocol version, Firebase owner UID, registered device ID, HTTP method, exact path, SHA-256 body digest, 13-digit millisecond timestamp, and per-request nonce. ECDSA P-256/SHA-256 verification uses the registered public JWK; private key material is rejected.
- [x] Added `src/lib/deviceRequestProof.test.ts` covering valid signature, method/path/body/owner tampering, stale timestamp, malformed signature, path traversal/query rejection, and unsupported method.
- [x] Registered the new test file in `package.json` test command.
- [!] This is a cryptographic verification primitive only, deliberately not an authorization middleware. It does not yet load an active device, atomically consume a nonce in shared PostgreSQL, enforce device revocation on an API route, or have an Android client request-signing bridge. Do not use it to authorize requests until those controls are integrated.
- [!] The verifier enforces a 60-second clock-skew window. Replay prevention still requires a shared durable unique nonce store and an atomic active-device check; in-memory replay caches are explicitly unsuitable for multi-instance production.
- [!] Source changes reviewed only. No TypeScript test, lint, build, APK, backend/database integration, emulator or device test ran (Termux Bun remains unavailable and CI runner jobs have not started).
- [x] PR #52 remains draft/open/unmerged; no deployment or external action performed.


## 14. Implementation update — 2026-12-06 (Milestone 153, narrow device authorization pilot)

- [x] Added SQL migration `drizzle/0022_device_request_nonces.sql` and Drizzle schema for durable request nonces, unique per device registration + nonce, with expiry index.
- [x] Added `src/db/deviceRequestNonceStore.ts`: reads the active owner-scoped device signing key; atomically locks the device registration row, verifies it remains active, removes expired nonce rows, and inserts the presented nonce under a shared PostgreSQL uniqueness constraint. Duplicate nonce => replay result; revoked/missing device => inactive result.
- [x] Added fail-closed `src/middleware/deviceRequestAuth.ts`: requires prior Firebase auth, exact owner UID/method/path binding, rejects query strings and non-empty request bodies, verifies ECDSA proof against the active registered public key, then consumes the nonce. Database errors return 503; invalid proof 401; inactive device 403; replay 409.
- [x] Added `GET /api/security/device-session-check` protected by Firebase auth, a shared owner rate limit (120/minute), and device proof middleware. The endpoint returns only an authorization confirmation and owner UID; it performs no sensitive operation.
- [x] Updated readiness check to require migration `0022_device_request_nonces.sql`.
- [x] Added middleware rejection tests and registered them with the existing proof tests in the package test command.
- [!] Not yet integrated with Android request signing: `DeviceSigningKeyStore` still needs a native method/bridge to sign the exact canonical request and send the proof header. The endpoint cannot yet be used by the Android UI until that integration is completed.
- [!] This is a narrow read-only pilot, not blanket device-bound enforcement. Other authenticated API routes still rely on Firebase authentication only. No device-revocation route or full lost-device recovery has been added.
- [!] The public key is loaded before the nonce transaction; the transaction rechecks and row-locks active device status before consuming. This protects the pilot against revocation before nonce consumption. Since the pilot handler is read-only, no operation is held under the row lock after consumption; future mutating endpoints need an execution/authorization lease spanning the protected operation or an equivalent final revocation check.
- [!] No database migration applied, TypeScript tests, lint, build, CI job steps, emulator, APK or physical-device verification performed. Termux Bun remains unavailable; prior GitHub Actions runner provisioning issue remains unresolved.
- [x] PR #52 remains open/draft/unmerged; no deployment or production action performed.


## 15. Implementation update — 2026-12-06 (Milestone 154, Android native device-request signing bridge)

- [x] Extended `DeviceSigningKeyStore` with `signDeviceSessionCheck(ownerUid, deviceId)`. It generates a fresh 32-byte cryptographic nonce and millisecond timestamp, fixes method to `GET`, path to `/api/security/device-session-check`, and body digest to SHA-256 of the empty body, then signs the exact newline-delimited `jerry-device-request-v1` canonical payload using the existing non-exportable P-256 Android Keystore key.
- [x] Native method emits the signed proof and URL-safe base64 proof header expected by the server middleware. Corrected the canonical delimiter to actual newline characters (not literal backslash+n).
- [x] Added trusted-origin/main-frame WebMessage command `signDeviceSessionCheck`; native host checks the emergency-stop execution gate before signing and again before returning the proof to WebView. It only signs the fixed read-only endpoint; JavaScript cannot choose arbitrary method/path/body for this bridge operation.
- [x] Added TypeScript bridge helper `signNativeDeviceSessionCheck` and connected Device Management's “Verify this device session” action to the protected API endpoint. The normal API client supplies the Firebase bearer token; the new header carries the device proof.
- [x] Added Android instrumentation test covering the exact fixed route, empty-body digest shape, timestamp/nonce fields, base64url header encoding, and ECDSA signature verification against the registered public JWK.
- [!] Android instrumentation test, Kotlin compilation, APK build, TypeScript lint/tests and backend integration have not been run. No emulator or physical phone verification. The previously observed CI jobs failed before steps started; no fresh successful runner evidence.
- [!] This bridge is limited to the read-only session-check pilot. It does not yet sign arbitrary API requests and does not retrofit device-bound authorization onto other endpoints. The owner device must already be enrolled and active; the configured HTTPS backend and migration 0022 must be deployed/applied before a live check can succeed.
- [x] PR #52 remains open/draft/unmerged. No merge, deployment, external account changes, or destructive actions performed.

- [x] Additional fail-closed hardening after review: request signing now requires the already-enrolled Android Keystore alias and reads its existing certificate; it does not call the enrollment key-creation path. If the key is missing after reinstall/reset, signing fails rather than silently generating a replacement that cannot match the server registry. Added an instrumentation regression test asserting no alias is created.


## 16. Implementation update — 2026-12-06 (Milestone 155, signed device revocation pilot)

- [x] Added owner-scoped transactional `revokeOtherDeviceRegistrationForUser`. It locks the active device rows in stable order, allows revoking only a different active device, and refuses to revoke the final active recovery device. The state change and deletion of that device's outstanding request nonces commit in one transaction.
- [x] Added pure `deviceRevocationPolicy.ts` and tests for eligible revocation, final-device protection, inactive/missing target, and self-revocation rejection; registered the suite in `package.json`.
- [x] Extended device request proof allowlist to one narrowly scoped bodyless `DELETE /api/devices/{registration UUID}/revoke` operation, in addition to the existing read-only session-check. UUID path is canonical; query strings, arbitrary methods/routes and request bodies remain rejected. Verified proof's Firebase UID, active device public key, signature, timestamp and shared one-time nonce before the route handler.
- [x] Added rate-limited `DELETE /api/devices/:registrationId/revoke` route. It requires Firebase auth plus a valid proof from another active registered device. The route does not require the execution gate, so owner security revocation remains available during emergency STOP.
- [x] Added Android Keystore signing for the exact DELETE path with a fresh nonce/timestamp and empty-body digest. Native bridge shows an explicit confirmation dialog and rechecks emergency STOP before and after signing. Existing enrolled key is required; it does not silently create a replacement.
- [x] Added TypeScript bridge helper and Device Management action. The UI can revoke another active device from the current active Android device and refreshes the registry after server confirmation.
- [x] Added Android instrumentation test for canonical DELETE proof and ECDSA signature verification; added route allowlist and revocation policy tests.
- [!] Revocation is effective for routes that enforce device-bound proof (currently session-check and this revocation route). It does NOT yet invalidate Firebase ID tokens or automatically block the revoked device from the rest of the Firebase-only API routes. Extending device proof across all API operations requires explicit client integration for Android, web and desktop; no blanket lockout was introduced.
- [!] The final active device cannot be revoked through this route. A separately designed owner recovery/rotation process is still required for lost-device scenarios where no other active device remains.
- [!] No tests, TypeScript build, Android compilation, instrumentation, database migration or emulator/device execution performed. Termux Bun remains unavailable and previous hosted Actions failures occurred before steps. Changes are source-reviewed only.
- [x] PR #52 remains open/draft/unmerged; no deployment or production action performed.


## Milestone 156 — device-bound authorization coverage audit (2026-12-06)

- Reviewed PR #52 current feature head `7304ff07dcaf7e9cdc5a33a5e5443df400515936`, server route registration, Firebase auth middleware, device proof middleware, device registration store, nonce store and API client.
- Confirmed Firebase authentication calls Firebase Admin `verifyIdToken(token, true)`; production additionally pins the configured `JERRY_OWNER_UID`.
- Confirmed device-bound request proof is currently enforced only on `GET /api/security/device-session-check` and `DELETE /api/devices/:registrationId/revoke`. Both require an active enrolled device key and one-time PostgreSQL nonce.
- Confirmed revocation is owner-scoped, requires a different active device, serializes active-device changes, refuses revocation of the final active recovery device and deletes the target device's outstanding nonces.
- Critical finding: revoking a device registration does not itself invalidate Firebase tokens. Other Firebase-only API routes remain accessible to a still-valid Firebase session, including sensitive wallet, security, storage, workspace and task routes. Their other approval/STOP controls remain separate safeguards.
- Added `docs/DEVICE_BOUND_AUTHORIZATION_AUDIT_MILESTONE_156.md` to PR #52. It records route families, current boundaries and a safe phased rollout.
- No route middleware was broadened in this milestone: the current request-proof protocol is restricted to fixed bodyless endpoints, and global enforcement would break browser/desktop clients or risk owner lockout. General method/path/raw-body signing plus client recovery must be implemented before selected high-impact routes are enforced.
- Verification: source inspection only. No migration, tests, typecheck, lint, Android compile, APK, emulator, backend or physical-device test was run. No merge or deployment.
- PR #52 remains open, draft and unmerged. Its mergeability currently reports false; investigate base-branch conflicts/checks before any future merge consideration.
- PR #54 remains open, unmerged and currently reports mergeable=false.


## Milestone 157 — general device-request signing protocol groundwork (2026-12-06)

- Added `src/lib/deviceRequestProtocol.ts`: creates signed-request fields from exact raw request bytes, hashes those bytes with SHA-256, uppercases/validates HTTP method, rejects query/fragment/traversal/backslash paths and caps request body at 1 MiB.
- Added `src/lib/deviceRequestProtocol.test.ts`: covers exact body-byte digest binding (including JSON whitespace/key-order changes), empty body hashing, path/method rejection and body-size/type rejection. Registered test in package.json.
- Added `docs/GENERAL_DEVICE_REQUEST_SIGNING_PROTOCOL.md`: specifies canonical fields, exact raw-body requirements, server verification, nonce/revocation serialization and staged route rollout.
- Existing signature verifier and current two-route allowlist were not broadened. No claim of general device-bound API enforcement.
- Important integration gaps remain: Express raw-body capture, generic server middleware, Android native bridge signing and sending identical request bytes, web/desktop enrollment/signing or scoped session alternative, and high-impact route enforcement.
- Verification: source files and test cases added only. No test runner, typecheck, lint, build, Android compile, APK, emulator, backend or physical-device test was run. No migration, merge or deployment.


## Milestone 158 — server-side raw-body verification pilot (2026-12-06)

- Updated the global Express JSON parser with a `verify` hook that preserves the exact request bytes as `req.rawBody` before JSON parsing.
- Extended `requireDeviceRequestProof` to hash captured raw bytes, enforce a 1 MiB cap, require captured `application/json` bytes for signed POST requests, reject bodies on the existing GET/DELETE pilots, and retain the active-device lookup, ECDSA verification and durable nonce consumption.
- Added one read-only signed JSON pilot endpoint: `POST /api/security/device-request-body-check`. It accepts only the expected probe marker and returns the captured byte count and SHA-256 digest; it performs no mutation.
- Expanded the explicit route allowlist and middleware route-policy test for this pilot. Existing GET session-check and DELETE revocation routes remain enabled.
- This does not yet provide a general API signing bridge: Android cannot yet sign arbitrary request body bytes and submit the same bytes through the API client; web/desktop integration and high-impact route enforcement remain outstanding.
- No endpoint beyond the dedicated read-only probe was newly protected. No DB migration or deployment.
- Verification: source review only. Tests, typecheck, lint, build, HTTP integration, Android compile/APK/emulator/device test were not run.


## Milestone 159 — Android Keystore signed-body pilot integration (2026-12-06)

- Added `DeviceSigningKeyStore.signDeviceRequestBodyCheck(ownerUid, deviceId)`. Native code fixes method `POST`, path `/api/security/device-request-body-check`, and the exact JSON body `{"probe":"device-proof-body-v1"}`; hashes those UTF-8 bytes and signs the standard device-request canonical fields with the existing non-exportable enrolled P-256 Keystore key.
- The native method refuses to create an enrollment key and returns the exact body string alongside its proof header. The canonical delimiter is a real newline.
- Added trusted WebMessage command `signDeviceRequestBodyCheck` in MainActivity. It checks the emergency-stop execution gate before signing and again before returning the signed body to the WebView. JavaScript cannot select the method, path, or body.
- Added `signNativeDeviceRequestBodyCheck` and a Device Management action that sends the returned body string unchanged to the read-only pilot endpoint. The UI independently hashes the same string and compares byte count and digest with the server response.
- Added Android instrumentation source test covering fixed body, raw-body digest, and ECDSA signature verification.
- Scope remains the single fixed read-only probe. No arbitrary method/path/body signing, no mutation endpoint, no general API-client interception, no web/desktop proof client and no sensitive route rollout.
- Source inspection only. Kotlin/Android instrumentation, TypeScript tests, typecheck, lint, build, HTTP integration, APK, emulator and physical-device verification were not run. No merge, migration or deployment.

- Follow-up source review corrected the instrumentation verifier to use the exact newline canonical delimiter and added a fail-closed test asserting the body signer does not create a missing enrollment key.


## Milestone 160 — signed-body authorization middleware verification (2026-12-06)

- Refactored `requireDeviceRequestProof` into `createDeviceRequestProofMiddleware(dependencies)`; production remains wired to the real active-key lookup, ECDSA verifier, PostgreSQL transactional nonce consumer and SHA-256 helper. Tests can now exercise the complete middleware decision path without connecting to production services.
- Expanded `src/middleware/deviceRequestAuth.test.ts` with real P-256 WebCrypto key generation and signed proof construction. Cases cover valid signature + exact captured JSON body + fresh nonce; changed body bytes and altered whitespace; missing/malformed proof and Firebase identity; query-string rejection and explicit route allowlist; inactive/revoked device before nonce consumption; revocation between key lookup and nonce consume; replayed nonce; simulated concurrent same-nonce requests; database failure; missing raw-body capture; and payloads over 1 MiB.
- The concurrent nonce test uses a deterministic in-memory fake. It does not replace a PostgreSQL concurrency/integration test. Production row-lock + unique-index behaviour remains source-inspected only.
- Test file is already registered in `package.json`; no package script change required.
- Verification: source inspection only. Node test suite, TypeScript, lint, build, PostgreSQL integration, HTTP server integration, Android instrumentation, APK, emulator and physical-device tests were not run. No migration, merge or deployment.


## Milestone 161 — PostgreSQL device nonce integration suite (2026-12-06)

- Added `src/db/deviceRequestNonceStore.integration.test.ts`, gated by `JERRY_DEVICE_NONCE_TEST_DATABASE=1`, non-production `NODE_ENV`, and `SQL_HOST` / `SQL_USER` / a database name containing `test` or `tenant`.
- Against a disposable PostgreSQL database, the suite:
  - races two independent nonce-consumption calls using the same device+nonce and asserts exactly one is consumed and one is replayed;
  - races target-device nonce consumption against owner-authorized revocation while retaining a separate requesting/recovery device; accepts only the valid serialized outcomes and verifies later requests fail as inactive;
  - installs a uniquely named, narrowly scoped temporary trigger to force a real insert failure inside the transaction, verifies expired-nonce cleanup rolls back, removes the trigger/function, then retries the same nonce successfully.
- Trigger/function names are UUID-derived and cleanup is in `finally`; the test is explicitly blocked from production. It mutates only its disposable test database schema temporarily. The suite must only be run against an isolated throwaway PostgreSQL database.
- Registered the suite in the `package.json` test script.
- Verification: source inspection only. The integration test has NOT been executed; PostgreSQL service and disposable database credentials were not available in this work session. No tests/typecheck/lint/build, migration, merge or deployment.

- Follow-up safety hardening: the integration suite also requires `DATABASE_URL` to be unset because the shared pool factory gives it precedence over the explicit `SQL_HOST` test connection. This prevents a misleading safe test database name from accidentally routing the suite to a different configured database.

## Milestone 162 — distributed device-authorization failure review (2026-12-06)

- Reviewed the current PR #52 head after Milestone 161. Each application process owns its own PostgreSQL pool, while the nonce table's unique (device_registration_id, nonce) constraint and PostgreSQL registration-row locks provide the shared cross-process coordination point. consumeDeviceRequestNonceForUser and revokeOtherDeviceRegistrationForUser both lock the active registration row; a request that reaches nonce consumption after revocation commits is rejected as inactive.
- Confirmed the preliminary active-public-key lookup is not the final authorization decision: nonce consumption re-checks active registration status under a row lock before allowing middleware to call the route. The middleware catches key lookup, proof verification and nonce-store failures and returns HTTP 503 without calling the route handler.
- Added a middleware regression test for a database outage during active signing-key lookup. It asserts HTTP 503, zero nonce-consumption attempts and zero route-handler calls. Existing nonce-store outage test continues to cover failure during nonce consumption.
- Important boundary: a request that successfully consumes its nonce immediately before a later revocation is already admitted; this is normal request-admission ordering, not a guarantee that revocation can cancel an already-authorized in-flight route. High-impact routes will need their own transaction/lease recheck immediately before side effects.
- Multi-instance verification is still pending. The PostgreSQL integration suite races independent transactions through the shared test pool, but has not been run and does not yet launch separate application processes or verify independent pool connections/server workers. Add a true two-process/independent-pool integration test before claiming deployment-level multi-instance proof.
- Verification: source inspection and GitHub commit only. No Node tests, TypeScript, lint, build, PostgreSQL integration, HTTP integration, Android instrumentation, APK, emulator or physical-device tests were run. No migration, merge or deployment.

## Milestone 163 — independent-process PostgreSQL nonce replay test (2026-12-06)

- Extended the disposable-PostgreSQL integration suite to launch two independent Node.js child processes concurrently. Each child imports a fresh module graph and creates its own `pg.Pool`; neither process shares JavaScript memory, locks or a pool with the other.
- Both child processes submit the exact same owner/device/nonce tuple to `consumeDeviceRequestNonceForUser`. The integration assertion requires the two outcomes to be exactly one `consumed` and one `replayed`, validating the database-backed serialization path across process boundaries.
- The child processes inherit the explicitly configured disposable SQL host/user/password/database, force `NODE_ENV=test`, and use an empty `DATABASE_URL` so the shared pool factory selects the explicit test connection. The parent integration test retains its production guard and test/tenant database-name check.
- This is an integration test addition only. It has not been executed because no isolated PostgreSQL service/credentials were available. No evidence yet from two live server instances, no TypeScript/test/lint/build result, and no deployment-level claim.
- Verification: source inspection and GitHub commit only. No migration, merge or deployment.

## Milestone 164 — device-proof HTTP instance concurrency coverage (2026-12-06)

- Extended the disposable-PostgreSQL integration suite to start two independent Express HTTP listeners on separate ephemeral localhost ports. Both listeners use the actual production `requireDeviceRequestProof` middleware and the shared PostgreSQL-backed active-key/nonce stores.
- The fixture now generates a real P-256 signing key pair and stores only its public JWK in the device registration. The test signs the exact JSON body, owner UID, device ID, method, path, timestamp and nonce, then sends the same signed request concurrently to both HTTP listeners.
- The assertion requires exactly one HTTP 200 and one HTTP 409. This checks that replay protection is enforced at the HTTP middleware boundary across two server instances, not just by direct store calls. The earlier Milestone 163 child-process test separately exercises the nonce store from two independent Node processes/pools.
- Scope limitation: the two Express listeners run in one integration-test process and use the shared test database pool in that process; they are separate HTTP server instances, but this test alone is not a full multi-process HTTP deployment simulation. Cross-process nonce-store coverage remains in the child-process test.
- Database outage behavior remains fail-closed at middleware level (HTTP 503 before route execution) and is covered by dependency-injected middleware tests. A live HTTP/database-disconnect fault injection has not been run or added here.
- Verification: source edits and GitHub commit only. No PostgreSQL test execution, HTTP test execution, TypeScript, lint, build, Android instrumentation, migration, merge or deployment.

## Milestone 165 — live HTTP database-outage fail-closed regression (2026-12-06)

- Added `src/middleware/deviceRequestAuth.http.test.ts`, a standalone HTTP integration regression that creates an isolated PostgreSQL `pg.Pool` aimed at a locally reserved then closed ephemeral TCP port. It does not read or connect to the configured Jerry database and cannot affect production data.
- The test creates a valid P-256 signed request and sends it twice through an Express HTTP server using `createDeviceRequestProofMiddleware`. The active-key dependency performs a real PostgreSQL `SELECT 1`, which fails because the isolated endpoint is unavailable.
- Assertions require HTTP 503 on both attempts, a fresh database lookup on each request, zero nonce-consumption attempts, and zero protected-route executions. This demonstrates no cached active-device authorization is used after the database connection fails.
- Registered the test in the package `test` script. Existing middleware tests also cover failure during nonce consumption; this new HTTP test focuses on failure at the active-key lookup stage.
- Verification: source changes only. The HTTP test, PostgreSQL integration suite, TypeScript, lint, build, Android tests and APK were not run in this environment.


## Milestone 166 — revocation race at protected-operation boundary (2026-12-06)

- Audited the current device-proof middleware, PostgreSQL nonce consumption, device revocation transaction, and shared execution-control lease. Confirmed the proof middleware atomically checks the signing device as active while consuming its nonce, but route execution occurs after that admission transaction has committed. A later revocation cannot retroactively cancel an already-admitted request.
- Found a concrete race in `revokeOtherDeviceRegistrationForUser`: the revocation transaction locked the owner's active-device rows and checked that the target was active and not the requester, but the pure policy did not explicitly require the requesting device to still be present in that locked active-device set. If the requester was revoked after nonce admission but before the route transaction, the earlier proof could otherwise remain sufficient to revoke another device.
- Fixed `assessDeviceRevocation` to require the requesting device to remain active in the transaction's locked snapshot, returning `requester_not_active` before target/recovery checks. The store converts this decision to an explicit error; the route returns HTTP 403. The requester check is deliberately evaluated before the one-active-device guard so a revoked requester is classified as unauthorized, not merely as the last recovery device.
- Added a regression test representing the exact interleaving: proof admitted, requester subsequently absent from the active-device set, then attempted revocation. Expected result is `requester_not_active`.
- Commits on PR #52 branch: policy `f9d8a1a44f8a791fca67a8d294dcc6a347208fd7`; policy test `73e8dc083fdc743eb432c0623fc537d9ad47b91e`; transactional store `b79679f014a853c43c3c4a713aaa31102bc92dd2`; route response `9f7fab8da870ef62417b2ff13f8213c9c876d594`; policy ordering correction `82c8fa90ff82549579178cb988e7869fc1f5fe79`.
- Broader audit finding: device-bound proof is still intentionally enforced only on the two read-only probes and device-revocation endpoint; other Firebase-authenticated routes are not yet generally device-bound. Do not interpret this patch as global device authorization coverage.
- Emergency STOP remains separately enforced by shared execution-control leases/epoch checks on protected execution paths. The revocation endpoint intentionally remains usable as a recovery/security control while execution is stopped; this change does not add a general STOP gate to device revocation.
- Verification: source inspection and GitHub writes only. Tests, TypeScript, lint, build, PostgreSQL integration, HTTP race execution, Android instrumentation, APK, emulator and physical-device tests were not run. No production database, migration, merge or deployment.


## Milestone 167 — high-impact execution route race audit (2026-12-06)

- Audited the current server route implementations for wallet income/transfer staging, on-chain sync and reconciliation, settlement approval, task creation/execution, provider dispatch, private storage upload/download/deletion, security restore, and shared STOP/epoch handling. This was a source-level audit; no production operations were performed.
- Financial routes: incoming BTC settlement evidence performs read-only chain verification through `dispatchWithSharedExecutionLease`, rechecks the dispatch epoch, then records the pending settlement and approval under `withSharedExecutionLease`. Outgoing BTC transfer validates the exact approved `bitcoin_transfer` scope (asset, network, destination, amount, fee), reserves the approval and records only a pending transfer under the shared lease. The route does not broadcast a Bitcoin transaction or move funds. Wallet reconciliation and sync fence remote reads by STOP epoch and persist state under a shared execution lease.
- Owner approval: settlement approval refreshes Bitcoin finality outside the long-held STOP lock, binds the refreshed evidence to a transaction snapshot, and rechecks that snapshot while committing the approval under the shared lease. Task approval and self-upgrade approval are committed with their linked state; self-upgrade approval requires security audit and test status to have passed.
- Task execution: task admission and durable start occur under shared leases; adapter dispatch is fenced by a short lease; a STOP/epoch monitor aborts the research adapter; durable completion and response handoff occur under a final shared lease. The currently registered adapter remains read-only research. This audit does not establish that all task categories are executable.
- Provider dispatch: provider token/cost reservations are protected by shared leases; outbound requests dispatch under a short lease and await responses lock-free; responses are rejected if the STOP epoch changes. Provider fallback does not continue after a stale-epoch rejection.
- Private storage: upload is admitted under STOP, dispatches under a short lease, checks epoch after upload, and records metadata under a final lease. Deletion intentionally holds the shared lease across external object deletion and metadata removal. Download URL generation is owner-scoped read access and is not an execution mutation; it remains available during STOP by design. The upload compensation path may issue a DELETE for the newly created, not-yet-recorded object after STOP; this is cleanup of the request's own orphan candidate, not deletion of an existing owner file. This exception should remain narrowly scoped and audited.
- No additional race requiring a code change was confirmed in the reviewed high-impact paths. The central invariant is that admission middleware alone is insufficient; the routes above use shared leases or epoch rechecks at the durable side-effect boundary. Some read-only/account-management routes intentionally remain accessible during STOP. The device-proof middleware is still not rolled out globally to every Firebase-authenticated API; that remains a separate security rollout requiring compatibility and lockout planning.
- Scope limitation: no actual Bitcoin transaction broadcast or external wallet signing is implemented by the reviewed transfer-staging route. Do not describe it as a functioning send-money feature. No real financial transfer, payment, provider charge, file deletion, cloud mutation, or production deployment was performed.
- Verification: source inspection only; no test, typecheck, lint, build, PostgreSQL integration, HTTP race, provider, Android instrumentation, APK, emulator or physical-device execution. No source code change, migration, merge or deployment in this milestone.


## Milestone 168 — staged device-bound authorization rollout design (2026-12-06)

- Inspected current `deviceRequestAuth` middleware, owner Firebase authentication, exact raw-body proof protocol, route allowlist, Android signing support, and current server route inventory.
- Confirmed proof enforcement remains limited to GET `/api/security/device-session-check`, POST `/api/security/device-request-body-check`, and DELETE `/api/devices/:registrationId/revoke`. The native client has fixed probe flows; a generic arbitrary-path signing interface is not established. Therefore a blanket middleware rollout now would risk breaking owner access or locking out recovery.
- Added `docs/DEVICE_BOUND_AUTHORIZATION_ROLLOUT.md` defining the invariant and staged rollout tiers. It requires Firebase owner identity + active enrolled device + exact method/path/raw-body proof + transactional nonce + operation-specific approval + shared STOP/epoch check + idempotency/tenant checks. Admission proof is explicitly not a permanent authorization lease.
- Tier 1 candidate is owner approval decision after a constrained native operation-descriptor signing bridge exists. Tier 2 includes wallet staging/settlement, task execution/recovery, self-upgrade, provider dispatch, private storage mutations and restore. Tier 3 covers remaining state-changing APIs. Global enforcement is deferred until supported clients, recovery and integration tests are proven.
- Added compatibility safeguards: no arbitrary JS-supplied signing paths, no Firebase-only fallback after a route becomes device-proof-required, no automatic fail-open when PostgreSQL is unavailable, STOP must preserve inspection/recovery access, and no global rollout before Android instrumentation and race tests pass.
- Documentation commit on PR #52 branch: `b98bc79adc036a2f654edbab5f14ff47d576946c`.
- No runtime code changed. No tests, typecheck, lint, build, PostgreSQL, HTTP, Android instrumentation, APK, emulator, physical-device, production policy, merge or deployment changes. This milestone is a design/coverage-control step, not an implementation claim of global device-bound authorization.


## Milestone 169 — constrained Android approval decision signing pilot (2026-12-06)

- Added `DeviceSigningKeyStore.signApprovalDecisionRequest` on PR #52 branch. It accepts only owner UID, registered device ID, a UUID approval ID and the literal decisions `approved` / `rejected`; constructs POST `/api/security/approvals/:id/decision` and exact JSON body `{"decision":"..."}`; hashes the exact UTF-8 body and signs the canonical method/path/body/owner/device/timestamp/nonce with the existing non-exportable Android Keystore P-256 key.
- Added a native WebMessage operation `signApprovalDecisionRequest`. It presents an explicit confirmation dialog for both approval and rejection, checks the local emergency-stop gate before presenting, immediately before signing, and immediately before returning the proof. It accepts no arbitrary method, path, body or digest from JavaScript.
- Added `signNativeApprovalDecisionRequest` and wired the Security Center approval decision action to use native signing when hosted in the Jerry Android app. Browser fallback remains for compatibility while the pilot is disabled.
- Extended server-owned device proof allowlist for only POST `/api/security/approvals/{UUID}/decision`. Added allowlist tests and Android instrumentation coverage that checks exact body digest, canonical signature verification and rejects invalid decision/path input.
- Added opt-in route enforcement in `server.ts`: when `JERRY_REQUIRE_DEVICE_PROOF_FOR_APPROVAL_DECISIONS=1`, the route requires Firebase owner auth, execution STOP gate, shared device-approval rate limit, device proof, and a shared execution lease around the approval decision commit. The flag is OFF by default to preserve web compatibility until the Android flow is actually built, tested and deployed. With the flag enabled, Firebase-only calls cannot reach the handler.
- Documentation updated: `docs/DEVICE_BOUND_AUTHORIZATION_ROLLOUT.md`.
- Source commits on PR #52 branch include: `a5c4f5111e83697e3938c75132e05e5fad9e5618`, `8e851333d924c0c73ef34abb6d9fbee06792fc4c`, `484ef8f8bf11a93fa0b77404040c89842e9f4f8e`, `779af31577313e0f2dddfd9d97a8744724db0488`, `33ffca7eefdca09903586dddfacb0b0689ef7942`, `720bf4a764006d5f1b2b1c491fdd47b9a65bd16e`, `c7f3c0fd465821440449773e06eff63d26201efc`, `e24246b62049754813a66fc44cfbef388518871d`, `436ac43a4d9158b36c28567f3bb506d193ad154e`, `c1512514d023767eda400a414bce0d7ef32e43c9`, `7df9c166605237eecaaada1674750216e256dae4`, `258a2f8db21e387ed13af322ed040b8f164b5a20`.
- Important limitation: this is an opt-in pilot implementation, not global device-bound enforcement. The feature flag remains disabled by default. Do not enable it in production until Android instrumentation, TypeScript typecheck, lint, build, HTTP + PostgreSQL integration and Android 10 APK installation tests pass.
- No tests, typecheck, lint, build, migrations, APK packaging, emulator/physical-device run, production flag change, merge or deployment were executed in this milestone.


### Milestone 169 follow-up verification note

- Added native pre-dialog validation for owner UID, device ID, UUID approval ID and allowed decision; increased the bridge timeout for explicit owner confirmation to 120 seconds so a normal human confirmation pause does not discard the request.
- Added middleware-level valid-signature admission test for exact UUID-scoped approval route; instrumentation test canonical newline encoding was aligned with the server's LF-delimited protocol.
- Final code head observed on PR #52: `bb19c9216391f705cf4db017a936e66aad264da3`. PR #52 remains open/draft/unmerged and currently reports mergeable. No workflow run is associated with this latest head at time of check. The previous observed runs for head `0d58716768f852dd806d2404c0fbf2aa226a7c00` failed before steps were created (`steps: null`); no build/test commands executed.
- No production feature flag was enabled. No tests, typecheck, lint, build, APK, emulator or Android 10 physical-device verification has run.

## Milestone 170 — signed approval HTTP / PostgreSQL integration coverage (2026-12-06)

- Extended the existing disposable-PostgreSQL-gated `src/db/deviceRequestNonceStore.integration.test.ts` with an HTTP approval-decision harness using the production `requireDeviceRequestProof` middleware, the real shared PostgreSQL approval store, and `withSharedExecutionLease`.
- The harness captures exact raw JSON bytes before parsing and submits an actual ECDSA P-256 signed `POST /api/security/approvals/{UUID}/decision` request. It asserts a valid owner/device proof reaches the decision handler and persists the approval as approved.
- Added replay coverage against a fresh pending approval: first use succeeds and the duplicate signed nonce receives HTTP 409.
- Added tenant isolation coverage: a valid proof from the authenticated owner cannot decide an approval belonging to a different owner; the foreign approval remains pending. A proof whose signed owner UID differs from the verified Firebase UID is rejected with HTTP 401.
- Added shared emergency-STOP coverage: an otherwise valid signed approval request while the shared execution control is stopped receives HTTP 423 and leaves the approval pending. The test saves and restores the prior STOP state and cleans up test approval/audit rows.
- Existing companion coverage remains in place: independent Node processes with separate PostgreSQL pools race on the same nonce; two HTTP listeners race through production proof middleware; revocation races and post-revocation denial; SQL-trigger failure and transaction rollback recovery; Android instrumentation checks exact approval body digest, fixed route, canonical signature, and rejects arbitrary operation inputs.
- Code commits on PR #52 branch: `198da93a5b9b767184fc403c4b295941c4f3016a` (HTTP approval decision harness, replay, STOP) and `45cbb118b03109ace6bda1b0ddece8e6093be384` (replay test uses a fresh pending approval), followed by `05ed95e26d1c2a2c8f0181dd906d9c29a65566d4` (owner identity and cross-owner isolation).
- The integration suite is gated by `JERRY_DEVICE_NONCE_TEST_DATABASE=1` and requires a disposable PostgreSQL database. It has NOT been executed. No PostgreSQL service/credentials were available in this continuation, and no test, typecheck, lint, build, migration, APK packaging, emulator, Android 10 physical-device, or live HTTP server test was run.
- This test harness exercises the actual middleware, database stores and STOP lease but is not a boot of the complete production Express server with Firebase Admin authentication. Its auth context is a test fixture. The feature flag `JERRY_REQUIRE_DEVICE_PROOF_FOR_APPROVAL_DECISIONS` remains OFF by default; do not enable until CI, full-server/Firebase integration, PostgreSQL tests and Android API 29 instrumentation pass.
- PR #52 remains open, draft and unmerged. No merge, production flag change, deployment, financial action or external side effect occurred.

### Milestone 170 CI allocation check

- New PR-triggered runs were created for code head `05ed95e26d1c2a2c8f0181dd906d9c29a65566d4`: Android Native Verification run `47699374887` and Jerry CI run `47699375086`.
- Both jobs completed as failure before runner allocation: Android job `android` and CI job `verify` each reported `runner_id=0`, empty runner name, and zero steps. No workflow command ran. This is runner provisioning/account-level evidence, not a test failure in the changed code. It still does not identify the underlying account quota/billing/availability cause.
- Do not rerun repeatedly or treat these as test results. Continue local/disposable test preparation; resume CI verification when GitHub allocates a runner and returns named steps/logs.

## Milestone 171 — shared production approval route boundary (2026-12-06)

- Added `src/middleware/approvalDecisionRoute.ts` as a single source of truth for the opt-in approval-decision middleware composition and handler. The middleware builder preserves the old Firebase-auth compatibility chain while the flag is OFF; when ON, the order is Firebase owner auth, execution gate, shared owner rate limit, then device proof.
- Refactored production `server.ts` to use the shared middleware builder and shared handler. The handler centralizes authenticated-owner binding, strict `approved|rejected` decision validation, approval-store invocation, shared execution lease wrapping when device proof is enabled, 409 unresolved/foreign-owner mapping, 423 STOP mapping, and fail-closed 503 error mapping.
- Refactored the disposable-PostgreSQL HTTP approval integration harness to use the same production handler and middleware builder, removing the duplicated route logic from the test. The test Firebase identity and execution/rate middleware remain injected fixtures; this is not yet a full production Firebase Admin server boot.
- Added `src/middleware/approvalDecisionRoute.test.ts` and registered it in `package.json`. Six focused tests cover OFF/ON middleware ordering, authenticated owner binding, execution-lease wrapping, missing identity, invalid decision without storage call, unresolved/foreign-owner conflict, STOP 423 and DB outage 503.
- Follow-up source review removed the superseded middleware alias constants and explicitly typed the generic execution-lease wrapper in production and integration code.
- Code commits on PR #52 branch: `8ab3688a72d2ac500021c9f51c279ec3a3cb20db` (shared route module), `7590d758e5c668a239f994dbdde16cd6bc1f9c6c` (production route uses shared module), `8e550fb18e4c7ccfd57538fb33c047085b7d2415` (integration harness uses shared module), `d375b95e8c2892356cbdf6fe34496587c61fb154` (unit tests), `1b8f25d2935977ea2051ef4dd8a5ee4e5594cf87` (test registration), `9d3ef222894b716ef38c7c85def88e4ffd203678` (remove superseded aliases), and `13b6a2fed0bddae68f09052fd6b4f72530dc1648` (explicit lease typing).
- Updated `docs/DEVICE_BOUND_AUTHORIZATION_ROLLOUT.md` with the shared production/test route boundary and its verification limits (commit `cef584770212ed9b6d7b86383b39b6194dc5dfce`).
- Latest PR #52 code head before ledger update: `13b6a2fed0bddae68f09052fd6b4f72530dc1648`. PR remains open, draft, unmerged, and GitHub reports mergeable. No merge, deployment, migration, feature-flag enablement, financial action or external commitment occurred.
- **Verification status:** source-level refactor and GitHub file inspection only. No Node tests, TypeScript check, lint, build, PostgreSQL integration, full Express/Firebase HTTP test, Android instrumentation, APK build, emulator or physical Android 10 test was executed. Previous CI runs failed before runner allocation; no new successful runner-backed test result is claimed. Production feature flag remains OFF.
- Next gate: obtain runner-backed unit/typecheck/build results; execute the disposable PostgreSQL suite; then add a full-server Firebase Admin HTTP test before considering any device-proof rollout. Do not enable the feature flag until these gates and Android API 29 verification pass.

### Milestone 171 CI allocation check

- GitHub automatically created new push and pull-request workflow runs for the route refactor. The latest paired PR runs were Jerry CI `47700362881` and Jerry Android Native Verification `47700362835`, on code/docs head `cef584770212ed9b6d7b86383b39b6194dc5dfce`.
- Both jobs completed as failure before runner allocation: `verify` and `android` each reported `runner_id=0`, empty runner name, and zero steps. No install, tests, TypeScript, build, Gradle, emulator or APK command executed. These are runner-provisioning failures, not source test results. Root account/billing/quota cause remains unconfirmed.
- Do not keep triggering new runs to probe the same issue. Resume CI verification when GitHub allocates a runner and supplies named steps/logs.

## Milestone 172 — Firebase bearer-auth boundary coverage (2026-12-06)

- Extended `src/middleware/approvalDecisionRoute.test.ts` with live localhost HTTP tests through `createRequireAuth`, the same testable auth implementation wired by production `src/middleware/auth.ts`. The injected token verifier asserts revocation checking is requested. Coverage: valid owner bearer token reaches handler; other UID receives 403; invalid/revoked token receives 401; missing bearer receives 401 before verifier invocation; missing production owner UID returns 503 before token verification.
- Refactored the disposable PostgreSQL approval HTTP harness in `src/db/deviceRequestNonceStore.integration.test.ts` to use `createRequireAuth` with configured owner UID and a bearer-token verifier fixture instead of middleware that directly assigned `req.user`. All seven approval HTTP requests now carry the test bearer credential before the existing device-proof middleware. The flow then exercises real ECDSA proof verification, active device key lookup, PostgreSQL nonce consumption, approval persistence, replay rejection, cross-owner isolation and shared STOP blocking.
- Added an explicit correction after source review: the request helper calls native `fetch` and injects only a test bearer token; no auth bypass middleware remains in the approval harness.
- Documentation update: `docs/DEVICE_BOUND_AUTHORIZATION_ROLLOUT.md` commit `c32341a850aabb18aea843a61221466cf067a08c`.
- Code commits on PR #52 branch: `90b1e993a60c225bd8b37eee28d2b1ae10bb4a07` (bearer-auth HTTP tests), `2f71a0743ceac28f1680ea8a6384bba47188e3f4` (integration harness uses authCore), and `2be154db5db911f05693dccccf8de0d46ea77c71` (fix request helper to call native fetch).
- **Scope limitation:** the verifier is injected and deterministic. This exercises the same production auth policy and middleware order, but it does NOT validate Firebase Admin cryptographic token verification, live token revocation/network behavior, real Firebase project credentials, or a full production server boot. Those require a dedicated Firebase emulator/project test environment and credentials. No real tokens or secrets are stored.
- **Verification status:** source changes and GitHub file inspection only. No Node tests, TypeScript check, lint, build, PostgreSQL suite, Firebase emulator/live Firebase test, full-server HTTP integration, Android instrumentation, APK build, emulator or physical Android 10 test was executed. GitHub Actions runner allocation remains unresolved. No feature flag enabled, merge, deployment, migration or financial action occurred.
- PR #52 remains open, draft and unmerged. Device-bound approval feature flag remains OFF.
- Next gate: execute focused route/auth tests and disposable PostgreSQL suite on an allocated runner; provision a Firebase emulator or dedicated non-production Firebase project for actual Admin token verification; then run Android API 29 signing/confirmation instrumentation. Do not enable the production feature flag until all gates pass.

### Milestone 172 CI allocation check

- Latest paired PR workflows for head `c32341a850aabb18aea843a61221466cf067a08c`: Jerry CI run `47700674209` and Jerry Android Native Verification run `47700674176`.
- Both jobs failed before runner allocation: `verify` and `android` each reported `runner_id=0`, empty runner name and zero steps. No workflow command executed. These are not source/test results. Root GitHub account, billing or runner-availability cause remains unconfirmed. Avoid repeated reruns until runner allocation is restored.

## Milestone 173 — Firebase Auth Emulator integration test (2026-12-06)

- Added `src/middleware/firebaseAuthEmulator.integration.test.ts`, an opt-in localhost HTTP integration test that creates disposable Firebase Auth Emulator users through the emulator REST API, obtains actual emulator-issued ID tokens, and verifies them with production `adminAuth.verifyIdToken(token, checkRevoked)` through `createRequireAuth`.
- The test routes requests through the same owner-auth policy and approval decision handler: configured owner token must reach the handler; another valid Firebase user must receive 403; malformed token must receive 401. This is the first test source in this branch that uses actual Firebase Admin token verification instead of an injected verifier.
- Safety gates: `JERRY_FIREBASE_AUTH_EMULATOR_TEST=1`, `NODE_ENV=test`, and `FIREBASE_AUTH_EMULATOR_HOST` must match localhost/loopback with an explicit port. Random disposable users are created and cleanup is attempted through the emulator API. No production Firebase project, service-account key, real user or token is used. Test is registered in `package.json` but skips unless explicitly enabled.
- Code commits: `3107ae6c08bc7458796f19ceed8a2392885b307b` (test), `b1d9de4f5104cdb9d19303ee382132236671675e` (test registration). Documentation commit: `68c4c2fdd92195b05dacb9a798c138bb1a8ef7d1`.
- **Verification limitation:** Firebase Auth Emulator was not running; test has NOT been executed. No claim of Firebase Admin live verification, token revocation verification, PostgreSQL integration, Node tests, TypeScript, lint, build, Android instrumentation, APK, emulator or physical Android 10 validation.
- Latest PR #52 code head before ledger update: `b1d9de4f5104cdb9d19303ee382132236671675e`. PR remains open, draft and unmerged. Device-bound approval feature flag remains OFF.
- Next gates: first run the focused auth unit suite and emulator integration against a disposable local Firebase Auth Emulator; then run the disposable PostgreSQL proof/approval suite; then Android API 29 signing/confirmation instrumentation. Do not enable the production flag until every gate passes.

### Milestone 173 CI allocation check

- Latest paired PR workflows for head `68c4c2fdd92195b05dacb9a798c138bb1a8ef7d1`: Jerry CI `47700794371` and Jerry Android Native Verification `47700794375`.
- Both jobs failed before runner allocation: `verify` and `android` each reported `runner_id=0`, empty runner name and zero steps. No tests, emulator integration, lint, typecheck, build, Gradle or APK commands executed. The Firebase Auth Emulator test remains opt-in and unexecuted; no Firebase emulator is running here. Root GitHub runner/account cause remains unconfirmed.

## Milestone 174 — reproducible local Firebase Auth Emulator setup (2026-12-07)

- Added minimal `firebase.json` configuring only Auth Emulator at loopback `127.0.0.1:9099`; emulator UI disabled; no Hosting, Functions, Firestore, Storage or deploy targets.
- Added package command `test:firebase:emulator` for the opt-in Firebase bearer-token HTTP integration test.
- Hardened `src/lib/firebase-admin.ts`: a Firebase Admin project ID override is accepted only when `NODE_ENV=test`, `JERRY_FIREBASE_AUTH_EMULATOR_TEST=1`, a loopback `FIREBASE_AUTH_EMULATOR_HOST`, and explicit `JERRY_FIREBASE_TEST_PROJECT_ID` are all present. All other processes use the repository's existing Firebase client config project ID unchanged.
- Documented two-terminal local setup in `docs/DEVICE_BOUND_AUTHORIZATION_ROLLOUT.md`: start Auth Emulator with `npx --yes firebase-tools emulators:start --only auth --project demo-jerry-auth --config firebase.json`; run `NODE_ENV=test JERRY_FIREBASE_AUTH_EMULATOR_TEST=1 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 JERRY_FIREBASE_TEST_PROJECT_ID=demo-jerry-auth bun run test:firebase:emulator`. Demo project ID is intentional and avoids connecting to a production Firebase project.
- Source review found repository `firebase-applet-config.json` currently identifies `automated-form-f7cvm`, while the previously designated Jerry deployment project is separate. The emulator procedure deliberately overrides only the isolated Admin test process to `demo-jerry-auth`; no production/client Firebase project configuration was changed. This mismatch should be reconciled as a separate owner-approved configuration task before any production Firebase integration.
- Commits on PR #52: `4cd8fe3c154e57e88703cd5cd1517fc5df5cd7a2` (explicit project identity), `bf2d533bf94da0ddb9a4d0e62612d971b143fe13` and `32ef9c41ac26c22a610f28269a031d77462e5627` (test-only Admin project isolation), `6196e7c7930ccd8bfcc3550674fa12e3a066a058` (emulator config), `1092a859d0e2d8926a2f8cdfa87c1f06cbc3c20f` (package command), `3b90a6328f09204be5f7cb6067270173d7c6d6a3` (setup docs).
- **Verification status:** no emulator was started; no test, lint, typecheck, build, PostgreSQL suite, APK build, Android instrumentation or device test executed. The setup is prepared, not passed. No production project was contacted, no feature flag enabled, no merge or deployment.
- Next: run the local Auth Emulator test and focused route/auth tests; then provision a disposable PostgreSQL database and execute nonce/approval integration tests. Keep the production device-proof flag OFF until these plus Android API 29 tests pass.

### Milestone 174 CI allocation check

- Latest paired PR workflows for head `32ef9c41ac26c22a610f28269a031d77462e5627`: Jerry CI `47796154595` and Jerry Android Native Verification `47796154600`.
- Both failed before runner allocation. Jobs `verify` and `android` report `runner_id=0`, empty runner name and zero steps. No dependency install, tests, TypeScript, lint, build, emulator or Android Gradle commands ran. This is not a source-test failure; root account/runner cause remains unknown. No further reruns until allocation is restored.

## Milestone 175 — Android 10 Termux verification preparation (2026-12-07)

- Added read-only `scripts/termux-safe-preflight.sh`. It reports Android release/API, kernel architecture, Termux prefix, working directory, free storage, Node/npm/Git/Python/Bun versions, and presence of required repo files plus dedicated test scripts. It performs no network access, package install, build, test or file mutation. It returns PASS only for environment/file prerequisites, not app correctness.
- Added `docs/TERMUX_ANDROID10_VERIFICATION_RUNBOOK.md` with staged owner-run procedure: confirm branch/worktree, run read-only preflight, inspect Bun package availability before install, use only frozen `bun.lock`, install dependencies, run lint and focused auth tests, run local Auth Emulator using demo project `demo-jerry-auth`, then Vite build. It explicitly excludes production credentials, database migrations, production deployments, and claims of APK/physical-device verification.
- Added package script `test:auth:focused` to run only `approvalDecisionRoute.test.ts`, `auth.test.ts`, `deviceRequestProof.test.ts`, and `deviceRequestProtocol.test.ts` using Node test runner + tsx; runbook uses the dedicated script instead of appending arguments to the full suite. Preflight verifies both focused auth and emulator scripts are registered.
- Safety notes: Bun availability and compatibility on Android/Termux are not assumed. Runbook asks user to inspect `pkg search '^bun$'` first; only install if Termux provides a compatible package. It warns native dependencies may lack Android ARM64 builds. Firebase emulator step checks Java first. No fallback to unlocked npm install or lockfile mutation.
- Commits on PR #52 branch: `9a4cedf965ac7ed9649b7ef931108f201fa9a62a` (preflight script), `7d959df5eabafd80041b25557ffb99c08b52eacf` (runbook), `a3c3231dc3eb8431e898505798e54cd01a9cec8b` (focused auth test script), `95c677c851c85d454f2bad6d9f325640947bdd9f` (runbook correction), `c89cfcde61627fe5ed38201a018bf1b0d35fbddf` (preflight check update).
- **Verification status:** source contents reviewed through GitHub only. Preflight script has NOT been executed on the phone; dependencies not installed; no Bun compatibility test, Node tests, lint, emulator, build, PostgreSQL suite, APK build, Android instrumentation or physical Android 10 test executed. CI runner allocation issue persists from prior milestone; this milestone did not rerun CI. No user device commands were executed remotely.
- PR #52 remains open/draft/unmerged; production approval device-proof flag remains OFF. No migration, merge, deployment, production configuration change or financial action.
- Next owner-run action: update local checkout to the recorded PR #52 branch head, run `bash scripts/termux-safe-preflight.sh`, and share only non-secret output. Stop if worktree is dirty or Bun is unavailable/unsupported; preserve error output.

## Milestone 176 — native Android toolchain and verification-route audit (2026-12-07)

- Inspected native Gradle project and Android CI workflow on PR #52. Native app configuration is `minSdk 29`, `compileSdk 35`, `targetSdk 35`, Java 17, Android Gradle Plugin 8.7.3 and Kotlin 2.0.21. CI explicitly provisions Gradle 8.9, Android SDK platform/build-tools 35 and an API 29 x86_64 Google APIs emulator.
- Confirmed this branch does not contain `android-native/gradlew` or Gradle wrapper properties. CI uses the installed Gradle 8.9 action rather than a wrapper. Therefore Termux web/source tests and `bun run build` must not be described as APK/native build verification; local Android SDK/Gradle setup is a separate, heavier toolchain.
- Reviewed manifest: cleartext traffic disabled, backup disabled, launcher activity exported, INTERNET and ACCESS_NETWORK_STATE declared. RECORD_AUDIO/MODIFY_AUDIO_SETTINGS and legacy BLUETOOTH permission capped at API 30 are present; call screening/in-call service declarations are present but are not proof of call automation behavior. No claim of verified phone call-control capability.
- Reviewed API 29 emulator smoke script: it checks booted SDK 29, waits for Package Manager, builds Android test APK, installs app + instrumentation APK, checks JUnit output explicitly, launches MainActivity and confirms process. Script source is present; none of these steps has run successfully yet because GitHub runner allocation has failed before workflow steps.
- Extended `scripts/termux-safe-preflight.sh` to report Java/Gradle/ADB availability, ANDROID_HOME/ANDROID_SDK_ROOT and native Gradle/manifest/emulator-smoke files; it reports missing Gradle wrapper as informational because CI provisions Gradle 8.9.
- Updated `docs/TERMUX_ANDROID10_VERIFICATION_RUNBOOK.md` with exact native toolchain versions and the supported native verification route: successful GitHub Actions API 29 emulator workflow -> download exact successful run's debug APK -> verify SHA-256 -> separately install/test on physical Android 10. It warns not to install stale artifacts or infer APK success from web build.
- Commits on PR #52 branch: `7fcbc71638746f326b385dcd8fc10a92c203c272` (native toolchain preflight), `59a9bb7b5e4597c788b20880a05f84ab975e7dac` (native verification route documentation).
- **Verification status:** source inspection only. Updated preflight not run on phone; no Gradle/JDK/SDK/ADB build, unit tests, lint, API 29 emulator, APK, instrumentation or physical-device run executed. CI not rerun. No device commands executed remotely.
- PR #52 remains open/draft/unmerged; production device-proof feature flag remains OFF. No migration, merge, deployment, production configuration change or financial action.
- Next step: owner runs the expanded read-only preflight on the Infinix. Native APK verification remains blocked on a successful CI runner allocation and a successful API 29 emulator job.
