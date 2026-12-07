# Device-Bound Authorization Rollout Plan

Status: staged design; no broad enforcement enabled.
Owner boundary: Firebase owner identity remains necessary, but it is not a substitute for an enrolled-device proof on sensitive operations.

## Security invariant

A sensitive request is authorized only when all applicable conditions are true at the point of the protected side effect:

1. Firebase ID token is valid and belongs to the configured Jerry owner.
2. The signing device is active for that owner.
3. The P-256 proof binds the exact HTTP method, canonical path, raw-body SHA-256, timestamp and one-time nonce.
4. The nonce is consumed transactionally while the device registration is still active.
5. The operation's own owner approval is valid, unused, unexpired and bound to the exact operation scope.
6. Shared emergency STOP is clear and the execution epoch remains current at the durable side-effect boundary.
7. Idempotency and tenant/workspace ownership checks pass.

A proof accepted at request admission is not a permanent authorization lease. Operations with meaningful side effects must repeat the relevant device/revocation, approval and STOP checks inside their final transaction or execution lease.

## Existing coverage (do not overstate)

The current device-proof middleware allowlist covers only:
- GET /api/security/device-session-check
- POST /api/security/device-request-body-check
- DELETE /api/devices/:registrationId/revoke (UUID registration ID)

The native Android client has signing flows and UI for the fixed session-check and body-check probes. Do not assume it can yet sign every application route.

## Rollout tiers

### Tier 0 — preserve recovery and observation
Keep Firebase owner-authenticated read-only security status, device listing, audit and emergency STOP controls available according to their existing explicit policy. Device revocation remains a recovery/security control and must continue to require an active enrolled signing device. Never make RESUME less strict.

### Tier 1 — first real operation candidate
Before enabling proof on any business route, add a native signing bridge that accepts only a server-defined operation descriptor and signs exact method/path/body bytes. It must not accept arbitrary JavaScript-supplied paths, headers or body digests. Keep STOP checks native-side and server-side.

Candidate: owner approval decision. It is high impact and must require exact approval ID + decision body, active device proof, owner identity, unused approval, and final shared STOP lease. Settlement approval additionally retains the existing fresh Bitcoin-finality and transaction-snapshot checks.

### Tier 2 — financial and execution mutations
After Tier 1 compatibility and instrumentation tests pass, stage device proof for:
- wallet transfer staging and settlement recording;
- task execution and task recovery;
- self-upgrade verification/approval;
- provider dispatch and other billable external calls;
- private storage upload and deletion;
- security backup restore and broad workspace replacement/reset.

Each route must preserve operation-specific owner approval and idempotency. Device proof does not itself approve spending or authorize a transfer. No live wallet broadcast is enabled by this rollout.

### Tier 3 — remaining state-changing APIs
Inventory and classify memory writes, state updates, goal/plan mutations, business/project changes, voice/vision submissions, provider configuration and account/session controls. Apply proof only after a compatible client flow and explicit recovery strategy exist.

## Compatibility and lockout safeguards

- Do not turn on a global device-proof middleware or blanket deny-by-default flag until every supported client can sign all required routes and recovery is tested.
- Keep the current fixed probe endpoints as compatibility tests, not as a claim of global device coverage.
- Use route-specific middleware and a server-owned allowlist; no client-controlled route exceptions.
- Do not accept a Firebase-only fallback for a route after it is declared device-proof-required.
- A revoked device must fail at nonce consumption and again at the final protected operation if revocation can race with admission.
- STOP must block execution mutations but must not block the owner's ability to inspect status or perform explicitly designed recovery actions.
- Never store Firebase bearer tokens or private signing keys in WebView local storage. Android private keys remain non-exportable in Android Keystore.
- Before each tier: unit tests, raw-body HTTP tests, replay/concurrency tests, revocation races, STOP/epoch races, owner mismatch, stale/expired approval, idempotency replay, Android instrumentation, and a rollback test.
- Roll out to a test owner/workspace first. Production enforcement requires a separately reviewed owner authorization decision; do not silently change production policy.

## Explicitly deferred

- Global middleware enforcement.
- Device-proof requirements on all Firebase-authenticated routes.
- Automatic authorization fallback when the device service or PostgreSQL is unavailable.
- Any client ability to choose arbitrary signed paths.
- Automatic approval, wallet spending, external commitments or production deployment.

