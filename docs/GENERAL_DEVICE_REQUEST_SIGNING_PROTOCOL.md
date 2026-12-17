# General device-request signing protocol — Milestone 157

Status: protocol groundwork only; not yet wired into Android's general API client or server authorization middleware.

## Canonical proof fields

The existing `jerry-device-request-v1` signed payload binds, in this exact order, newline-delimited UTF-8 fields:

1. protocol identifier
2. Firebase owner UID
3. enrolled device ID
4. uppercase HTTP method
5. canonical URL path (path only; no query or fragment)
6. lowercase SHA-256 hex digest of the exact raw HTTP body bytes
7. 13-digit Unix millisecond timestamp
8. 32-byte random base64url nonce

The ECDSA P-256/SHA-256 signature is encoded as 64-byte IEEE-P1363 `r||s` base64url. The server must independently verify the signature, timestamp, owner identity, active registered public key and atomically consume the nonce in shared PostgreSQL storage.

## Exact-body requirement

The client must serialize a request body once, hash those exact bytes, sign the digest, and send those same bytes unchanged. It must not sign a JavaScript object and then allow fetch or another layer to serialize it differently. The server must capture raw bytes before JSON parsing and hash those bytes; hashing parsed/re-serialized JSON is not equivalent.

## Path and method rules

- Only GET, POST, PUT, PATCH and DELETE are eligible.
- Query strings and fragments are not signed by this protocol; endpoints needing query parameters must move them into a canonical path or a separately specified signed field.
- Reject path traversal, backslashes, ambiguous encodings and unrecognized methods.
- Server route policy must explicitly allow each protected method/path. A valid signature is not permission to call arbitrary routes.

## Revocation and replay

- Authenticate Firebase first and enforce the production owner UID.
- Load the active device key for the authenticated owner.
- Verify the signature and freshness.
- Atomically lock/recheck the active device registration and consume the nonce. The database uniqueness constraint is the cross-instance replay defense.
- The active-device check and nonce consumption must serialize with revocation.
- For mutating routes, recheck execution STOP/revocation policy immediately before the side effect where the route has a long-running preflight.

## Implemented in this milestone

- Added `src/lib/deviceRequestProtocol.ts` to hash exact request bytes and create canonical unsigned proof fields.
- Added unit tests for body-byte integrity, empty bodies, method/path validation and body size limits.
- Existing v1 verifier remains the signature verifier; no endpoint allowlist was broadened.

## Not yet implemented

- Express raw-body capture and generic middleware for signed body requests.
- Android native bridge support for signing approved arbitrary method/path/body combinations.
- API client integration that sends precisely the bytes it signed.
- Web/desktop device-key enrollment/signing or an explicitly scoped alternative session design.
- Enforcement on wallet, security, storage, workspace and task mutation routes.
- Runtime tests, Android compilation, APK, emulator or physical-device verification.

Do not describe general device-bound API authorization as active until these client and server pieces are integrated and tested.
