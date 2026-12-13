# Phase 6.26 — Evidence coverage trends across research refreshes

## Behavior
Each append-only refresh comparison now includes previous and current coverage snapshots and numeric deltas for:
- Retrieved source count.
- Distinct publisher hostnames recorded in the source manifest.
- Sources with and without publication-date metadata.
- Search providers attempted and successful.
- Stored claim assessment and confidence-band counts.

This is a deterministic summary of two persisted research reviews. It helps Jerry notice changes in retrieval breadth, publisher-domain coverage, date metadata, provider reachability, and review-label distribution.

## Interpretation limits
- Distinct hostnames are not proof of independent ownership, editorial independence, or independent corroboration.
- Search providers are retrieval paths; two providers returning the same publisher do not create two independent publishers.
- Assessment and confidence counts summarize stored model-assisted labels. They are not probabilities, verified truth, or guarantees.
- Publication-date counts describe stored metadata and do not independently authenticate dates.
- Coverage growth alone is not evidence quality improvement. Source relevance, freshness, quote validity, context, and contradictions still require separate review.

## Verification
A regression test compares two snapshots with unchanged publisher-domain coverage and increased provider success, asserting that provider growth is not reported as publisher-domain growth. Full CI, integration tests, Android build/lint, Android 10 emulator acceptance, and physical-device verification remain release gates.
