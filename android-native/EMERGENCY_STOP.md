# Jerry Android Emergency Stop — Phase Foundation

## Native owner control

The Android shell provides a native `STOP JERRY` control layered above the bundled WebView. It is available without a working Jerry web session, AI response, or network connection. Pressing it engages a local stop latch; the web interface cannot release it.

The stop state is persisted by `EncryptedEmergencyStopStore`:
- A separate app-private synchronous latch is written first when stopping.
- The detailed state is authenticated and encrypted with an Android Keystore AES-GCM key.
- On release, the encrypted RUNNING record is committed before the latch is cleared. An interrupted release therefore remains stopped.
- If the state cannot be read or authenticated, the controller enters `LOCKED` and denies execution. If the encrypted record is missing while its Android Keystore key still exists, the store now fails closed instead of treating the device as a fresh install.
- A genuinely new install (no record and no Keystore key) can initialize. Android Keystore keys are not a guaranteed anti-uninstall anchor: uninstall/reinstall may remove both the app data and its key. This local-only design therefore cannot prove stop-state continuity across uninstall/reinstall or a device reset. Before autonomous/cloud execution is enabled, a server-side owner stop/revocation registry and device re-enrolment policy must independently fail closed.
- Release requires a native confirmation dialog. App data clearing/reinstallation is not an owner recovery procedure.

The native stop blocks non-local WebView resource requests, remote navigation, Google sign-in, and device-approval signing. The only remote request exception while stopped is a POST to `/api/security/emergency-stop` on the exact configured HTTPS `JERRY_BACKEND_ORIGIN`; the origin is compiled into native `BuildConfig`, and the request URL/method are checked by a small allowlist policy. All other remote requests remain blocked. It stops the current WebView load when engaged. Existing local assets remain available so the owner can see the stopped state. Audit, project and memory stores are not deleted.

## Bridge command policy

`CommandIdempotencyLedger.begin` can reject a command before queue admission when its caller supplies `emergencyStopActive=true`. Its transition to `EXECUTING` is also rejected when the stop is active. This is a tested state-machine boundary, not proof that a production bridge worker is already wired to the controller.

## Explicit release blockers

This Android foundation does **not** yet cancel cloud-side queued work or revoke a previously issued cloud execution lease. A network outage at the moment of pressing STOP means the device cannot deliver a cancellation request to a remote worker. Before any autonomous cloud execution is enabled, the server must independently require a short-lived device-authorized execution lease, re-check owner stop/revocation state at dequeue and immediately before each external side effect, and expire/revoke leases fail-closed. The device must also sync stop/revocation evidence when connectivity returns.

The app's current bridge command ledger is in-memory and is not a durable production queue. No call-control automation or external action executor is implemented by this change. In-flight requests already dispatched before STOP may complete; server-side authorization and cancellation are required to close that race.

## Verification

Unit tests cover default-running state, stop persistence across controller recreation, explicit owner release, corrupt/unreadable state, storage failure, and bridge command rejection. Android instrumentation tests cover encrypted storage, the independent latch, and native stop persistence across Activity restart. These tests must pass on the Android 10/API 29 CI emulator before this feature is considered verified.


## Authenticated native-to-server stop synchronization — implementation added, verification pending

- Pressing native STOP first engages the local Keystore-backed controller. It then persists a pending server-stop marker, reason and native-generated request UUID in app-private preferences.
- The trusted HTTPS localhost main-frame bridge asks the existing React/Firebase session for a freshly refreshed Firebase ID token. The token is passed to native code in memory only; it is not written to preferences or logs.
- Native code performs the HTTPS POST itself to the exact configured `JERRY_BACKEND_ORIGIN/api/security/emergency-stop`. It disables redirects, uses connection/read timeouts, and checks the returned shared-control state plus `executionBlocked` before treating STOP or RESUME as successful.
- All non-local WebView network requests remain blocked while STOPPED. The emergency-stop API request is a native-owned HTTPS connection, not a WebView network exception. Its URL is checked against the compiled backend origin by `EmergencyStopSyncUrlPolicy`.
- A successful server STOP clears the matching pending UUID only after the native HTTP client confirms that the shared server state is stopped and execution is blocked. Failed/offline/auth-expired requests retain the pending marker.
- A connectivity callback, WebView page completion, and bounded exponential retry (5 seconds up to 5 minutes) trigger retries while the Activity process is alive. On next app launch, the pending intent is replayed after the web app restores its Firebase session. The native STOP button shows a syncing state and prevents RESUME while the shared server stop is unconfirmed. This is app-process/page lifecycle retry, not guaranteed background execution; Android WorkManager is not yet implemented.
- Native RESUME requires the explicit owner confirmation dialog, then obtains a fresh Firebase ID token and asks the native HTTPS client to call the backend with `RESUME_JERRY_EXECUTION`. The local latch is released only after the native client verifies that the shared state is running and execution is no longer blocked. Failure leaves the local device stopped.
- If local release persistence fails after server resume, the controller fails closed and the app attempts to re-engage the shared server stop. This compensating request is best effort and must be covered by instrumentation/race tests.
- The native bridge is limited to the trusted HTTPS localhost main frame. If WebMessageListener is unavailable or Firebase owner authentication is unavailable, remote synchronization is not claimed and local stop remains engaged.
- The configured backend origin is validated in Gradle and compiled into native `BuildConfig.BACKEND_ORIGIN`. The Android workflow passes the same `JERRY_BACKEND_ORIGIN` used by the Vite web build.
- The implementation is not yet verified by TypeScript, Gradle, instrumentation, API 29 emulator, or physical Android 10 device tests. Cloud autonomous execution remains disabled until worker-side lease fencing and end-to-end race tests are complete.

