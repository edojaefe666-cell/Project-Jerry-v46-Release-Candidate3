# Jerry Phase 2.13 — Progressive Security Integration

## Strategy
Preserve the newer Jerry AI/business application and progressively import proven security capabilities from the Product Engineering Foundation. This checkpoint does not replace the Firebase/Cloud SQL application with the Foundation's standalone owner-session stack.

## Implemented
- Added `src/lib/securityStore.ts`, a Node 22 built-in SQLite security store with:
  - persistent high-impact approval records;
  - one-way approval decisions (`pending` -> `approved`/`rejected`);
  - hash-chained audit events;
  - transactional-style idempotency replay detection for authenticated mutating requests that supply `Idempotency-Key`.
- Added authenticated security endpoints:
  - `GET /api/security/approvals`
  - `POST /api/security/approvals`
  - `POST /api/security/approvals/:id/decision`
  - `GET /api/security/audit/integrity`
- Added authentication to local state mutation endpoints and wallet on-chain verification/synchronization routes.
- Added idempotency handling to `/api/state` and `/api/cloudsql/workspace` writes without breaking callers that do not yet provide a key.
- Added audit events for state changes, Cloud SQL workspace/summary writes, and high-impact Jerry execution/self-program/upgrade requests.
- Added a financial execution gate: `/api/jerry/execute-task` now requires an approved `financial_commitment` approval when `expectedRevenueUsd > 0`.
- Removed the misleading claim that task execution records USDC revenue; execution results now distinguish projected USD amounts from verified blockchain settlement.

## Verification
- `node --check --experimental-strip-types` passed for the modified server and security-store TypeScript files.
- New `securityStore.test.ts`: **2 passed, 0 failed** under Node 22.16.0 using built-in type stripping.
- Existing `walletPolicy.test.ts` could not be run directly with Node's type stripping because its extensionless TypeScript import (`./seedData`) is not resolved by Node's native ESM loader. This is a test-runner/environment limitation, not counted as a passing wallet test.
- Full Vite build/type-check remains pending until project dependencies are installed.

## Still required
- Add a UI approval queue to the newer Jerry interface.
- Require fresh owner re-authentication for especially sensitive approvals.
- Integrate idempotency keys into the frontend API helper for every mutating request.
- Add encrypted backup/restore and recovery verification.
- Complete strict host/proxy deployment policy and dependency audit.
- Add migration/version management for the security SQLite store.
- Complete browser integration tests against Firebase authentication and Cloud SQL.

## Stage 2AZ.4 — Read-only backlog reconciliation (2026-12-13)

This addendum reconciles the original Phase 2.13 backlog against the current branch source snapshots. It does not claim runtime verification, production readiness or acceptance.

### Previously listed work now present in source

- **Approval Center UI — PRESENT:** `src/App.tsx` imports and mounts `SecurityApprovals` and exposes the `approvals` workspace tab. `src/components/SecurityApprovals.tsx` contains pending/approved/rejected approval views and owner decision actions.
- **Frontend idempotency-key integration — PRESENT:** `src/lib/apiClient.ts` creates an `Idempotency-Key` for non-GET/HEAD/OPTIONS requests unless the caller supplied one. The helper is used by the approval UI through `apiJson`.
- **Backup/restore UI and routes — PRESENT, VERIFICATION OPEN:** the approval UI exposes backup and restore workflows; `server.ts` defines authenticated `POST /api/security/backup` and execution-gated `POST /api/security/restore` handlers using the shared security snapshot export/restore functions. This source inspection does not establish successful recovery, compatibility, atomicity, rollback safety or restore completeness.

### Confirmed remaining security gap

- **Fresh owner re-authentication for approval decisions — NOT PRESENT IN INSPECTED DECISION PATH:** `SecurityApprovals.decide` sends the approval decision after the Firebase-authenticated API call and, when the native bridge is present, device-signing proof. It does not perform a fresh Firebase re-authentication step in that decision flow. The server composes authentication and execution-enabled middleware, with device proof optional behind `JERRY_REQUIRE_DEVICE_PROOF_FOR_APPROVAL_DECISIONS`; the inspected route has no explicit recent-authentication/reauthentication requirement. Password re-authentication exists in the separate credential-rotation flow and must not be mistaken for approval-decision re-authentication.

### Still open / not verified by this read-only reconciliation

