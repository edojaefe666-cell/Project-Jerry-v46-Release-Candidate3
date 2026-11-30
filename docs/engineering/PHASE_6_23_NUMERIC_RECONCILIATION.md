# Phase 6.23 — Scoped numeric evidence reconciliation

## Purpose
Extend conservative cross-source assertion review to numeric values without silently converting unlike units or treating every reporting difference as a factual contradiction.

## Implementation
- Adds an optional finite, bounded `numericValue` to structured assertions and requires its ordinary decimal token to appear in the exact quoted passage.
- Canonicalizes only explicitly listed, unambiguous unit spellings: percent / percentage / pct / %, percentage point / pp, and common USD spellings.
- Does not perform dimensional conversion, currency conversion, or infer equivalence between percent and percentage points.
- Compares values only when metric, canonical unit, reporting period, population, and distinct publisher host family match.
- Material numeric differences are surfaced as `value_disagreement_candidate`; opposing increase/decrease directions remain `contradiction_candidate`.
- Uses a small relative tolerance to avoid treating floating-point representation noise as a disagreement.
- Invalid, infinite, NaN, and excessively large numeric values are rejected.
- Numeric disagreement candidates remain unresolved and preserve the source-pair identifiers and explanatory reason.

## Boundaries
A model-supplied unit, direction, period, or population is not independently proven by quote presence. A supplied numeric value must match a decimal token in the quote, but this still does not prove that the quote semantically supports the assertion. The system does not parse numbers from prose, verify arithmetic, infer whether definitions or methodologies match, or decide whether a difference is material in the real-world domain. It does not convert units. A candidate is a review signal, not a factual verdict or probability. Full source context and methodology still require review.

## Verification
The dedicated reconciliation test covers opposing directions, matching numeric scopes with differing values, percent spelling aliases, percent-versus-percentage-point non-comparability, different periods, repeated quotations, fabricated URLs, invalid numeric values, and input bounds. Repository CI and full release verification remain required before acceptance.