### Request binding and focused tests

- Every stop-sync request carries a native-generated UUID persisted with the pending marker. Native code accepts a Firebase token only for that currently pending stop request.
- Every resume attempt uses a fresh in-memory UUID. Native code accepts the token only for the currently owner-confirmed resume request. Stale requests cannot complete a newer stop or resume.
- `EmergencyStopSyncUrlPolicyTest` covers exact HTTPS origin/path/method, host lookalikes, HTTP, query/fragment/user-info and port mismatch. These tests are source-only until Gradle CI executes.


- Native backend response acceptance is isolated in `EmergencyStopServerResponsePolicy.kt`. It requires a 2xx HTTP status and explicit Boolean values for both `sharedControl.stopped` and `executionBlocked`; STOP is confirmed only for `true/true`, RESUME only for `false/false`. Missing, malformed, contradictory or non-success responses do not change native stop state. Focused JVM tests are in `EmergencyStopServerResponsePolicyTest.kt` and remain unexecuted until Gradle CI runs.


### Generation-bound resume and bridge readiness — source added, verification pending

- Successful server STOP synchronization persists the exact local emergency-stop sequence confirmed by the server. A later local STOP generation cannot reuse an older confirmation.
- Native RESUME requires the persisted server-confirmed sequence to equal the current local STOP sequence. Zero, stale, missing or exhausted sequence state fails closed.
- Before dispatching RESUME, the app synchronously persists a `resume_pending` recovery marker. If the process is recreated while the outcome is uncertain, the next resume attempt first re-synchronizes STOP; it does not assume that the server is still stopped or running.
- The interrupted-resume marker is retained until a fresh server STOP response confirms the shared stop. A failed or unavailable RESUME therefore cannot silently become eligible for another attempt.
- React's AuthContext sends an `emergencyStopBridgeReady` message only after installing the native STOP/RESUME event listeners. The trusted native WebMessageListener then replays a persisted pending STOP. This closes the timing gap where a one-shot native event could arrive before React registered its listeners. The existing page-finished retry remains as a secondary path.
- `EmergencyStopResumePolicyTest` covers matching/mismatched generations, interrupted resume, and zero/exhausted sequence values. These tests have not been executed.


## Cloud execution dispatch fencing — implementation added, verification pending

- Provider adapters now keep the shared execution-control row lock only for short owner budget reservations and the initial HTTP dispatch. They release it before awaiting Google, OpenAI or Anthropic provider responses, so a long model response no longer holds the singleton STOP row lock.
- dispatchWithSharedExecutionLease starts the outbound request while holding the shared row lock, commits/releases the lock immediately after the request promise is created, and returns the admitted epoch plus an isCurrent() check. After the response arrives, provider adapters reject it if the shared stop is active or the epoch changed. A stale-epoch rejection is terminal for that model request and cannot fall through to another provider.
- The direct Gemini SDK path used by Jerry's opportunity/insight generation now follows the same short reservation + short dispatch + lock-free response + epoch validation pattern.
- The isolated self-upgrade runner now uses a short dispatch lease rather than holding the shared stop row for the full remote sandbox request. It checks the stop signal and shared epoch after the signed runner response; interrupted/stale test results are not accepted.
- Focused tests were added for releasing the shared dispatch lock before a provider response settles, provider dispatch sequencing, and rejecting stale provider epochs without fallback. These are source-level tests only; no successful TypeScript/test/CI run is claimed.
- Remaining lock review is still required. Some bounded operations (for example private object deletion and Bitcoin verification/reconciliation reads) still hold shared execution leases across external calls. Their maximum waits and cancellation behavior must be assessed before claiming a global low-latency STOP guarantee. This work does not yet provide a durable distributed queue worker or device-bound execution lease for autonomous tasks.
