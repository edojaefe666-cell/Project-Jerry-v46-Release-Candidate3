# Stage 4 — Recovery and Audit: canonical preparation register

Status: PREPARATION ONLY — waiting for the canonical Stage 3 branch.
Prepared: 2026-12-18
Repository: edojaefe666-cell/Project-Jerry-v46-Release-Candidate3

## Dependency boundary

This preparation branch is based on the current Stage 2 canonical head
`ee594def92d3d7fa87f794bce70230a092936c34` (PR #205 head). It is not a
merge-ready Stage 4 implementation and must not be merged into Stage 2.
When Stage 3 has a canonical branch and reviewed head, retarget/rebase this
Stage 4 branch onto that exact head before code integration and final CI.

No Stage 3 behavior is assumed here. Stage 4 must consume Stage 3's
canonical owner authorization, device/session trust and Emergency STOP
interfaces; it must not add a second STOP mechanism or weaken fail-closed
behavior.

## Intended Stage 4 scope

1. Owner-controlled encrypted backup creation, integrity verification,
   retention and restore/recovery.
2. Owner-controlled recovery envelopes and safe recovery conflict handling.
3. Memory key rotation with resumable checkpoints and verifiable snapshots.
4. Append-only, integrity-verifiable audit history for backup, restore,
   recovery, key lifecycle and high-impact operations.
5. Migration and legacy-data handling that never claims ciphertext-only
   storage while plaintext rows or plaintext backups remain.
6. Disposable PostgreSQL, crypto, authorization, STOP-interlock, rollback,
   Android and web verification.

## Source-to-canonical mapping (provisional)

### Candidate implementation sources — preserve and reconcile

| Source PR | Capability to preserve | Integration disposition |
| --- | --- | --- |
| #15 | Ciphertext-only encrypted memory records and server-side confidentiality boundary | Preserve unique record format, AAD binding, validation and tests; compare against #190 before selecting one implementation. |
| #16 | Owner-controlled encrypted memory vault UI | Preserve unique UI and owner flows; reconcile with the newer vault in #190 rather than duplicating components. |
| #17 | Owner-controlled encrypted-memory key sharing | Preserve approved-device/key-envelope semantics and tests; reconcile with device-authenticated flow in #190. |
| #24 | Distinguishes recovery conflicts from storage outages | Preserve conflict semantics and tests; verify behavior against current recovery API and error mapping. |
| #25 | Recovery envelopes, key-rotation checkpoints, snapshots and rotation primitive | Preserve all unique recovery/rotation tables, stores, APIs and tests. These capabilities are not fully represented by #190 merely because it has overlapping encrypted-memory files. |
| #190 | Integrated ciphertext-only memory, device-authenticated requests, per-device key envelopes and vault implementation; migration series #0041–#0043 | Use as a major integration candidate, not as an automatic winner. Reconcile its migrations and implementation with #15–#17 and #25. |

### Cross-stage security evidence — retain, do not silently absorb

| Source PR | Finding | Disposition |
| --- | --- | --- |
| #110 | Journal posting/reversal currently acquires the shared STOP lease on a different PoolClient/transaction from the journal mutation; same-transaction STOP fencing is therefore not established. | Preserve as a mandatory cross-stage blocker/evidence item. Do not mark fixed. Its sponsorship journal implementation is outside the core encrypted-backup feature scope unless Stage 3/Stage 4 integration explicitly requires it. |

### Separate sponsorship stream — preserve mapping, exclude from Stage 4 code scope

PRs #79, #80, #83, #84, #85, #86, #88, #89, #90, #91, #93 and #94 concern sponsorship/funding roadmap, persistence, migration and audit evidence. They must remain open and mapped to their appropriate sponsorship/funding canonical stage. Do not merge their descriptions or unrelated domain implementation into Stage 4 merely because their titles mention audit, security or migration.

## Verified technical facts and conflicts

- PR #190 defines encrypted-memory records in migrations #0041, device HTTP challenges in #0042, and per-device memory-key envelopes in #0043.
- PR #25 defines memory recovery envelopes in #0025, rotation checkpoints in #0026, and rotation snapshots plus snapshot records in #0027.
- PR #25's changes are not a subset of #190: the compared histories show the recovery/rotation tables and stores as distinct changes.
- PR #16 and #17 are dependent on the earlier encrypted-memory branch history; the history must be reconciled by capability and file, not by copying whole branch heads.
- PR #190 currently has no associated pull_request workflow runs for its head SHA in the inspected result. This is missing verification evidence, not a passing result.
- PR #25 had passing Jerry CI but a failed Android Native Verification workflow on its inspected head. The failing job must be identified and corrected/re-run after final integration.
- PR #110 is a source-level audit, not a production incident report and not a corrective implementation. Its same-transaction defect remains open until code and race/rollback tests prove closure.

## Migration reconciliation requirements

Do not choose migration numbering based only on a source branch's apparent latest sequence.
After Stage 3 base is fixed:

1. Read the exact migration ledger/manifest and current canonical schema.
2. Identify every existing migration prefix and dependency.
3. Assign unique, monotonic migration identities for all retained tables.
4. Update the migration manifest and schema snapshots consistently.
5. Verify clean bootstrap, upgrade from the immediately preceding schema, idempotent rerun behavior where supported, and rollback/failure behavior on disposable PostgreSQL.
6. Confirm no migration is skipped, duplicated, reordered unsafely, or applied to a production database.

No production database migration is authorized by this register.

## Required implementation and test gates before Stage 4 is reviewable

### Backup and restore
- Backup is encrypted before leaving the trusted owner device/process boundary.
- Keys are not stored beside ciphertext or exposed in logs, audit payloads or repository fixtures.
- Backup format/version, key version, owner binding and integrity digest are validated before restore.
- Tampering, truncation, wrong owner, wrong key, unsupported version and partial restore fail closed.
- Restore is staged/transactional or safely resumable; a failed restore cannot overwrite the only known-good data.
- Backup retention, deletion and restore authorization are explicit and auditable.
- Synthetic fixtures only; no real user backup is read or modified during CI.

### Recovery and key lifecycle
- Recovery envelope creation/use is owner-authorized and bound to owner + key version.
- No server-side plaintext key escrow is introduced.
- Conflicts are distinguished from storage outages; retries cannot silently overwrite newer state.
- Rotation is resumable, checkpointed, snapshot-verified and idempotent.
- Old-key retirement requires verified completion and explicit authorization.
- Revoked devices cannot obtain new envelopes; handling of previously retained keys is documented honestly.

### Audit and integrity
- Audit events are append-only and tamper-evident, with a documented canonical encoding/hash-chain or independently anchored checkpoint design.
- Events bind actor/device, owner, action, target, outcome, timestamp/sequence and approval reference as appropriate, without storing plaintext memory or secrets.
- Missing, reordered, duplicated or modified audit records are detected.
- Audit writes for high-impact mutations are transactionally coupled to those mutations.
- STOP engagement blocks backup restore, key lifecycle mutations and other protected writes while preserving existing encrypted data and audit evidence.
- Rollback resistance is not claimed unless an independent anchor exists.

### CI and review
- TypeScript lint/typecheck and complete relevant unit/integration tests pass.
- Disposable PostgreSQL migration/bootstrap, tenant-isolation, concurrency, rollback and audit-integrity tests pass.
- Android unit/instrumentation and bridge tests pass for any native changes.
- Security tests cover cross-owner access, replay, tamper, key mismatch, malformed inputs, STOP interlocks and fail-closed behavior.
- CI runs are attached to the final canonical Stage 4 head SHA; missing runs are not treated as success.
- Source-to-canonical capability matrix is checked against final changed files and tests.
- Independent review of cryptographic and authorization boundaries remains required; no governance approval or production readiness is implied.

## Explicitly not done / waiting on Stage 3

- No Stage 3 canonical branch was present in the open canonical PR list inspected on 2026-12-18; PR #204 and #205 were the current Stage 1 and Stage 2 canonical drafts.
- This branch has not yet been rebased onto Stage 3.
- The encrypted-memory/recovery/rotation source implementations have not yet been transplanted or reconciled into this branch.
- No final canonical Stage 4 PR has been opened.
- No source PR has been closed.
- No production DB, live backup, real owner data, paid resource or deployment has been touched.
- No cryptographic, audit-integrity, backup/restore, or STOP gate is claimed passed by this preparation document.

## Final source disposition rule

Keep every source PR open until the final Stage 4 diff, migration ledger, tests and source-to-canonical capability matrix prove that every unique implementation change is preserved. Only then may superseded source PRs be closed with a link to the canonical PR and an explicit disposition. Preserve source history and never close a source solely because its title or description overlaps.


## Capability gaps identified before Stage 3

The reviewed source set is not yet a complete Stage 4 implementation:

- **Encrypted backup/restore:** the inspected #190 implementation stores encrypted memory records and device key envelopes; #25 provides recovery envelopes and rotation snapshots. Neither inspected source proves a complete owner-controlled encrypted backup export/import, backup retention policy, staged restore, or verified recovery drill. Do not equate a rotation snapshot with a restorable backup.
- **Audit history:** #110 is a source audit of the journal/STOP transaction boundary. It is not an append-only audit-history implementation for backup, restore, recovery, key rotation and device actions.
- **Integrity anchoring:** #190's design explicitly notes that AES-GCM alone cannot detect rollback of an entire old database snapshot. A signed/independently anchored checkpoint and audit-chain verification remain to be implemented or located in another verified source.
- **Recovery completeness:** #25's recovery envelope schema is only one part of recovery. Owner authorization, recovery-factor lifecycle, recovery tests, conflict semantics, disaster recovery and safe restore behavior must all be evidenced.
- **Migration lineage:** the 0025–0027 versus 0041–0043 migration numbering conflict must be resolved against the exact post-Stage-3 migration ledger. No production migration is to be run.

Therefore, do not call Stage 4 feature-complete merely after transplanting #190 and #25. These gaps are explicit acceptance criteria for the canonical implementation.