- Define and implement a secure, provider-compatible fresh-authentication policy for sensitive approval decisions, including Android/native sign-in behavior, freshness window, challenge/replay handling, cancellation and fail-closed behavior.
- Prove encrypted backup/restore and recovery verification end to end, including corrupted/wrong-passphrase backups, schema/version mismatch, owner isolation, interrupted restore, rollback/atomicity and post-restore integrity.
- Add explicit schema/migration/version management for the SQLite security store and document its lifecycle/backup compatibility.
- Complete strict host/proxy deployment policy and dependency audit.
- Complete browser/device integration testing against Firebase authentication and Cloud SQL under an explicitly authorized test scope.

### Source snapshots inspected

| File | Blob SHA | Use |
|---|---|---|
| `src/App.tsx` | `c02b24923cce6d75e699eefa567507cdc177c566` | Approval Center tab/component wiring |
| `src/components/SecurityApprovals.tsx` | `e52f39c81e6c89103fe1aa94855f9a7fc8ca5724` | Approval decision UI, device proof branch, backup/restore UI and separate password re-auth flow |
| `src/lib/apiClient.ts` | `f9d4f0632ea399d4fc75e9b38730e104d0e282eb` | Automatic idempotency-key insertion for mutating requests |
| `src/middleware/approvalDecisionRoute.ts` | `c685c153a30f2ef3d172b2e9ed8fb1de51c5bf13` | Approval decision middleware/handler composition |
| `server.ts` | `a22ad7124b92e9bf9e1440fe2f0dc1e0c950de78` | Approval decision and backup/restore route wiring |

Blob SHAs identify the retrieved file contents only. No branch-head identity, runtime behavior, test result or deployment state is asserted.

### Verification and execution boundary

This addendum is based on read-only source inspection only. No code was changed; no test, build, script, database, service, runtime, credential or production environment was accessed or executed. Existing test/build limitations recorded in the original Phase 2.13 checkpoint remain; this addendum does not convert source presence into passing verification.

**Stage 2AZ.4 disposition: BACKLOG RECONCILED AT SOURCE-INSPECTION LEVEL. APPROVAL UI AND FRONTEND IDEMPOTENCY INTEGRATION ARE PRESENT; BACKUP/RESTORE SURFACES ARE PRESENT BUT RECOVERY VERIFICATION REMAINS OPEN; FRESH OWNER RE-AUTHENTICATION FOR APPROVAL DECISIONS IS A CONFIRMED FOLLOW-UP GAP.**

## Stage 2AZ.5 — Fresh owner re-authentication policy decision and implementation-readiness assessment

### Owner policy input recorded

The Project Owner approved a **maximum authentication age of five minutes** for every sensitive approval decision.

Interpretation for implementation:
- The server must independently verify Firebase's signed ID token and evaluate its signed `auth_time` claim against server time at the approval-decision request.
- The acceptable interval is no more than 300 seconds. Missing, malformed, non-finite, future-dated or older-than-300-second authentication time must fail closed.
- Client-provided timestamps, UI state, device clock, a refreshed ID token that merely refreshes token issuance, or device-signature proof alone must not count as fresh user authentication.
- The server remains authoritative; the check must run after token verification and before approval mutation/lease execution.
- The rule applies to both approval and rejection decisions, including browser and Android clients.
- A new Firebase sign-in/reauthentication operation must actually reauthenticate the current user with an enrolled provider; silently refreshing an ID token is insufficient.

This is a recorded conversation-level owner policy approval. It is not a signed P0 Inspector package and does not change Stage33AF/30N governance.

### Readiness findings

1. `src/middleware/authCore.ts` receives Firebase Admin's decoded ID token in `req.user`, but its current owner-auth middleware does not enforce an `auth_time` age.
2. `src/middleware/approvalDecisionRoute.ts` currently composes `requireAuth`, `requireExecutionEnabled`, and optional device proof. A dedicated recent-auth middleware can be inserted in this shared route composition so every decision is protected server-side.
3. `src/components/SecurityApprovals.tsx` currently submits decisions directly. It does not first reauthenticate the Firebase user.
4. `src/lib/AuthContext.tsx` currently handles the Android `jerry-native-auth-result` event by calling `signInWithCredential`. That event is for sign-in and must not be repurposed for reauthentication, because doing so could switch the active Firebase identity instead of proving the current owner's identity.
5. The inspected native bridge exposes `JerryNativeAuth.postMessage` and the existing Google sign-in command, but the Android native source path/implementation was not located in the inspected branch-file retrieval. A complete Android reauthentication change cannot be safely authored or verified until the actual native bridge source and its callback contract are identified.
6. Email/password reauthentication can use Firebase `reauthenticateWithCredential`; Google browser reauthentication requires provider-aware Firebase reauthentication (not a normal sign-in); Android Google reauthentication requires a distinct native request/result/error contract that binds the returned Google credential to the already signed-in Firebase user using `reauthenticateWithCredential`.

