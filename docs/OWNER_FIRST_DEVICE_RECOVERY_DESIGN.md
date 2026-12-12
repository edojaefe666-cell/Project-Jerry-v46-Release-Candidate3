# Owner First-Device Recovery — Design Proposal

Status: PROPOSAL ONLY — NOT IMPLEMENTED OR ENABLED

Target branch: `feature/owner-first-device-recovery-design`

## Purpose

Resolve the initial-device enrollment deadlock without weakening normal multi-device approval, bypassing the shared Emergency STOP, or granting execution authority to an untrusted device.

Current verified constraints:
- Normal device registration and approval are guarded by the shared execution gate.
- Approval requires a different, already-active device.
- The current account has no enrolled device.
- The shared Emergency STOP must remain engaged.
- Android Keystore signing support exists, but does not by itself establish owner authority.

This proposal does not authorize any live API call, database mutation, migration, environment change, deployment, STOP release, or paid resource.

## Security boundary

First-device recovery may establish exactly one initial owner device identity. It must never:
- change `jerry_execution_control` or its epoch;
- release, reset, or weaken Emergency STOP;
- create/approve financial or autonomous-task approvals;
- execute tasks, spend funds, deploy software, rotate credentials, or change security policy;
- bypass Firebase authentication, owner UID matching, or audit logging;
- become a general-purpose route for replacing or approving later devices.

After enrollment, normal device registration and approval rules remain unchanged.

## Required independent proof

Firebase authentication and `JERRY_OWNER_UID` matching are necessary but insufficient by themselves. The bootstrap requires a high-entropy, single-use recovery credential provisioned through a separate owner-controlled channel and stored by the owner offline.

Provisioning must be a distinct, explicitly authorized operational step. It must not silently generate or expose a recovery secret in logs, API responses, source control, analytics, or the app. Use the owner-approved 256-bit random code, encoded as canonical unpadded base64url. Store only a versioned SHA-256 verifier over a domain-separated, unique per-credential random salt and the decoded 32-byte code; compare fixed-length verifier buffers with a constant-time comparison. Because the credential has 256 bits of true random entropy, a memory-hard password KDF is unnecessary. Apply strict authenticated request rate limits, generic failure responses, and credential revocation/consumption controls.

If no independently provisioned recovery credential exists, do not provide a Firebase-only fallback. Stop and require a separately reviewed owner identity recovery process.

## Proposed protocol

1. Authenticate the request with a valid Firebase ID token.
2. Resolve the authenticated Firebase UID and compare it server-side with the configured owner UID. Never accept a client-supplied owner ID as authority.
3. Verify the shared execution-control record is readable and STOP is engaged. If it is missing or unavailable, fail closed.
4. In one database transaction, acquire a per-owner advisory lock and verify:
   - no device registration exists for the owner in any state (active, pending, or revoked), unless a separately reviewed recovery policy explicitly permits otherwise;
   - exactly one unconsumed bootstrap credential is available;
   - credential is valid, unexpired, and not revoked;
   - no concurrent bootstrap attempt has consumed or reserved it.
5. Verify the submitted recovery credential using the configured KDF. Do not log the supplied value.
6. Bind the one-time challenge to the authenticated owner, server-generated challenge ID, new device ID, device signing public-key thumbprint, expiry, and a fixed purpose string such as `initial-owner-device-enrollment`.
7. Require proof of possession of the matching private signing key using the existing P-256 Android Keystore bridge. Reject key changes between challenge and completion.
8. Atomically consume the recovery credential, insert the initial device as active, and append an immutable audit event recording the recovery method, owner, device-key thumbprint, timestamps, and request correlation ID. Never store the raw recovery credential.
9. Return only the minimum device-registration result. Do not issue execution capability or a session that overrides STOP.
10. Verify after commit that STOP remains engaged and that the only new authority is the device identity. On any transaction failure, credential consumption and device insertion must both roll back.

The initial-device endpoint must be purpose-specific and must not be a generic bypass flag on the normal registration or approval endpoints.

## Abuse controls and failure behavior

- Rate-limit by owner, IP/network signal, and credential identifier without leaking whether an account or credential exists.
- Apply bounded attempts and progressive cooldown; alert/audit suspicious failures.
- Use constant-time comparison where applicable and a vetted KDF implementation.
- Enforce short challenge expiry, one-time nonce use, and replay protection.
- Make the operation idempotent only for the same completed request and same device-key thumbprint; reject conflicting retries.
- Fail closed on database, audit, KDF, owner-configuration, or execution-control read errors.
- Never delete or overwrite an existing device to make the first-device condition true.
- Provide a separately reviewed, auditable credential revocation/rotation procedure.
- Avoid returning detailed authentication or credential failure reasons to unauthenticated callers.

## Required tests before implementation can be considered

### Positive path
- Correct Firebase owner, correct recovery credential, valid new P-256 key, no prior device records: exactly one initial device is activated.
- STOP remains engaged and epoch unchanged before and after success.
- No execution, approval, financial, or self-upgrade capability is granted.

### Negative and concurrency paths
- Wrong Firebase UID or owner UID mismatch.
- Missing/invalid/expired/revoked recovery credential.
- Reused credential, replayed challenge, expired challenge.
- Wrong device ID or changed signing-key thumbprint.
- Private key material submitted instead of a public JWK.
- Existing active, pending, or revoked device record.
- Two simultaneous attempts for one owner.
- Rate-limit exhaustion.
- Missing/unreadable execution-control row.
- Database or audit write failure.
- Transaction rollback leaves no partial device row and does not consume the credential.
- Any attempt to use bootstrap to approve another device or invoke an execution route is denied.

### Integration and platform gates
- PostgreSQL integration tests against real transaction/locking behavior.
- API integration tests with Firebase Auth emulator and production-equivalent owner UID configuration (without using production credentials).
- Android 10 instrumentation test for Keystore key generation and challenge signing.
- Security review of canonical credential encoding, domain separation, credential provisioning, logs, rate limits, and audit integrity.
- Verify STOP remains engaged through every test.
- Verify existing normal enrollment/approval and revocation flows are unchanged.

## Rollout gates

Do not implement the route until the owner has approved the independent recovery-credential provisioning method and the security review has signed off.

Do not enable or deploy the route until all tests above pass and a rollback plan is reviewed.

Do not release Emergency STOP as part of this work. Any later STOP release is a separate owner decision requiring its own explicit authorization and the existing controls.

## Current disposition

Design documentation only. No application code, database schema, database records, secrets, environment variables, deployed services, or Emergency STOP state are changed by this proposal.
