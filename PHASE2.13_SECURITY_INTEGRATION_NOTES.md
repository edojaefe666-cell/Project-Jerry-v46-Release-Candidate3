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