## Acceptance gate for the first protected business route

A route is eligible only when:
1. Native Android can create the exact signed request without exposing key material.
2. Server verifies owner UID, active device, exact raw body, canonical route and one-time nonce.
3. Owner approval is bound to the exact operation and checked again at commit.
4. STOP epoch is checked at the final side effect.
5. Integration tests prove replay, revocation and STOP races fail closed.
6. Existing recovery and device re-enrollment remain usable.
7. Tests and Android instrumentation actually execute successfully.

Until these gates pass, existing Firebase-authenticated business routes remain as currently implemented; this is a documented coverage gap, not a claim that they are device-bound.


## Milestone 169 — first Android approval-decision pilot (implementation staged)

- Added a fixed native Android signing operation for `POST /api/security/approvals/:approvalId/decision`. Android constructs the UUID-bound route and exact JSON body containing only `decision`; JavaScript cannot supply a path, method, digest or arbitrary body.
- The native bridge displays an explicit owner confirmation dialog for both approve and reject, checks the local emergency-stop latch before showing confirmation, rechecks immediately before signing and again before releasing the proof, and uses the existing non-exportable P-256 Android Keystore key.
- Added a frontend bridge helper and wired the Security Center approvals panel to use it when running inside Jerry Android. Browser clients retain their existing flow while the feature flag is disabled.
- Added the route to the server-owned device-proof allowlist and middleware route tests. The API route uses owner Firebase authentication, a shared rate limit, device proof, an execution STOP gate and a shared execution lease when the pilot is enabled.
- Enforcement is deliberately opt-in through `JERRY_REQUIRE_DEVICE_PROOF_FOR_APPROVAL_DECISIONS=1`. It is disabled by default to preserve existing web clients until Android APK compatibility and recovery tests are executed. When enabled, Firebase-only approval decisions are not accepted by this route.
- Approval IDs are UUIDs issued by the server's shared approval store. The native method rejects malformed IDs and decisions outside `approved` / `rejected`. The request proof binds the exact method, path, body digest, owner, device, timestamp and nonce.
- Added Android instrumentation coverage for exact body/path/signature verification and rejection of arbitrary operation inputs. Added server middleware allowlist coverage for the UUID approval-decision route.
- Not yet verified: Android instrumentation, TypeScript typecheck, lint, build, HTTP integration against PostgreSQL, feature-flag-on live API flow, or APK installation on Android 10. Do not enable the feature flag in production until these gates pass.

### Approval-decision route implementation checkpoint (Milestone 171)

- Production and integration paths now share `src/middleware/approvalDecisionRoute.ts`: the exact opt-in middleware composition and the approval-decision handler (input validation, Firebase-owner binding, shared execution lease when enabled, and HTTP error mapping).
- `server.ts` now registers the production endpoint through these shared functions. The disposable-PostgreSQL HTTP integration harness uses the same handler and middleware composition rather than maintaining a second copy of the approval decision logic.
- A focused unit suite covers both rollout modes: disabled mode preserves the Firebase-auth compatibility chain without device proof, execution gate or device-approval rate limit; enabled mode orders Firebase auth, execution gate, shared rate limit and device proof. Handler tests cover authenticated owner binding, lease wrapping, invalid decisions, unresolved/cross-owner conflicts, STOP response and database outage response.
- The HTTP/PostgreSQL integration harness still uses a test Firebase-identity middleware rather than booting Firebase Admin and the complete production Express server. It proves shared route-handler behavior plus real proof middleware and PostgreSQL persistence, but not production Firebase token verification.
- Runtime verification remains pending because GitHub Actions runner allocation has been failing before steps start. The production feature flag remains disabled.

### Milestone 172 — Firebase bearer-auth boundary coverage