### Required implementation sequence

1. Add a pure, unit-testable server policy that accepts only a verified Firebase `auth_time` claim and server clock, enforces the 300-second maximum, and rejects missing/invalid/future/expired values.
2. Add a dedicated middleware to the approval decision route after `requireAuth` and before execution admission, rate/device proof and handler mutation. Preserve existing owner UID verification, execution lease, emergency stop, rate limits and device-proof behavior.
3. Add an explicit client reauthentication step immediately before submitting either decision. Support email/password and Google provider flows without changing the current Firebase UID.
4. Extend Android native authentication with a separate reauthentication command and callbacks. The native result must return a Google identity credential only for reauthentication, and the web layer must call Firebase `reauthenticateWithCredential(currentUser, credential)`; cancellation, missing token, provider mismatch, changed UID or bridge failure must abort the decision.
5. Ensure no ID token, Google credential, password or proof material is logged or persisted. Do not accept client-supplied `auth_time`, freshness flags or timestamps.
6. Add focused tests for the time policy, middleware ordering, both decision outcomes, provider failures, stale/missing/future timestamps, wrong owner, device-proof rollout combinations and fail-closed behavior.
7. Run authorized focused tests, type-check/build and Android/browser integration tests; inspect the final diff and regressions before marking the feature complete.

### Current blocker and safe disposition

**IMPLEMENTATION NOT STARTED.** The current retrieval did not identify the Android native bridge source file or its build/test contract. Implementing only the server check or only the browser UI would leave the requested Android path incomplete and could lock out or mishandle the current owner session. Do not mark the feature implemented or verified.

The next action is to identify the exact Android native source tree and supported Google reauthentication flow from the repository checkout/build metadata, then implement the server and client/native path as one coherent change. If the native source is absent from this branch, record that as a concrete repository integration blocker and request the correct source location rather than inventing a replacement bridge.

### Scope and governance separation

This approval-decision security feature is separate from the Production Read-Only Inspector's P0 governance. It does not authorize any Inspector-restricted tests, builds, scripts, database/runtime activity, production access, evidence acquisition, implementation or deployment. Any Jerry application tests/builds must be separately within the application's authorized engineering scope; do not use this feature to bypass Stage33AF.

**Stage 2AZ.5 disposition: FIVE-MINUTE SERVER-VERIFIED AUTHENTICATION-AGE POLICY APPROVED AS CONVERSATION INPUT AND RECORDED. SOURCE REVIEW CONFIRMS SERVER AND CLIENT GAPS. FULL IMPLEMENTATION IS DEFERRED UNTIL THE ANDROID NATIVE REAUTHENTICATION SOURCE/CONTRACT IS LOCATED; NO PARTIAL SECURITY CHANGE IS CLAIMED.**

## Stage 2AZ.6 — Android native authentication source discovery (2026-12-13)

### Discovery result

The Android native implementation was located in the existing repository. The earlier Stage 2AZ.5 note that the native source path had not been located is superseded by this discovery; the source is present under `android-native/`, not the initially guessed `android/` path.

### Verified native and web source map

