# Stage 2 — Owner Security: canonical consolidation plan

Status: **ACTIVE IMPLEMENTATION — STAGE 1 MERGED; STAGE 2 DRAFT; SECURITY AND EXACT-HEAD VERIFICATION PENDING**

## Current checkpoint — 2026-12-18

Stage 1 is now merged into `reconcile/jerry-owner-only-auth`:
- PR #204 merge commit: `e1d4862c63be4cbe8033d6563dd386916eab4dd1`.
- PR #206 merge commit: `cf0bbca95d491ed3168d1bf3354f7d7751a0db60`.
- Stage 2 PR #205 now targets `reconcile/jerry-owner-only-auth` at `cf0bbca95d491ed3168d1bf3354f7d7751a0db60`.

PR #205 now contains 48 changed files. In addition to device enrollment/approval, Android signing and memory exchange, ciphertext-only memory, key envelopes and device/vault foundations, it now includes owner-recovery envelope persistence, strict ciphertext-only validation, recent-authenticated create/retrieve endpoints, create-once uniqueness and conflict-versus-outage handling. Migration `0044_owner_memory_recovery_envelopes.sql` follows `0041`–`0043`. Recovery setup/restore UI and native recovery bridge are not yet integrated; full recovery remains incomplete. The canonical branch is directly based on final Stage 1. Exact-head CI is queued, not passed.

Source audit found PR #190's integration branch is not safe to merge wholesale: compared with the current Stage 1 base it is divergent (125 commits ahead, 57 behind; merge base `7d3eefca9c2f7d8ef93aeae2e1a965d54491a915`). Its diff includes both Stage 2 capabilities and unrelated/older Stage 1 files. Only individually reviewed Stage 2 files and narrowly applied server/schema changes may be transplanted. Preserve the exact Stage 1 tree as the canonical base.

Migration ordering to preserve:
- Stage 1: `0018_private_storage_metadata.sql`, `0019_storage_object_file_names.sql`.
- Device registry and device approval challenge sources: `0020_device_registrations.sql`, `0021_device_approval_challenges.sql`.
- Encrypted memory integration: `0041_encrypted_memory_records.sql`, `0042_device_http_request_challenges.sql`, `0043_device_memory_key_envelopes.sql`.
- Recovery-envelope persistence is now staged as `0044_owner_memory_recovery_envelopes.sql`, after the Stage 2 encrypted-memory migrations `0041`–`0043`. Historical source prefix `0025` was deliberately not copied. The remaining key-rotation migration lineage `0026`–`0027` still requires full migration inventory/manifest reconciliation; do not transplant those historical filenames unchanged.
- OAuth migration #199 / prefix `0040` belongs to the integrations lineage and is not to be imported into Stage 2 merely to satisfy a migration sequence.

No source PRs have been closed, no source branches have been merged into the Stage 1 base, and no production migration has been applied. The Stage 2 branch contains the selected 48-file implementation change set, including backend recovery-envelope persistence only; do not describe recovery UI/restore as complete.

## Canonical dependency anchor

