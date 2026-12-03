# Jerry Android Emergency Stop — Phase Foundation

## Native owner control

The Android shell provides a native `STOP JERRY` control layered above the bundled WebView. It is available without a working Jerry web session, AI response, or network connection. Pressing it engages a local stop latch; the web interface cannot release it.

The stop state is persisted by `EncryptedEmergencyStopStore`:
- A separate app-private synchronous latch is written first when stopping.
- The detailed state is authenticated and encrypted with an Android Keystore AES-GCM key.
- On release, the encrypted RUNNING record is committed before the latch is cleared. An interrupted release therefore remains stopped.
- If the state cannot be read or authenticated, the controller enters `LOCKED` and denies execution.
- Release requires a native confirmation dialog. App data clearing/reinstallation is not a recovery procedure.

The native stop blocks new non-local WebView resource requests, remote navigation, Google sign-in, and device-approval signing. It stops the current WebView load when engaged. Existing local assets remain available so the owner can see the stopped state. Audit, project and memory stores are not deleted.

## Bridge command policy

`CommandIdempotencyLedger.begin` can reject a command before queue admission when its caller supplies `emergencyStopActive=true`. Its transition to `EXECUTING` is also rejected when the stop is active. This is a tested state-machine boundary, not proof that a production bridge worker is already wired to the controller.

## Explicit release blockers

This Android foundation does **not** yet cancel cloud-side queued work or revoke a previously issued cloud execution lease. A network outage at the moment of pressing STOP means the device cannot deliver a cancellation request to a remote worker. Before any autonomous cloud execution is enabled, the server must independently require a short-lived device-authorized execution lease, re-check owner stop/revocation state at dequeue and immediately before each external side effect, and expire/revoke leases fail-closed. The device must also sync stop/revocation evidence when connectivity returns.

The app's current bridge command ledger is in-memory and is not a durable production queue. No call-control automation or external action executor is implemented by this change. In-flight requests already dispatched before STOP may complete; server-side authorization and cancellation are required to close that race.

## Verification

Unit tests cover default-running state, stop persistence across controller recreation, explicit owner release, corrupt/unreadable state, storage failure, and bridge command rejection. Android instrumentation tests cover encrypted storage, the independent latch, and native stop persistence across Activity restart. These tests must pass on the Android 10/API 29 CI emulator before this feature is considered verified.