| File | Retrieved blob SHA | Finding |
|---|---|---|
| `android-native/app/src/main/java/com/projectjerry/android/ui/MainActivity.kt` | `430042b9f8e5d3483b6b6dd96bb5f9258c587879` | Existing Credential Manager Google sign-in, trusted-origin WebMessageListener, and native auth result/error dispatch |
| `android-native/app/src/main/java/com/projectjerry/android/bridge/BridgeProtocol.kt` | `8ac214f31fdfab6704c854087a0ca27b8b2b5018` | Existing separate versioned device/call bridge protocol; approval reauthentication can be added to the existing WebView auth bridge without overloading this unrelated call-control protocol |
| `android-native/app/build.gradle.kts` | `8823ba3b8bb6892a9297326604c14efb08063a01` | Android minSdk 29 (Android 10); Credential Manager 1.5.0, Play Services auth adapter 1.5.0, Google ID 1.1.1 already present |
| `android-native/app/src/main/AndroidManifest.xml` | `7bf63c7aca5f9d8e1cad596072d2893369fe7811` | MainActivity is the native WebView host; no additional authentication activity currently declared |
| `android-native/app/src/test/java/com/projectjerry/android/bridge/BridgeProtocolTest.kt` | inspected | Existing Kotlin unit-test conventions and fail-closed bridge policy tests |
| `.github/workflows/android-native.yml` | `d909ca4db3eeb8afa959aaff65bc8352b7014ffd` | CI already runs Android debug/release assembly, unit tests, lint and Android 10 emulator smoke test |
| `src/lib/AuthContext.tsx` | `d72d4fe126cc1df2c113f5648d0c2b365835b177` | Current native sign-in result listener calls `signInWithCredential`; this changes/signs in the active Firebase identity and is not a reauthentication flow |
| `src/components/SecurityApprovals.tsx` | `e52f39c81e6c89103fe1aa94855f9a7fc8ca5724` | Approval decision action currently submits directly after optional native device-signing proof; no fresh reauthentication step |
| `src/middleware/authCore.ts` | `1208998bd77995a65ccd7381ff3c2ae19c00301a` | Verified Firebase Admin decoded token is stored on `req.user`; owner UID check exists, but no `auth_time` age check |
| `src/middleware/approvalDecisionRoute.ts` | `c685c153a30f2ef3d172b2e9ed8fb1de51c5bf13` | Shared approval route middleware order currently starts with `requireAuth`, then execution admission, then optional device-proof/rate-limit middleware |

### Exact existing Android bridge behavior

- `MainActivity.beginNativeGoogleSignIn()` invokes Android Credential Manager with `GetGoogleIdOption` and the configured web client ID.
- The WebMessageListener is restricted to main-frame messages from `https://localhost`; the existing command string is exactly `signInWithGoogle`.
- The native callback emits `jerry-native-auth-result` with an `idToken`, or `jerry-native-auth-error`.
- `AuthContext` consumes that event and invokes Firebase `signInWithCredential`.
- Therefore the existing sign-in route must remain unchanged. Reauthentication needs a separate command, result event and error event, with no fallback to `signInWithCredential`.

### Implementation design now unblocked

1. **Server policy:** add a pure, independently tested recent-auth policy for Firebase Admin's verified `DecodedIdToken.auth_time`. Use server time and a 300-second maximum; reject missing, malformed, non-finite, future-dated and older-than-window values. Do not trust client time or `iat`.
2. **Server enforcement:** add a dedicated middleware to the shared approval decision route after `requireAuth` and before execution admission/handler mutation. It must cover both `approved` and `rejected` outcomes and preserve owner UID, execution lease, emergency-stop, rate-limit and device-proof controls.
3. **Browser Firebase flow:** use provider-aware Firebase reauthentication for the currently signed-in user. For email/password use `reauthenticateWithCredential`; for Google use a reauthentication flow that produces a credential and calls `reauthenticateWithCredential(currentUser, credential)`, not a new sign-in. Verify the UID is unchanged.
4. **Android Google flow:** add a distinct native command such as `reauthenticateWithGoogle`, separate result/error event names, and a pending-request guard. Use the existing Credential Manager dependencies and configured web client ID. The web layer must bind the returned Google ID token to `GoogleAuthProvider.credential(idToken)` and call `reauthenticateWithCredential(currentUser, credential)`. Firebase must reject a credential that does not belong to the current Firebase account. Recheck the current UID before and after reauthentication; cancellation, missing token, native failure or UID mismatch aborts the decision.
5. **Bridge safety:** preserve the trusted-origin/main-frame checks, emergency-stop behavior and single-request concurrency. Do not expose credentials through logs, persistent storage, generic device bridge payloads or unrelated bridge protocol events.
6. **Tests:** server policy boundary tests (exactly 300 seconds, older than 300, missing, malformed, future, invalid); middleware ordering and both decision outcomes; browser/native credential cancellation and failure; UID stability; no decision request after failed reauthentication; native command/result/error dispatch; existing sign-in regression.
7. **Verification:** run the focused server tests and TypeScript checks, then Android unit tests/lint/build and Android 10 emulator smoke tests in the separately authorized application engineering scope. Do not run Inspector-restricted scripts, tests, database, service, runtime or production activities under this workstream.