This branch is intentionally based on the exact Stage 1 candidate head:
- Stage 1 canonical base branch: `reconcile/jerry-owner-only-auth`.
- Final Stage 1 base commit: `cf0bbca95d491ed3168d1bf3354f7d7751a0db60` (includes #204 and dependent #206).
- PR #205 is retargeted to this final base branch and currently reports that base SHA.
- The original `217cbfca...` anchor and #204 candidate SHA `c7f5903...` are historical only; do not use them as current dependency anchors.

The current canonical Stage 2 branch ancestry is now clean: its merge base is the final Stage 1 commit, with zero commits behind the base. The implementation is file-level integration rather than a wholesale merge of PR #190. Continue to verify every later commit against this dependency anchor; do not force-update without an expected-head lease and verified tree.

## Scope of the one canonical Stage 2 PR

Consolidate owner isolation and owner-controlled security capabilities:
1. Owner-scoped device enrollment and registry; active/revoked state and owner approval.
2. Device-bound public-key registration and cryptographic approval proofs.
3. Single-use, expiring, method/path/body-bound device approval challenges; replay prevention and atomic consumption.
4. Android Keystore signing and native bridge, including Android 10/WebView compatibility.
5. Ciphertext-only encrypted memory records; no server-side plaintext memory fields or search.
6. Owner-controlled vault UI; local encryption/decryption and local-only search.
7. Explicit owner-controlled sharing/restoration only between already-approved devices.
8. Owner-authorized device revocation, including invalidation of access and future key sharing.
9. Owner-held recovery secret and encrypted recovery envelope; server stores envelope only, never recovery secret or plaintext key.
10. Recovery setup/restore, recent owner reauthentication, rate limits, no-store behavior, and fail-closed STOP enforcement.
11. Recovery conflict/storage-outage error distinction.
12. Client-side key rotation primitive and its explicit limitations; full-account rotation remains blocked until transactional/CAS persistence, envelope rotation, resumable checkpoints, STOP handling, and rollback are implemented.
13. Cross-platform HKDF known-answer vectors, tenant-isolation, replay, revocation, tamper, and Android regression tests.

## Source-to-canonical mapping

| Source | Capability / lineage | Required treatment |
|---|---|---|
| #9 | Device-bound encrypted memory key envelopes | Preserve; first source in the device/key chain. |
| #10 | Owner-scoped device enrollment registry | Preserve after #9. |
| #11 | Cryptographic device approval signing proofs | Preserve after #10. |
| #12 | Persisted single-use device approval challenges | Preserve after #11. |
| #13 | Earlier Android Keystore signing implementation | Superseded by #14; retain provenance, do not transplant duplicate implementation. |
| #14 | Expanded Android Keystore signing, native bridge and smoke coverage | Already merged into its feature lineage; preserve that exact implementation and revalidate exact-head CI/Android checks. |
| #15 | Ciphertext-only memory record format and authenticated API | Preserve capability, but use #190 as the STOP/migration-aware integration replacement; do not merge both implementations. |
| #16 | Owner-controlled encrypted-memory vault UI | Preserve; current source PR reports a merge conflict against #15. Reconcile against the selected #190 implementation, not by dropping UI behavior. |
| #17 | Owner-controlled key sharing and restore to approved devices | Preserve unique UI/native behavior; verify against canonical API and approved-device rules. |
| #18 | Owner-authorized device revocation | Preserve; verify revocation invalidates challenge/key access and cannot be bypassed by cached state. |
| #19 | Owner-held encrypted recovery primitive and native bridge | Merged in source lineage; preserve. |
| #20 | Encrypted recovery-envelope persistence and retrieval | Merged in source lineage; preserve; verify schema/API against Stage 1 migration chain. |
| #21 | Owner reauthentication, one-time secret display, backup acknowledgement and restore UI | Merged in source lineage; preserve. |
| #22 | Cross-platform HKDF-SHA256 known-answer vectors | Merged in source lineage; preserve. |
| #23 | Recovery tenant-isolation and immutability tests | Merged in source lineage; preserve. |
| #24 | Distinguish recovery conflicts from storage outages | Preserve; open source PR, currently mergeable on its own base. |
| #25 | Verified client-side memory-key rotation primitive | Preserve; open source PR currently reports mergeable=false. Do not claim full-account rotation. |
| #190 | STOP- and migration-aware ciphertext-only memory integration replacement for #15 | Preserve as the integration source, not as a second independent implementation. Resolve divergent history and migration manifest before transplant. |

Source PRs remain open unless already merged/closed in GitHub. No source PR is to be closed as superseded until its unique changes have been demonstrated in the canonical Stage 2 tree and its provenance recorded.

## Known blockers to resolve after Stage 1

### 1. Divergent integration lineage
PR #190 is based on `security/reconcile-stop-audit-migration-sequence-20261218`, not the Stage 1 branch. Its current head is `d198706c76468d044af8092faf30220b904c6505`. The earlier comparison against Stage 1 candidate #204 reported divergent history (25 ahead / 1,240 behind, merge base `80600d0cf6d1adf027254dac22a1801824121d86`). Do not merge or transplant the branch wholesale. Reconcile file-by-file or by narrowly selected commits against the final Stage 1 base.

### 2. Migration ordering
PR #190 introduces encrypted-memory migrations 0041–0043. Its audit notes that migration 0040 is introduced separately by PR #199 (OAuth state). Reconcile the final ordered migration manifest across Stages 1, 2 and 5. Check duplicate prefixes, missing manifest entries, SQL idempotency, rollback expectations, and fresh-database bootstrap. Never apply these migrations to production as part of PR preparation.

### 3. STOP and authenticated server boundary
The integrated memory and challenge endpoints must use the shared execution lease and fail closed when STOP is active. Owner Firebase authentication, active registered device, one-use signed challenge, body binding, owner-scoped queries, and transactional challenge consumption must all be enforced server-side. UI-only controls are not security boundaries.

### 4. Android security claims
PR #190's audit documents that P-256 ECDH private material is briefly software-resident and then encrypted under a non-exportable Android Keystore AES-GCM wrapping key; it is not hardware-backed ECDH. Preserve this limitation in security documentation and user-facing claims. Do not describe it as hardware-backed ECDH.

### 5. Key rotation completeness
PR #25 is only a local decrypt/re-encrypt primitive. Do not enable or advertise account-wide rotation until the complete server-side transactional migration, device-envelope updates, recovery-envelope updates, resumability, STOP integration, and rollback window are implemented and tested.

## Required validation before Stage 2 can leave draft

- [x] Final Stage 1 has merged; PR #205 targets `reconcile/jerry-owner-only-auth` at `cf0bbca95d491ed3168d1bf3354f7d7751a0db60`.
- [ ] Source-to-canonical file/blob/behavior matrix completed for every source PR above.
- [ ] All conflicts resolved without replacing later integrated code with stale source files.
- [ ] Migration manifest and fresh PostgreSQL bootstrap are coherent across Stages 1, 2 and 5. A concrete migration defect was found and corrected in `0042_device_http_request_challenges.sql`: its path CHECK now permits the signed device-revocation route as well as encrypted-memory and key-envelope routes; add/verify a regression test for this constraint.
- [ ] Backend unit/integration tests pass, including disposable PostgreSQL tenant isolation.
- [ ] Owner authentication, owner isolation, device approval, signature/body binding, replay and atomic challenge consumption tests pass.
- [ ] Revocation, recovery, rate-limit, immutable-envelope, conflict/outage, and STOP fail-closed tests pass.
- [ ] Android unit tests, lint, build and instrumentation pass on exact final head; Android 10/WebView 74 compatibility verified.
- [ ] Security documentation accurately states key custody and Android Keystore limitations.
- [ ] Independent security review completed; no fabricated approval or review.
- [ ] Only after all above: mark canonical Stage 2 PR ready for review/merge, then close only fully-preserved superseded source PRs with explicit mapping comments.

## Explicit non-actions

This preparation branch does not authorize production migrations, deployments, Firebase configuration changes, secret/credential rotation, paid resources, disabling Emergency STOP, or merging Stage 2 before Stage 1. No source PR is closed by this checkpoint.

## Canonical destination

One canonical Stage 2 PR: this branch, based on the Stage 1 canonical branch. No separate final integration PR unless a verified cross-stage change genuinely cannot be owned by its stage PR.


## Continuation checkpoint — 2026-12-19, exact head `273572fe386896b6eebeef1225ef464e177be6c1`

This section supersedes the stale 2026-12-18 checkpoint above where statements conflict. Earlier text is retained as historical audit context.

- Canonical PR #205 is still draft and unmerged; base remains final Stage 1 commit `cf0bbca95d491ed3168d1bf3354f7d7751a0db60`.
- Current PR tree contains 77 changed paths (GitHub changed-file listing); this replaces the earlier historical count of 48.
- Recovery UI and native restore bridge are integrated in `DeviceManagement.tsx`, mounted by `src/App.tsx` on the approvals/security surface. The UI includes offline-secret acknowledgement, owner reauthentication, replacement-device restore, UID/generation guards and transient secret/envelope/input clearing on owner change and teardown. This corrects the earlier statement that recovery UI was not integrated.
- The recovery server stores the encrypted envelope only. The offline secret is not sent to the API. Existing handler tests cover recent-auth checks, payload validation, immutable create-once conflict, storage outage, retrieval absence/unavailability and no-store responses. Existing native one-shot bridge tests cover terminal callback behavior; full Activity lifecycle instrumentation remains incomplete.
- Added `src/lib/ownerMemoryRecoveryResult.ts` and `src/lib/ownerMemoryRecoveryResult.test.ts`; `getOwnerMemoryRecoveryEnvelope` now uses the tested helper so only an `ApiError` with status 404 maps to `null`. Authentication errors, 503 and network errors propagate. The test is included in the package test command.
- Exact-head PostgreSQL schema/migration verification run `50483948161` completed successfully on this commit for PostgreSQL 16 and 17.
- Exact-head Jerry CI run `50483948212` was still running its backend container build at the last check. Exact-head Android Native Verification run `50483948215` was pending. Earlier cancelled Android run `50483458862` is not a pass.
- The component-level React setup/restore lifecycle test is still missing. Existing `ownerLifecycle.test.ts` tests the pure generation/UID predicate, not the rendered component or complete setup/restore interaction.
- The source-to-canonical matrix is not yet complete: this checkpoint does not certify every source PR's unique behavior/blob as preserved. Keep source PRs open. In particular, do not close historical source PRs or transplant PR #190 wholesale.
- The Stage 2 exact-head verification and consolidation gates remain open. No production migration, deployment, Firebase mutation, credential rotation, paid-resource action, or phone-data operation was performed.
- Owner authorization to merge when ready and the owner's confirmation of private independent expert review are recorded in PR discussion comment `7866558780`. This is owner-provided assurance, not a fabricated GitHub review event; no GitHub review event is asserted here.

### Remaining merge blockers

1. Exact-head Jerry CI completion, including release verification, tenant-isolation/revocation atomicity checks and backend build.
2. Exact-head Android debug build, unit tests, lint, candidate checksums and Android 10 emulator smoke test.
3. Component-level recovery setup/restore lifecycle coverage and any native Activity recreation/cancellation gaps.
4. Signed-device request proof integration at the actual authenticated server route boundary; existing client proof/parser tests and middleware harnesses are not a substitute.
5. Complete source-to-canonical behavior/blob matrix and migration inventory/bootstrap review, including historical key-rotation lineage `0026`–`0027`.
6. Final security documentation and exact-head review of auth/STOP/device-revocation interactions.

Do not mark this PR ready or merge until all blockers are closed and GitHub protections permit the merge.


### Additional source reconciliation — PR #190 migration manifest

A changed-path comparison at canonical head `e68678dc3271527f6e851f7af46f79c9b457a9b9` found 30 overlapping paths between #190 and #205. Four #190 paths were not in #205's changed-file list: the Android workflow, migration manifest, Android emulator smoke script and Vite config. The workflow, smoke script and Vite config already exist in the canonical branch/base; their absence from the PR diff does not mean they are missing.

The 193-line `drizzle/migration-manifest.json` is genuinely absent from the canonical branch. #190's version is not safe to transplant unchanged: its baseline is `ef3bd7f6d983c29bdc8fb372f3a877e878eec0ca`, its migration inventory ends at 0043, and its 0042 checksum is not evidence for the canonical patched 0042 file. A new manifest must be generated from the exact canonical migration files, include 0044, preserve the duplicate-prefix allowlist, and distinguish repository checksum provenance from proof of what any database historically executed. No production database was queried or changed for this finding.


### Canonical migration manifest implemented — 2026-12-19

At repository snapshot `d50326f306d44c3a93d1ec895a83106eda074196`, all 36 SQL migration files were enumerated and their exact file bytes hashed with SHA-256. The canonical branch now contains `drizzle/migration-manifest.json` with:
- all 36 migrations, including `0044_owner_memory_recovery_envelopes.sql`;
- the exact grandfathered duplicate-prefix groups `0012` and `0013`;
- repository-snapshot provenance for every digest;
- an explicit warning that repository checksums do not prove historical database execution.

Added `src/db/migrationManifest.test.ts` to compare the manifest inventory with the actual SQL directory, validate the duplicate-prefix policy, and recompute every SHA-256 digest from file bytes. The test is included in the package release test command.

The manifest baseline is intentionally the pre-manifest snapshot commit `d50326f306d44c3a93d1ec895a83106eda074196`; the SQL files did not change in the subsequent manifest/test commits. This is repository integrity evidence only. Production database migration history has not been inspected or altered.

Exact current implementation head after these changes: `d337133c2169c9b934ac0ae9db4746ba0ea4fb61`. Exact-head Jerry CI and PostgreSQL 16/17 checks are running; Android verification is pending. Do not treat these as passes until completed.


### Source PR behavior reconciliation — 2026-12-19

Compared source PRs #178, #180 and #203 with canonical head `02f132f011307a3943598be63a3f6d8a280dd3ee` using Git tree blob IDs and inspected the differing implementations.

- #178: canonical retains upload helper/tests and adds a sanitized cleanup-failure recovery signal. The source branch's separate API 29 script is superseded by the canonical `scripts/android-emulator-smoke.sh`, which has bounded ADB calls, Package Manager/storage stabilization, install retries and per-method instrumentation. The Android workflow already uses the canonical script.
- #180: canonical retains the same magic-byte/UTF-8 MIME consistency checks and tests, and explicitly documents that these are not full parsers or malware scanning.
- #203: canonical retains deletion helper/route/UI/tests and improves the source implementation by moving owner metadata lookup inside the shared execution lease and supporting retry after object deletion but metadata deletion failure.

These are behavior-preserving or stronger canonical replacements, not candidates for wholesale cherry-pick. The source PRs remain open; no source PR was closed or merged by this reconciliation.
