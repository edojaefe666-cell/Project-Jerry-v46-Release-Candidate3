# Android Local Recovery Assertion Protocol

Status: design contract; implementation is gated on managed key provisioning.

## Purpose

Allow the owner to release the Android device-local emergency-stop latch only after independent checks succeed: recent Firebase owner reauthentication; proof from the registered Android Keystore P-256 device key; Android system device-credential confirmation; successful cloud recovery at a committed shared execution epoch; and native verification of a short-lived server-signed assertion bound to the exact owner, device, recovery challenge, and epoch.

A cloud status response alone is never authority to clear the native latch. No JavaScript callback, network response, or UI action may directly resume native execution.

## Protocol

### 1. Prepare a recovery challenge

- The app creates the exact recovery request body and computes its SHA-256 digest.
- It requests a challenge for POST /api/security/emergency-stop, supplying the registered deviceId, method, exact path, and body digest.
- The server requires a recently authenticated configured owner, verifies the device registration is active and belongs to that owner, and creates a cryptographically random, single-use challenge with a maximum 60-second lifetime.
- The challenge is bound to owner UID, device ID, method, path, body digest, nonce, and expiry. The server returns no private material.

### 2. Perform owner/device recovery

- The app requires Android system credential confirmation. The app never receives or stores the credential.
- The device signs the challenge-bound request with its existing Android Keystore P-256 key.
- The server independently verifies Firebase identity, recent authentication, configured owner UID, exact request/body binding, active device registration, ECDSA proof, explicit RESUME_JERRY_EXECUTION confirmation, and one-time challenge consumption.
- The server clears shared execution stop only if the out-of-band hard stop is not active. Any ambiguous failure reasserts stop and returns an error.
- The server reports recovery success only after the durable shared control transition is committed.

### 3. Issue the local recovery assertion

Only after the shared execution STOP transition commits successfully, the server may issue an ES256 compact JWS. The implementation is in `src/lib/emergencyStopRecoveryAssertion.ts` and the cloud recovery route returns it as `localRecoveryAssertion`. It is generated only when all server-side signing configuration is present and valid; otherwise the field is null and Android-local STOP remains engaged.

The exact protected header is:
- `alg`: `ES256`.
- `typ`: `JWT`.
- `kid`: configured server key ID.

The exact payload fields are:
- `iss`: configured fixed Jerry recovery issuer.
- `aud`: `com.projectjerry.android/emergency-stop-local-recovery`.
- `purpose`: `jerry-local-emergency-stop-recovery-v1`.
- `ownerUid`: authenticated configured owner UID.
- `deviceId`: active registered Android device ID from the consumed challenge.
- `requestId`: the consumed challenge UUID with hyphens removed and lowercase hex encoding.
- `nonce`: exact nonce from the consumed one-time challenge.
- `stopEpoch`: positive committed shared execution-control epoch.
- `iat` and `exp`: integer Unix seconds; maximum lifetime 60 seconds.
- `jti`: 24 random bytes encoded base64url.

The server signs the exact ASCII bytes of `base64url(header).base64url(payload)` using ECDSA P-256 with SHA-256 and JOSE IEEE-P1363 64-byte signature encoding. The native verifier validates those exact compact-JWS bytes; it does not reserialize JSON for signature verification.

The signer accepts only a P-256 private key, an explicit key ID, HTTPS issuer, and the exact Android audience. It never creates, persists, or returns private key material. The key must be provisioned separately in the hosting provider's server-side secret manager. The assertion is returned with `Cache-Control: no-store, private` and `Pragma: no-cache`. Never persist or log the token.

### 4. Verify and clear the local latch

Native Kotlin code—not JavaScript—must:

1. Verify the signature using an embedded/pinned public key selected by keyId.
2. Reject unknown key IDs, malformed payloads, unsupported versions/algorithms, invalid signatures, or non-canonical encodings.
3. Check issuer, Android application audience, owner UID, device ID, action, challenge ID, nonce, iat, exp, and positive execution epoch against the exact pending operation.
4. Require Android system credential confirmation for this same pending operation.
5. Require fresh cloud status confirming executionBlocked=false, hardStop=false, sharedControl.stopped=false, and the same positive execution epoch.
6. Persist the local ACTIVE marker durably before clearing the process-wide latch.
7. If any check or durable write fails, remain STOPPED. Ignore stale, replayed, or cross-device responses.

A server assertion never substitutes for local Android credential confirmation. A local credential result never substitutes for server signature verification.

## Server signing-key lifecycle

- Generate the P-256 signing key pair in an approved managed key service or controlled offline provisioning process. Supply the server private PEM and matching public PEM through JERRY_EMERGENCY_STOP_RECOVERY_PRIVATE_KEY_PEM and JERRY_EMERGENCY_STOP_RECOVERY_PUBLIC_KEY_PEM in the server secret manager; the signer verifies that the public key matches the private key. Never generate a production private key in application startup, a build job, source code, a client app, or a developer's ordinary workstation.
- Keep the private key non-exportable where the chosen KMS/HSM supports signing. Otherwise store it only in the hosting provider's encrypted secret store with access restricted to the production service identity and a small authorized operator set.
- The private key is server-only. Do not put it in GitHub Actions variables unless the workflow genuinely needs signing access; Android build workflows do not.
- Pin only the public key (DER/SPKI base64), key ID, and issuer in Android build inputs JERRY_ANDROID_RECOVERY_PUBLIC_KEY_DER_BASE64, JERRY_ANDROID_RECOVERY_KEY_ID, and JERRY_ANDROID_RECOVERY_ISSUER. The Gradle build requires the complete set or none; the native loader returns no pin when unset or invalid. Public-key pin updates require a reviewed app release.
- Use an explicit key registry: one active signing key and, during rotation, a bounded set of accepted verification keys. Never accept a key supplied by the request or assertion payload unless it matches the app's trusted key registry.
- Rotation sequence: ship an app version trusting the next public key; verify adoption; switch server signing to the new key; retain the old public key only for the maximum assertion lifetime plus clock-skew allowance; then remove the old key in a later app release. Emergency compromise requires disabling the key server-side and shipping a new trusted app release.
- Missing, malformed, inaccessible, or revoked signing-key configuration makes assertion issuance fail closed. Never fall back to unsigned assertions, self-generated ephemeral keys, or a hardcoded development key.
- Keep key IDs, activation/revocation times, and public-key fingerprints in an auditable non-secret registry. Never log private-key material or complete signed recovery tokens.

## Required verification before enabling local recovery

- Fixed protocol specification and cross-language canonical-signature test vectors.
- Server tests: wrong owner, wrong device, revoked device, stale auth, altered body, altered path, expired/replayed challenge, hard-stop active, database failure, signing-key missing/revoked, and shared-stop commit failure.
- Android unit tests: unknown key ID, wrong signature, wrong audience/owner/device/action/nonce/epoch, expired/future assertion, replay/stale callback, cancelled device credential, cloud epoch mismatch, storage failure, process recreation, and durable activation ordering.
- Instrumentation tests on Android 10 / API 29 and a current Android release.
- Review that every outbound dispatcher checks the native stop gate at the final dispatch boundary.
- CI must execute Kotlin compilation, unit tests, Android build, server tests, and type checks. A queued job or runner-allocation failure is not a passing verification result.

## Current implementation boundary

The backend already has a 60-second one-time device challenge, active-device lookup, exact request/body binding, P-256 device signature verification, recent owner authentication, and explicit cloud recovery confirmation. The server ES256 assertion signer, recovery-route response field, server-side signing configuration contract, native compact-JWS verification primitive, and server signing tests are implemented. Production key provisioning, Android public-key pinning/key-ID registry, durable native replay guard, Android credential-bound recovery UI, and end-to-end cross-language tests remain unimplemented. The server assertion is not yet sufficient to clear the Android-local STOP latch. Do not enable local recovery until all remaining gates are implemented and verified.
