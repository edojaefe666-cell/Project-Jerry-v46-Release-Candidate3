# Phase 6.25 — Stable cross-refresh conflict identity

## Purpose
Keep the same unresolved research conflict recognizable when model-generated assertion IDs are regenerated during a later research refresh.

## Implementation
- Each assertion-pair comparison receives a SHA-256 identity fingerprint derived from normalized metric, canonical declared unit, reporting period, population, and the sorted pair of canonical source URLs (URL fragments removed).
- The claim's normalized text remains part of the refresh comparison key.
- The fingerprint is persisted with research memory comparison metadata and carried into refresh-history records.
- When the source pair and declared scope remain the same, a refreshed candidate can be recognized as recurring even if its model-generated assertion IDs changed.
- Legacy records without fingerprints continue to use the prior sorted assertion-ID pair as a fallback.
- Malformed persisted fingerprints are rejected during refresh parsing.

## Regression coverage
- Fingerprint remains stable when assertion IDs are regenerated but source pair and declared scope are unchanged.
- Fingerprint is retained in the research memory snapshot.
- Refresh comparison classifies a regenerated-ID candidate as `recurring_candidate`, not as separate new and missing conflicts.

## Boundaries
This identity is a lineage key, not proof that two assertions are semantically identical or that the underlying sources remain independent. It depends on stable source URLs and declared dimensions; changed URLs, scope labels, or claim wording can still break matching. A recurring candidate remains unresolved and is never automatically cleared.

## Verification
Tests are registered in the standard package test command. GitHub Actions was retried after runner-start failures, but current results must be inspected before claiming verification. No production deployment or live external action is authorized.