- Extended `src/middleware/approvalDecisionRoute.test.ts` with real localhost HTTP requests through the same `createRequireAuth` boundary used by production `auth.ts`. The test verifier is injected and deterministic; it asserts Firebase-style revocation checking is requested, valid owner token reaches the approval handler, another UID receives 403, invalid/revoked token receives 401, missing bearer token receives 401, and missing production owner UID fails closed with 503 before token verification.
- Updated the disposable PostgreSQL approval HTTP integration harness to use `createRequireAuth` rather than a middleware that directly assigns `req.user`. It now requires a bearer token, invokes the auth verifier with revocation checking enabled, and applies the configured test owner UID policy before the device-proof middleware. All seven approval HTTP requests use the bearer-authenticated request helper, followed by the existing ECDSA proof, PostgreSQL nonce, approval-store and shared STOP checks.
- This exercises the production authentication policy implementation and its ordering in a live HTTP test, but deliberately injects the token verifier. It does NOT verify Firebase Admin cryptographic token validation against a real Firebase project, revocation service/network, actual production credentials, or the complete production server boot. Those require a dedicated Firebase emulator/project test environment and secrets not available here.
- No Firebase credentials or tokens are stored in source; the disposable bearer value is a fixed test-only fixture and must never be accepted by production Firebase Admin.

### Milestone 173 — Firebase Auth Emulator integration test

- Added `src/middleware/firebaseAuthEmulator.integration.test.ts`, an opt-in localhost integration test that creates disposable users through the Firebase Authentication Emulator REST API, obtains actual emulator-issued ID tokens, and verifies them through the production `adminAuth.verifyIdToken(token, checkRevoked)` implementation wired into `createRequireAuth`.
- Sends real bearer-authenticated HTTP approval-decision requests through the production auth policy and shared approval handler: configured owner token is accepted, a different valid Firebase user receives 403, and malformed token receives 401. This replaces the injected verifier for this optional integration tier.
- Test is gated by `JERRY_FIREBASE_AUTH_EMULATOR_TEST=1`, requires `NODE_ENV=test`, and restricts `FIREBASE_AUTH_EMULATOR_HOST` to localhost/loopback. It creates random disposable identities and attempts cleanup through the emulator REST API. It does not contact a production Firebase project or require a service-account secret.
- Registered the test in the normal test script; it skips unless explicitly enabled. The existing fast auth-core unit tests and PostgreSQL test harness remain separate.
- This test has NOT been executed because no Firebase Auth Emulator was started in this environment. It does not establish production Firebase token/revocation behavior until it passes against the emulator; no production credentials are used.

### Milestone 174 — reproducible local Firebase Auth Emulator setup

- Added a minimal `firebase.json` that configures only the Auth Emulator on `127.0.0.1:9099` and disables the emulator UI. It does not configure Hosting, Functions, Firestore, Storage or production deployment targets.
- Added `test:firebase:emulator` as a dedicated package command for the opt-in Firebase bearer-token HTTP test.
- Hardened `src/lib/firebase-admin.ts`: the Firebase Admin project ID can be overridden only when BOTH `NODE_ENV=test` and `JERRY_FIREBASE_AUTH_EMULATOR_TEST=1`, and only with a loopback emulator host plus explicit `JERRY_FIREBASE_TEST_PROJECT_ID`. Otherwise the existing repository Firebase app config remains authoritative. This prevents test project selection from silently changing production Firebase configuration.
- Reproducible local procedure (two Termux/Linux shells or two desktop terminals):
  1. Install project dependencies using the repository's frozen lockfile workflow.
  2. Terminal A: `npx --yes firebase-tools emulators:start --only auth --project demo-jerry-auth --config firebase.json`.
  3. Terminal B, from repository root: `NODE_ENV=test JERRY_FIREBASE_AUTH_EMULATOR_TEST=1 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 JERRY_FIREBASE_TEST_PROJECT_ID=demo-jerry-auth bun run test:firebase:emulator`.
  4. Confirm the test reports the owner-token acceptance, non-owner denial and malformed-token rejection; stop the emulator with Ctrl+C. Use only the `demo-` project ID for this isolated test. Do not substitute a production project ID.
- The test verifies Firebase Admin token verification against the local emulator, not Google production signing keys, production revocation infrastructure or a deployed Firebase project. Emulator execution remains a prerequisite and has not yet occurred.
- Repository Firebase client config currently names project `automated-form-f7cvm`; this test deliberately isolates its Admin SDK process to `demo-jerry-auth` and does not alter that client config. The known Jerry deployment project is separate; no attempt is made to connect this test to it.
