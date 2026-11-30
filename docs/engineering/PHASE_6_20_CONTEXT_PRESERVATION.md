# Phase 6.20 — Preserve source context and flag nearby caveats

## Implemented
- Every accepted evidence quotation is matched against the exact retrieved extract.
- When a quotation occurs exactly once, Jerry stores up to 400 characters immediately before and after it, along with the exact source URL and quotation.
- If the same quotation occurs more than once in a source extract, context is treated as ambiguous and is not attached to that evidence record.
- Context is retained only for sources that survive the deterministic current-evidence assessment as supporting or contradicting sources.
- Context is included in the research-memory identity digest and persisted with the owner-searchable research review.
- A bounded heuristic scans surrounding text for four review cues: nearby negation, qualification, uncertainty, and exception/contrast language.

## Interpretation and safeguards
- Context is preserved as source text, not as a new independent source or additional corroboration vote.
- Cue flags are prompts for human review, not semantic conclusions. They may produce false positives and cannot resolve complex scope, causality, sarcasm, or omitted material outside the retrieved extract.
- A cue does not automatically reverse a model annotation or change the deterministic claim assessment. Conflicts still require the existing evidence assessment rules and owner review.
- Context is limited to 400 characters on either side and only accepted for exact, uniquely occurring quotations. No full-page content is duplicated into each claim record.
- Contextual text does not authorize actions, spending, task dispatch, or changes to financial permissions.

## Tests added
- Assert exact context boundaries and bounded lengths.
- Verify nearby caveat/negation/qualification/contrast flags.
- Verify repeated quotations do not receive ambiguous context.
- Existing research review tests continue to cover source attribution, fabricated quotes, relevance, polarity, syndication deduplication and insufficient evidence.

## Verification status
The test is registered through the existing research review test entry in the standard test command. Do not claim it passed until GitHub Actions executes the job steps successfully. Android build, database integration, Android 10 emulator acceptance and physical-device smoke tests remain separate outstanding release gates.
