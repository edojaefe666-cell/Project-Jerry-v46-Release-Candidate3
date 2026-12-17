# Phase 6.27 — Longitudinal opportunity-signal learning

## Scope
Adds deterministic comparison of two immutable, owner-scoped opportunity-signal snapshots. Stable signal IDs allow the comparison to distinguish new, recurring, strengthened, weakened, direction-changed, and not-observed signals over time.

## Safety and evidence rules
- Both snapshots must have the same owner scope and normalized topic.
- Each signal is bounded and must carry dated observations, a direction, a strength in the 0–1 range, confidence metadata, limiting factors, and 1–10 credential-free HTTP(S) source URLs.
- Source URLs and limiting factors are preserved in the resulting append-only knowledge-memory entry.
- A signal missing from a refresh is recorded as `not_observed_in_refresh`; it is never declared resolved or ended.
- Strength and confidence are descriptive input metadata, not calibrated probabilities, truth scores, or guarantees.
- URLs preserve provenance only. They do not establish source authenticity, semantic entailment, publisher independence, or factual correctness.
- Stable signal identity depends on upstream reuse of the same `signalId`. A changed ID can appear as a new signal plus an unobserved prior signal.

## Persistence boundary
`buildOpportunitySignalTrend` returns a deterministic `MemoryEntry` in the Knowledge & Experience area. The caller must persist that entry through the existing authenticated owner-scoped memory service. This pure comparison module does not write to a database, retrieve snapshots, or bypass owner authorization.

## Verification
Regression tests cover all six trend states, provenance retention, missing-is-not-resolved semantics, owner-scope isolation, topic mismatch, duplicate identities, unsafe URLs, and invalid strength bounds.
