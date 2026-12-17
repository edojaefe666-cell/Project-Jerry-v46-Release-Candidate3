# Phase 6.24.1 — Bounded unresolved-conflict lineage

## Purpose
Protect cross-refresh research comparison from oversized or adversarial conflict metadata while retaining unresolved historical candidates.

## Implementation
- Each claim is limited to 495 stored conflict-pair candidates, matching the existing per-claim memory serialization bound.
- Each research snapshot is limited to 1,000 conflict candidates across all claims.
- Oversized histories are rejected before pair matching and report construction; the comparison does not silently truncate conflicts.
- With these limits, a two-snapshot comparison emits at most 2,000 conflict-change records.
- Existing lineage semantics remain unchanged: recurring candidates remain unresolved, and a candidate absent from the refreshed review is reported as `not_observed_in_refresh`, never as resolved.

## Regression coverage
- Rejects 496 conflict candidates attached to one claim.
- Rejects 1,200 candidates spread across three claims.
- Existing tests continue to cover recurring candidates, new candidates, and prior candidates not observed in a refresh.

## Boundaries
These are application-level bounds on parsed review metadata, not a substitute for database row, request-body, or total memory-storage limits. The comparison does not prove source authenticity or claim truth.

## Verification
Tests are registered in the package test command. Current GitHub Actions status is not a pass; no local test run or release acceptance is claimed.