### Scope and verification status

This was a read-only source and repository-tree inspection. The branch head was independently fetched and confirmed as `643836740a4d97d11ab7edde22c4d8fbf1beef9d` before inspection. No source code, Android build files, workflows, tests or configuration were changed in this stage. No Gradle build, test, lint, emulator, browser, Firebase or server runtime was executed. No credentials or production services were accessed.

The missing-native-source blocker is **CLOSED**: the native source and its CI/test contract are now identified. The five-minute policy remains approved as conversation-level owner input. The implementation itself remains **NOT STARTED / NOT VERIFIED**.

### Stage 2AZ.6 disposition

**SOURCE DISCOVERY COMPLETE. EXISTING ANDROID CREDENTIAL MANAGER BRIDGE CONFIRMED. NEXT STAGE: STAGE 2AZ.7 — IMPLEMENT SERVER-ENFORCED FIVE-MINUTE RECENT AUTHENTICATION AND PROVIDER-COMPATIBLE BROWSER/ANDROID REAUTHENTICATION AS ONE COHERENT SECURITY CHANGE.**


## Stage 2AZ.7 — Five-minute recent-authentication implementation and verification record

**Implementation checkpoint: 2026-12-13.** This section records the implementation and the actual CI state; it does not claim final stage acceptance.

### Implemented changes

- Added `src/middleware/recentAuth.ts` with a 300-second maximum age for the server-verified Firebase `auth_time` claim. Missing, malformed, unsafe, future-dated and stale timestamps fail closed with `401 RECENT_AUTH_REQUIRED`.
- Added `src/middleware/recentAuth.test.ts` for the exact boundary, stale/missing/malformed/future values, invalid windows and middleware behavior.
- Added `requireRecentAuth` to the shared approval-decision middleware contract and ordered it after verified authentication and before execution admission / mutation. Updated route tests and the nonce-store integration fixture to supply a recent verified test claim.
- Added `src/lib/approvalReauthentication.ts` to reauthenticate the existing Firebase user with a supported Google or email/password provider. It checks UID stability and does not call Firebase sign-in to switch accounts.
- Updated `src/components/SecurityApprovals.tsx` so approval and rejection first require successful reauthentication, then submit the existing approval decision request.
- Extended `android-native/app/src/main/java/com/projectjerry/android/ui/MainActivity.kt` with a separate Google reauthentication command and separate result/error events using the existing Credential Manager bridge. The ordinary Google sign-in command remains separate.
- Updated the focused test command to include the recent-authentication tests.

### Android build diagnosis and repairs

The first Android workflow run for commit `a05b3c4978aaaec1576129eef26fdafa3372e422` failed during Kotlin compilation. The diagnostics identified:
1. `DeviceSigningKeyStore.kt` serialized JWK fields from the `ECPublicKey` instead of the already constructed `PublicJwk`.
2. `MainActivity.kt` used two emergency-stop response validators without importing them.

Repairs were committed:
- `c0622b5e8a3cde9afe5fca89951959a029e80b75`: serialize `publicJwk.kty/crv/x/y`.
- `2bf86445ad2c5ebe739baa1b801310f61ddb49c1`: import `matchesEmergencyStopRequestId` and `confirmsEmergencyStopResumeReadback`.

### Verification evidence and current status

- Commit `a05b3c4978aaaec1576129eef26fdafa3372e422`: Jerry CI and PostgreSQL bootstrap passed; Android verification failed on the Kotlin errors recorded above.
- Latest implementation commit at this checkpoint: `2bf86445ad2c5ebe739baa1b801310f61ddb49c1`.
- Workflow run `49175403963` (PostgreSQL bootstrap) completed successfully for the latest commit, including PostgreSQL 16 and 17.
- Workflow run `49175403913` (Jerry CI) was still in progress at the time of this record. Its TypeScript lint, WP-01 approval verification, wallet outbox owner-isolation, stale-task recovery owner-isolation and double-entry journal checks had passed; tenant-isolation and production backend container steps were progressing.
- Workflow run `49175403924` (Android Native Verification) was still in progress at the time of this record. The web build, connected-release configuration guard, Java/Android SDK setup and Gradle setup had passed; the diagnostic debug APK / unit test / lint step had not yet reported a final result.
- No Android 10 emulator smoke test, signed release build or APK artifact is claimed as complete at this checkpoint.
- No CI result is inferred from a running job. Final acceptance remains pending the terminal workflow results and any required repair/retest.

