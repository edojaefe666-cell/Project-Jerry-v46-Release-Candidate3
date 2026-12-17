# Owner First-Device Recovery — Security Review

Status: DESIGN REVIEW — NO IMPLEMENTATION AUTHORIZED

Reviewed documents:
- `docs/OWNER_FIRST_DEVICE_RECOVERY_DESIGN.md`
- `docs/OWNER_FIRST_DEVICE_RECOVERY_CREDENTIAL_PROVISIONING.md`

## Review outcome

The proposed separation of owner identity proof, first-device identity enrollment, and execution authority is sound in principle. The design correctly keeps Emergency STOP engaged and rejects a Firebase-only bootstrap.

The proposal is not yet implementation-ready. Resolve the following points before coding.

## Required design clarifications

### 1. Credential verifier and denial-of-service resistance

A uniformly random 256-bit credential is not a human password. A memory-hard password KDF such as scrypt is not required to resist offline guessing when the credential is genuinely generated with 256 bits of entropy. Running scrypt on an API request also creates avoidable CPU/memory denial-of-service exposure.

Preferred baseline:
- Generate exactly 32 cryptographically random bytes.
- Encode as unpadded base64url (43 characters) and validate by decoding to exactly 32 bytes.
- Store a versioned SHA-256 digest over a domain-separated, per-credential random salt and the decoded credential; use constant-time comparison.
- Consider a server-side HMAC pepper only if its secure storage, rotation, and recovery lifecycle are designed before implementation.
- Do not silently downgrade entropy or accept human-selected passwords.

If a memory-hard KDF is retained, document why it is needed, benchmark it under the actual service resource limits, and enforce strict request concurrency and rate limits before invoking it.

### 2. Challenge lifecycle and credential consumption

Specify the two-phase protocol precisely:
- Challenge creation authenticates Firebase owner, validates the credential, validates the proposed public key/device metadata, and creates a short-lived server-side challenge bound to the credential ID, owner, device ID, key thumbprint, purpose, and request ID.
- Challenge creation must not consume the credential.
- Completion verifies the P-256 signature over a canonical, domain-separated challenge payload.
- One transaction acquires the per-owner lock, locks and revalidates the credential and challenge rows, confirms there are still zero device records in every state, consumes the credential and challenge, inserts exactly one active device, and writes the audit event.
- A second or concurrent completion must fail without creating another device.
- Idempotent retry may return the already-created result only when the same request ID and exact device-key thumbprint match; it must not create another audit or device record.

Never hold a database transaction open while performing expensive cryptography or waiting for a client signature. Revalidate all mutable facts under lock at completion.

### 3. Emergency STOP invariant

The bootstrap code must have no write path to the execution-control row and no ability to alter its epoch or reason. The transaction must fail closed if the STOP row is missing or unreadable. Add database-level and route-level tests proving the bootstrap path cannot update execution-control state.

A post-commit read is useful as a verification signal but is not, by itself, a concurrency guarantee. Tests must also establish that this feature contains no STOP mutation statement or indirect helper call.

### 4. Audit integrity

Use a dedicated append-only recovery audit record with a narrowly defined event type. Do not overload autonomous-task approvals or financial approval tables. Record outcome, owner reference, credential ID (not its secret), challenge/request IDs, device registration ID, public-key thumbprint, timestamps, and safe failure category. Do not log the raw credential, authorization header, private key, or full signed secret-bearing request body.

Document who can read the audit record and ensure ordinary application code cannot update or delete it.

### 5. Enrollment boundary and abuse controls

- Apply authenticated-owner rate limits before credential verification; add network/IP limits without making IP the sole identity signal.
- Use generic external failure responses to avoid credential/account enumeration.
- Bound challenge issuance, outstanding challenges, expiry, and retry behavior.
- Ensure existing pending, revoked, or active device records all block first-device bootstrap.
- Ensure there is no alternate route, feature flag, or client-supplied owner identifier that bypasses this boundary.
- Preserve the existing normal registration, approval, and revocation behavior unchanged.

## Required tests added to the implementation gate

In addition to the original design tests:
- Malformed base64url, wrong decoded length, noncanonical encoding, and checksum/transfer typo cases.
- Challenge creation does not consume the credential.
- Challenge cannot be completed with a different credential, owner, device ID, purpose, or public-key thumbprint.
- Two challenges issued against one credential cannot both complete.
- Concurrent completion and concurrent normal registration cannot create duplicate/second device identities.
- Credential and challenge consumption, device insertion, and audit insertion roll back together on any failure.
- Audit records contain no credential material and cannot be updated/deleted through normal application paths.
- Bootstrap code cannot change STOP fields or epoch, even on successful enrollment.
- Resource/rate-limit tests demonstrate expensive verification cannot be triggered without bounded authenticated requests.

## Approval gates

1. Owner selects and explicitly approves the offline credential provisioning method.
2. Security review resolves the above protocol and storage details.
3. Repository-only implementation and automated tests are separately confirmed to remain on this branch.
4. Live credential provisioning, schema migration, production database writes, environment changes, deployment, and any STOP change each require their own explicit authorization.

## Current state

This review changes documentation only. No application code, schema, database rows, credentials, environment variables, deployments, or Emergency STOP state have been changed.
