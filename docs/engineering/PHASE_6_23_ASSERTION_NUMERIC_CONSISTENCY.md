# Phase 6.23 — Numeric assertion and unit consistency

## Purpose
Extend cross-source contradiction triage to compare explicitly reported numeric values without silently treating unlike units as equivalent.

## Implementation
- Assertions may include a finite, bounded `numericValue` only when the exact source quotation contains that ordinary decimal token. Grouped thousands, date-like hyphenated tokens, and scientific notation are rejected rather than partially parsed.
- Numeric comparisons require matching declared metric, canonical unit, reporting period, and population, plus distinct publisher host families.
- Numeric differences are surfaced as `value_disagreement_candidate`; opposing increase/decrease directions are surfaced as `contradiction_candidate`.
- Unit spelling aliases are deliberately narrow: percent / percentage / pct / %, percentage point(s) / pp, and USD / US dollar(s).
- The declared unit must also appear in the quoted passage. Obvious mismatches (for example, a USD assertion supported only by a percent quotation) are rejected.
- Percentage and percentage-point units remain distinct. No currency, scale, time-period, population, or other dimensional conversion is inferred.
- A material-difference tolerance avoids flagging floating-point noise; it is a comparison threshold, not a statistical significance test.

## Boundaries
Metric, period, population, direction, and numeric annotations remain model-proposed structured labels. Exact quotation presence and unit-token matching do not prove semantic entailment, source authenticity, methodology, or that the quote supports the full assertion. Numeric disagreement is a human-review candidate, not a factual verdict. No pair is automatically resolved and no probabilities or guarantees are generated.

## Regression coverage
- Same-scope opposing directions.
- Different periods and different units remain non-comparable.
- Numeric disagreement across distinct publisher host families.
- Unsupported numeric values, non-finite values, grouped-number truncation (for example, reading `12` from `12,000`), date-component extraction (for example, reading `11` from `2026-11-30`), and ambiguous numeric tokens are rejected.
- A declared unit absent from the exact quote is rejected.
- Repeated quotations and forged source URLs remain rejected.

## Verification status
The test suite is registered in the package test command. GitHub Actions must complete successfully before this stage is release-accepted. No local execution, Android build, database integration run, emulator acceptance, production deployment, or live provider connectivity is claimed here.