### Scope and safeguards

This is the separately authorized Phase 2.13 application security integration workstream. No Production Read-Only Inspector-restricted activity was performed. The Inspector's Stage33AF documentary/read-only boundary and 30N NO-GO disposition remain unchanged. No production access, credentials, deployment, merge or release signing was performed. No approval decision was sent by this implementation work.

### Stage 2AZ.7 disposition

**IMPLEMENTED; VERIFICATION IN PROGRESS; NOT YET ACCEPTED.** Continue by obtaining terminal CI and Android workflow results, repairing any new failures, rerunning the affected checks, and verifying the Android 10 emulator smoke test before marking this stage complete.


## Stage 2AZ.7 — Android 10 emulator verification follow-up (2026-12-14)

### Checkpoint and CI evidence

- Working branch: `work/wp-01-owner-isolation-stage-2ae`.
- Android/CI repair base before this follow-up: `0fb668af94594b91fcb00698ab0b523f73b24bd2`.
- Android Native Verification run `49191830828`, job `151328613417`: **FAILED** at the Android 10 emulator smoke-test step.
- Jerry CI run `49191830850`, job `151328623647`: **PASSED**, including TypeScript lint, WP-01 approval decision verification, wallet outbox owner isolation, stale-task recovery owner isolation, double-entry journal gate, tenant-isolation gate, release verification and production backend container build.
- PostgreSQL Bootstrap run `49191830841`: PostgreSQL 16 and PostgreSQL 17 jobs **PASSED**.
- The Android workflow's diagnostic debug APK build, Android unit tests and both lint tasks passed on run `49191830828`. The connected-release guard passed; release signing and release APK build were skipped by their existing opt-in policy.
- The Android candidate artifact was published as `jerry-android-candidates-0fb668af94594b91fcb00698ab0b523f73b24bd2` (artifact ID `16709596562`; SHA-256 of artifact archive `34921660a401fbfecaed718f1f41c1665c194a7de97cc864d6e597da4d7c3471`). This is a diagnostic artifact, not a connected signed release.

### Android failure diagnosis

The failed step was `Smoke test Jerry on an Android 10 emulator`. The diagnostic APK and androidTest APK installed successfully after retries, and Package Manager listed the expected instrumentation registration:
`com.projectjerry.android.test/androidx.test.runner.AndroidJUnitRunner` targeting `com.projectjerry.android`.

The first requested instrumentation suite, `com.projectjerry.android.security.DeviceSigningKeyStoreTest`, was invoked but produced no JUnit test output or success summary before the script's 180-second per-suite timeout. The remaining two instrumentation suites and final app-launch smoke check were therefore not reached. No JUnit assertion failure was established.

The emulator log records that the hosted Linux runner had no KVM acceleration and was using software emulation. During APK installation and subsequent instrumentation startup, Android 10 system services became unstable: ADB reported broken Binder/service connections, Package Manager became unavailable intermittently, ActivityManager rejected broadcasts as occurring before boot completion, and `StorageManagerService.allocateBytes` threw a `NullPointerException` because `PackageManagerInternal` was null. The log also contains extensive `system_server` monitor contention and app-death handling. This is evidence of emulator/framework instability in the test environment; it is not evidence that the DeviceSigningKeyStore implementation failed an assertion.

### Targeted CI repair

Commit `2c1a10f53979889540c2ecdbc1957fd8e76291dc` — `ci(android): give API 29 emulator more runtime resources`.

- Modified only `.github/workflows/android-native.yml`.
- Increased the API 29 emulator memory from 2048 MiB to 3072 MiB.
- Increased the emulator CPU allocation from 2 to 4 cores.
- Preserved API level 29, Google APIs image, instrumentation test classes, per-suite timeout, JUnit summary validation, final MainActivity launch/process check, and all security/release guards.
- The updated workflow was fetched again from the branch and its resource setting verified.

### Retest status at documentation checkpoint

