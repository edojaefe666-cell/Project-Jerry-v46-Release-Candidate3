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

- Pressing native STOP still commits the local Keystore-backed stop first. The app then persists a separate pending-sync marker and reason in app-private preferences.
- The trusted main-frame WebMessage bridge asks the React/Firebase session to submit the existing owner-authenticated `POST /api/security/emergency-stop` request. Firebase ID tokens remain inside the existing Firebase web session and are not copied into native preferences or logs.
- A successful server response is acknowledged back to native code; only then is the pending-stop marker cleared. Network failure, missing sign-in, server rejection, process restart, or missing acknowledgement leaves the native stop engaged and the pending marker available for retry.
- A connectivity callback retries the pending stop when the app process is alive. The page-load event also triggers a retry. Android WorkManager/background retry is not yet implemented.
- Native RESUME now requests the authenticated server resume with the explicit confirmation phrase. The local latch is released only after the server confirms success. Offline, unauthenticated, rejected, or failed requests leave the device stopped.
- This bridge is limited to the trusted HTTPS localhost main frame. If WebMessageListener is unavailable, the device remains locally stopped and remote synchronization is not claimed.
- The implementation is not yet verified by TypeScript, Gradle, instrumentation, API 29 emulator, or physical Android 10 device tests. Cloud autonomous execution remains disabled until background-worker lease fencing and end-to-end race tests are complete.

### Sync acknowledgement binding

- Every stop-sync request carries a native-generated UUID persisted alongside the pending marker. Native code clears the pending marker only when the acknowledgement echoes that exact outstanding request ID.
- Every native resume attempt uses a fresh in-memory UUID. A success acknowledgement is accepted only for the currently outstanding request, and the native latch remains engaged until that response arrives.
- These request IDs prevent stale acknowledgements from clearing a newer pending stop or completing a later resume attempt. They are correlation controls, not substitutes for Firebase owner authentication; the backend remains the authority.

- The stop-time endpoint allowlist is covered by `EmergencyStopSyncUrlPolicyTest` (exact origin/path/method, host lookalikes, HTTP, query/fragment/userinfo and port checks). These are source tests only until Gradle CI actually executes.
