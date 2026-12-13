# Phase 6.27 — Fail-closed reconciliation memory bounds

## Purpose
Ensure research conflict metadata is not silently truncated or internally inconsistent when written to persistent memory.

## Implementation
- Research memory now rejects more than 100 assertion IDs across accepted and rejected partitions.
- Accepted/rejected IDs must be valid, unique, and disjoint.
- More than 495 pair comparisons per claim is rejected rather than truncated.
- Every comparison must have valid distinct assertion IDs, an allowlisted status, a bounded reason, and an optional well-formed SHA-256 identity fingerprint.
- The stored unresolved count must exactly equal the number of unresolved comparison statuses (contradiction, numeric disagreement, or not comparable).
- The serializer no longer filters malformed comparison entries or slices oversized comparison arrays; it persists the validated complete set.

## Regression coverage
- Rejects 496 comparisons.
- Rejects duplicate assertion IDs.
- Rejects overlapping accepted/rejected partitions.
- Rejects unresolved-count disagreement.
- Preserves the existing numeric disagreement and stable identity persistence tests.

## Why this matters
The refresh parser already rejected oversized persisted histories, but the memory writer previously sliced comparison arrays to 495. That could have hidden overflow before the parser saw it. This stage closes that silent-truncation gap at the write boundary.

## Verification
Tests are registered in the package test command. No successful CI, local test, Android build, emulator acceptance, or production deployment is claimed until verified.