- Android Native Verification run `49196905782`: **IN PROGRESS** at the time of this addendum. Checkout, dependency install, connected-release guard, web UI build and Java 17 setup had passed; Android SDK setup was still running. Emulator retest and instrumentation outcomes were **PENDING**.
- PostgreSQL Bootstrap run `49196905835`: PostgreSQL 16 and 17 jobs **IN PROGRESS** at the time of this addendum; container initialization had not yet completed.
- No result from these new runs is claimed as passed or failed until GitHub reports terminal job conclusions.
- Stage 2AZ.7 remains **IMPLEMENTED; ANDROID EMULATOR VERIFICATION OPEN; NOT ACCEPTED**. Do not mark complete until explicit successful JUnit summaries are obtained for all three required instrumentation classes and the Android 10 application smoke test passes.


## Stage 2AZ.7 — Android smoke-test diagnosis and compatibility repair (2026-12-14)

### Retest evidence: run 49196905782

- Android Native Verification run `49196905782`, job `151344949433`: **FAILED** at `Smoke test Jerry on an Android 10 emulator`.
- Diagnostic APK build, Android unit tests and lint completed successfully.
- The API 29 emulator booted, Package Manager responded, both APKs installed, and instrumentation registration was confirmed.
- `DeviceSigningKeyStoreTest`: **PASSED — 8 tests** (`OK (8 tests)`).
- `EncryptedEmergencyStopStoreTest`: **PASSED — 6 tests** (`OK (6 tests)`).
- `MainActivitySmokeTest`: **FAILED — 2 tests, 2 failures**. This is a real test failure, not an instrumentation-runner timeout.
- The three-suite acceptance gate remains open because the MainActivity suite did not pass.

### Root causes established from JUnit and logcat

1. `bundledJerryUiRendersOnAndroidApi29` failed because its JavaScript diagnostic expression used optional chaining (`document.body?.innerText` and `document.documentElement?.outerHTML`). The emulator's Android 10 WebView was Chromium 74, which emitted `Uncaught SyntaxError: Unexpected token .`; the evaluation callback did not complete and the probe timed out. The repository's Vite build target is already `chrome74`, so this evidence identifies the test's injected probe expression as the compatibility defect, not proof that the compiled React bundle needs a newer target.
2. `nativeEmergencyStopPersistsAcrossActivityRestart` expected the literal button text `JERRY STOPPED`, but the correct UI label was `STOPPED • SYNCING`. The native emergency-stop controller remains STOPPED while server synchronization is pending. The test was asserting a particular sync label rather than the persisted security state.

### Targeted test repair

Commit `801e7142adfb09ca450c06fdcf05c6e3316beba6` — `test(android): make API 29 WebView smoke probe compatible and verify stop latch`.

Only `android-native/app/src/androidTest/java/com/projectjerry/android/ui/MainActivitySmokeTest.kt` was changed:

- Replaced optional chaining in the injected WebView probe with ES5-compatible null checks, suitable for Chromium 74.
- Replaced exact STOP button-label assertions with direct checks that a newly constructed `EmergencyStopController` restores `EmergencyStopStatus.STOPPED`, continues to block execution, and that the native UI visibly indicates STOPPED before and after Activity recreation.
- No production emergency-stop logic, sync behavior, authentication policy, instrumentation suite membership, or CI acceptance checks were weakened or skipped.
- The updated test file was fetched again from the branch; the optional-chaining expressions are absent and the restored latch/blocking assertions are present.

### Current retest

- Android Native Verification run `49199249776`, job `151352629231`: **IN PROGRESS** at the time of this note. Checkout completed; Bun setup was running. Build, unit tests, lint and emulator instrumentation had not yet completed.
- The previous Android resource repair remains in place: commit `2c1a10f53979889540c2ecdbc1957fd8e76291dc`, API 29 emulator 3072 MiB / 4 cores.
- PostgreSQL Bootstrap run `49196905835`: **PASSED** for both PostgreSQL 16 and 17.
- Stage 2AZ.7 remains **IMPLEMENTED; ANDROID EMULATOR ACCEPTANCE OPEN; NOT ACCEPTED** pending explicit successful JUnit summaries for all three suites and successful Android 10 app launch/process verification.


## Stage 2AZ.7 — Android 10 WebView navigation failure follow-up (2026-12-14)

### Terminal result: run 49199249776

