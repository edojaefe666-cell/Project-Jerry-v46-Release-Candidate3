# Phase 6.28 — Fail-closed persisted conflict parsing

## Purpose
Prevent malformed conflict records in an existing research snapshot from being silently ignored during a later refresh comparison.

## Implementation
- Persisted comparison objects must be valid objects.
- Conflict candidates require an allowlisted unresolved status, distinct valid assertion IDs, a valid optional SHA-256 identity fingerprint, and a non-empty reason no longer than 500 characters.
- Malformed conflict records now reject the entire snapshot comparison instead of being silently omitted.
- Valid `directionally_consistent` and `not_comparable` comparison records are not classified as contradiction/value-disagreement lineage candidates by this refresh-history view.
- Existing per-claim and per-review comparison limits remain enforced.

## Regression coverage
- A persisted candidate with a malformed assertion ID causes refresh comparison to fail closed.
- Existing recurring, new, unobserved, fingerprint continuity, and bounded-history tests remain in the test suite.

## Boundaries
This validates the structure and integrity constraints of stored metadata, not source authenticity, semantic entailment, or claim truth. A malformed snapshot must be repaired or replaced through a separately audited owner-controlled process; this code does not rewrite historical memory.

## Verification
Tests are registered in the standard package test command. CI and Android release checks remain outstanding until successful workflow results are available.
