# Phase 6.19 — Explainable research evidence metadata quality

## Purpose
Provide a deterministic, inspectable quality rubric for source-handling metadata so Jerry can explain why an evidence record is better or worse documented. This is a metadata-quality assessment only. It is not a probability of truth, semantic entailment, publisher trust guarantee, or replacement for claim verification.

## Rubric
The score is bounded from 0 to 100 and is the sum of six explicit components:

| Component | Maximum | Rule |
|---|---:|---|
| Retrieved-source manifest | 20 | Source URL is marked as retrieved |
| Verbatim quotation | 25 | Exact quotation validation is marked complete |
| Claim/quotation relevance | 20 | Relevance must be at least 0.5; points are rounded relevance × 20 |
| Publication recency | 15 | 15 points ≤30 days; 12 ≤90; 8 ≤180; 4 ≤365; otherwise 0 |
| Publisher identity | 10 | Server-owned publisher registry resolution is marked verified |
| Content integrity | 10 | Normalized content fingerprint is marked valid |

Bands: low (0–54), moderate (55–79), high (80–100).

Dates accept only strict calendar dates or timezone-qualified ISO timestamps. Missing, malformed, ambiguous, impossible, future-dated and over-one-year-old dates earn no recency points and produce a limitation where applicable. Source URLs must be credential-free HTTP(S).

## Safety and interpretation
- The score describes the quality of provenance and validation metadata supplied by the trusted server pipeline.
- It does not establish that a source is authentic, independent, unbiased, or semantically supports the claim.
- It does not prove publisher ownership, detect all syndicated copies, or validate the truth of source content.
- It must not modify `verifyResearchClaim`, promote an insufficient/conflicted claim, alter predictive direction, or grant any execution/financial authority.
- A high score can coexist with a false claim. Claim verification remains a separate evidence-assessment operation with its own independent-source and contradiction rules.
- All six component values and limitations are returned so the owner can inspect the basis of the score.

## Verification added
Unit tests cover deterministic scoring, each major limitation path, invalid/ambiguous/future dates, unsafe URLs, malformed metadata and the rule that missing retrieval/quotation validation cannot produce a high band. The test file is registered in the standard `npm test` script.

## Outstanding release verification
The repository's CI runner has previously failed before executing job steps. Do not describe these tests as passed until a workflow executes them successfully. Disposable-Postgres integration, Android build/unit/lint, Android 10 emulator acceptance and physical-device smoke testing remain separate release gates.
