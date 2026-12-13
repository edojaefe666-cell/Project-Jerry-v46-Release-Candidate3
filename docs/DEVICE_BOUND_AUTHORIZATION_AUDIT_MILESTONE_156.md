# Device-bound authorization coverage audit — Milestone 156

Date: 2026-12-06
Reviewed branch: `feature/android-independent-emergency-stop`
Reviewed head: `7304ff07dcaf7e9cdc5a33a5e5443df400515936`

## Current verified authorization layers

1. Firebase ID-token verification is performed by `requireAuth`. The verifier calls Firebase Admin `verifyIdToken(token, true)`, so Firebase token revocation is checked. In production, the configured `JERRY_OWNER_UID` is required and must match the token UID.
2. Device-bound proof is currently applied only to:
   - `GET /api/security/device-session-check`
   - `DELETE /api/devices/:registrationId/revoke` (UUID route shape)
3. The device proof middleware checks the Firebase UID, exact method and path, empty body digest, active registered public key, ECDSA signature, timestamp window, and atomically consumes a per-device nonce in PostgreSQL.
4. Revocation is owner-scoped, requires proof from a different active device, serializes active-device revocations under database row locks, refuses to revoke the final active recovery device, and removes the target device's outstanding proof nonces.

## Critical boundary

Device registry revocation does **not** itself revoke Firebase refresh tokens or invalidate already-issued Firebase ID tokens. A revoked device is rejected by the two device-proof endpoints because they look up active device status. Other endpoints that use only `requireAuth` continue to accept a still-valid Firebase token.

Do not describe the current system as globally device-bound, and do not treat device revocation as global session revocation.

## Route inventory — higher-risk operations still Firebase-only

The following authenticated route families were found in `server.ts` and do not currently include `requireDeviceRequestProof`:

- Owner/security controls: approval creation and decisions; emergency STOP/RESUME; approved-contact changes; security backup/restore; Firebase session revocation.
- Device lifecycle: device listing, enrollment, approval challenge and approval completion. Enrollment and approval have owner authentication, rate limiting and existing-device signature challenge logic, but are not all guarded by the new request-proof middleware.
- Storage: upload, download URL issuance and object deletion.
- Workspace and memory: workspace writes/reset, memory writes, learning and exports.
- Financial and wallet: income recording, transfer submission, on-chain sync, transaction verification/reconciliation, journal review acknowledgement, financial backfill.
- AI/task execution: brain generation, chat, goal planning, opportunity assessment/scanning, vision/voice, self-programming, self-upgrade verification, task creation/execution/recovery, daily discovery and learning operations.

Some of these routes have additional approval gates, execution-stop checks, idempotency, owner scoping or server-side evidence controls. Those controls are not substitutes for device-bound request authorization.

## Why a global middleware change is not safe yet

The current signed request format and Android bridge are narrowly implemented for bodyless requests with fixed paths. The general API client also serves browser/desktop clients. Applying the current middleware globally, or to arbitrary write routes, would reject legitimate clients and could lock the owner out. Extending the protocol requires exact raw-body hashing, canonical method/path handling, nonce consumption, native signing integration, and an explicit enrollment/recovery story for each client platform.

## Required rollout

1. Specify a versioned general request-proof protocol covering method, canonical path, exact raw request bytes, owner UID, device ID, timestamp and nonce.
2. Add server verification with active-device lookup and atomic nonce consumption; ensure the active-device check and nonce consumption serialize with revocation.
3. Add native Android signing for the exact request bytes. Do not permit JavaScript to choose an unsigned alternate method, path or body.
4. Add an equivalent trusted device-key or explicitly scoped session mechanism for web/desktop, rather than silently exempting those clients.
5. Start with high-impact mutation routes: wallet transfer/income, security approval decisions, workspace reset/restore, device enrollment/approval/revocation, destructive storage operations and task execution.
6. Add route-level integration tests for valid proof, missing proof, tampering, replay, cross-owner use, revoked device, concurrent revocation, body mismatch and database outage.
7. Only after client rollout and recovery testing, enforce device proof on the selected routes. Keep low-risk public health/read-only routes outside the policy unless justified.

## Verification status

This is a source inspection and coverage inventory only. No database migration was applied; no unit/integration tests, typecheck, lint, Android compile, APK build, emulator test, backend deployment or physical-device test was run for this audit.