- Android Native Verification run `49199249776`, job `151352629231`, commit `801e7142adfb09ca450c06fdcf05c6e3316beba6`: **FAILED** at `Smoke test Jerry on an Android 10 emulator`.
- Diagnostic debug APK build, Android unit tests and lint: **PASSED**.
- API 29 emulator booted; both APKs installed; instrumentation registration was confirmed.
- `DeviceSigningKeyStoreTest`: **PASSED — 8 tests** (`OK (8 tests)`).
- `EncryptedEmergencyStopStoreTest`: **PASSED — 6 tests** (`OK (6 tests)`).
- `MainActivitySmokeTest`: **FAILED** in `bundledJerryUiRendersOnAndroidApi29`; the suite did not produce a successful JUnit summary. Because the script stops at the first failed suite, the second MainActivity test (`nativeEmergencyStopPersistsAcrossActivityRestart`) was **NOT RUN in this attempt**.
- The final standalone launcher/process check was **NOT REACHED**.
- PostgreSQL 16 and 17 bootstrap jobs for this commit: **PASSED**. The separate general verify workflow was cancelled; its skipped checks must not be treated as passed.
- Diagnostic artifact `jerry-android-candidates-801e7142adfb09ca450c06fdcf05c6e3316beba6` (artifact ID `16712437515`) was published. The ZIP SHA-256 reported by GitHub was `3666f1474eefcdc5ae376c2700c9ee83f88e79d973d2176491a2aa9aa3855b85`. The archive contains the diagnostic debug APK and its checksum; no release APK was produced because connected-release signing remained opt-in and skipped.

### New failure evidence and scope

- The corrected ES5-compatible probe now completes, so the prior Chromium 74 optional-chaining defect is no longer the observed failure.
- The probe reports `location.href === "about:blank"`, an empty document title/body, and an empty HTML document after its wait window. This is a navigation/load failure, not a React text-selector mismatch.
- The APK was independently inspected from the published diagnostic artifact. It contains `assets/public/index.html`, the generated JavaScript bundle, CSS bundle, and referenced static assets. The build step explicitly copies `dist/.` to `android-native/app/src/main/assets/public/` before Gradle packaging. Therefore, missing generated web assets is **not established** as the cause.
- The Android log confirms the MainActivity launch record and a running Jerry app process. It also records WebView renderer process churn/termination and Android system-server contention during this test window. These are relevant environment signals, but the current logs do **not** prove that renderer churn caused the persistent `about:blank` URL.
- The production Activity source constructs a `WebViewAssetLoader` for `localhost`, installs a `WebViewClientCompat`, attaches the WebView, and calls `loadUrl("https://localhost/public/index.html")`. The failure remains unexplained at the exact navigation boundary. Do not change the React bundle target, weaken the WebView origin policy, replace HTTPS localhost with an unsafe origin, or mark this test as a pass without new evidence.

### Next bounded diagnostic target

Add narrowly scoped, test-visible WebView navigation diagnostics that distinguish: (1) whether the Activity issued the expected load URL; (2) whether `onPageStarted` / `onPageFinished` fires; (3) whether `shouldInterceptRequest` returns the bundled index document; and (4) whether WebView reports a main-frame load error or renderer termination. Keep production trust-origin checks and asset-loader behavior intact. Re-run the three required instrumentation classes and final launcher/process check. A test-only diagnostic is acceptable; do not make an assertion more permissive to hide the empty document.

### Stage disposition

**IMPLEMENTED; TWO INSTRUMENTATION SUITES PASS; MAINACTIVITY WEBVIEW NAVIGATION FAILS; NOT ACCEPTED.** Required Android 10 acceptance remains open. No merge, deployment, production DB activity, connected release signing, or paid resource use occurred.


### Focused WebView navigation diagnostics committed

- Commit `0783906b2343bafbaef8d44ac7d7681dfd52c017`: added narrowly scoped `JerryWebView` log events for main-frame navigation start/finish, main-frame load errors, and whether the trusted localhost asset loader returned the main document. The trusted origin, HTTPS localhost URL, and asset-loader routing remain unchanged.
- Commit `3b5ec572b2a0b9a9881d2e53ce49ad822e207f72`: added native WebView URL, load progress, and attachment state to the existing failure diagnostic. No assertion was relaxed.
- Branch head verified at `3b5ec572b2a0b9a9881d2e53ce49ad822e207f72`. CI run discovery for this push had not yet returned a run at the time of this note; compile, instrumentation, and runtime results are therefore **PENDING / NOT RUN** for these diagnostic commits.
- Next action: inspect the new CI run, obtain the `JerryWebView` event sequence, and repair only the demonstrated navigation boundary. Keep Stage 2AZ.7 **NOT ACCEPTED** until all three instrumentation suites and final Android 10 launch/process checks pass.
