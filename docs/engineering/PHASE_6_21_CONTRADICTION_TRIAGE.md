# Phase 6.21 — Conservative cross-source contradiction triage

## Purpose
Compare structured research assertions across retrieved sources without confusing differences in scope with contradictions.

## Implementation
- Adds `reconcileResearchAssertions`, a bounded deterministic comparison utility.
- Accepts only assertions whose source URL exists in the supplied retrieved-source manifest and whose 12–1,000 character quotation occurs exactly once in that source.
- Compares assertions only when declared metric, unit, period, and population match.
- Opposing increase/decrease directions from distinct publisher host families are surfaced as `contradiction_candidate`.
- Different metric/unit/period/population or same publisher host family is `not_comparable`, not a contradiction.
- Repeated quotations, forged URLs, malformed assertions, and duplicate IDs are rejected.
- No pair is automatically resolved; original source context remains necessary.

## Boundaries
The structured dimensions and directions are proposed annotations, not independently proven facts. Exact quote presence does not establish semantic entailment. This stage does not extract numeric values, normalize conversions, decide whether populations are equivalent, or infer time-window equivalence. A contradiction candidate is a review queue signal, not a factual verdict, probability, or guarantee.

## Verification
A dedicated test covers matching-scope opposing directions, timeframe mismatch, repeated-quote rejection, forged source rejection, and bounds. CI and full repository verification must still execute successfully before this stage is release-accepted.
