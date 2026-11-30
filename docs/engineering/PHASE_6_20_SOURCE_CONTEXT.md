# Phase 6.20 — Preserve source context around research evidence

## Implemented behavior
- Research review now stores a bounded verbatim context window around each accepted evidence quotation.
- Each context record contains the exact source URL, exact quotation, up to 300 characters immediately before it, and up to 300 characters immediately after it.
- Context is taken from the exact retrieved source extract, not model-generated paraphrase.
- Exact quotation occurrences must be unique within the retrieved extract. If the same quotation appears more than once, the pipeline excludes that annotation rather than guessing which occurrence was intended.
- Context records travel with the corresponding claim assessment and are included in the research-memory claim serialization.

## Safety boundary
- Context preservation helps an owner inspect qualifications, caveats and nearby disagreement; it does not automatically understand or resolve them.
- It does not establish semantic entailment, factual truth, source authenticity or publisher independence.
- Existing quote-presence, lexical relevance, polarity, freshness, duplicate-content and independent-publisher checks remain in force.
- Context windows are bounded to 600 characters per accepted evidence record (plus the quotation itself). The existing limits of 50 candidate claims, 20 annotations per claim, five retrieved sources and 1,000-character quotations bound the maximum output.
- Repeated-quote ambiguity is fail-closed and may reduce evidence coverage; the owner can inspect the source itself.

## Tests and release verification
- Added regression coverage that verifies preceding and following context is preserved verbatim.
- Added a repeated-quotation test confirming ambiguous occurrences are excluded and cannot corroborate a claim.
- Existing research review test is already part of the standard package test command.
- GitHub Actions runner-start failures have prevented reliable execution in recent runs. Do not claim tests pass until a run executes its steps successfully.
- Database, Android build/unit/lint, Android 10 emulator acceptance and physical-device smoke testing remain outstanding release gates.
