# Phase 6.29 — Opportunity Radar evidence memory

## Change
Opportunity Radar's authenticated scan endpoint now writes a searchable evidence-memory record for each alert after the alert is persisted to the authenticated owner's workspace.

The new `buildOpportunityAlertEvidenceEntries` adapter preserves:
- alert identity, topic, title and opportunity type;
- the existing summary, profitability analysis and risk analysis;
- capital estimate and capital-fit label as estimates/context;
- source-supported observations and explicit assumptions;
- exact HTTPS source references and their supplied publication dates;
- the existing `source_referenced_model_analysis_not_independently_verified` evidence status.

Memory IDs are deterministic hashes of the persisted alert ID. Repeated writes for the same owner and alert therefore use the same memory identity and do not create a second history item.

## Evidence and authority boundaries
- The adapter does not infer direction, strength, confidence, probability, truth, or realized profitability.
- Retrieved references preserve provenance only; they do not independently establish source authenticity or semantic support.
- Model-generated analysis and estimates remain explicitly unverified.
- The records are stored in the owner's `knowledge_experience` memory area through the existing owner-scoped memory store.
- No investment, spending, borrowing, outreach, execution, or external action is authorized.
- The endpoint checks cancellation/emergency-stop state before memory persistence and again before delivery.

## Consistency limitation
The owner workspace alert write and the memory write use existing persistence boundaries and are not one cross-store database transaction. If memory persistence fails after the workspace update, the endpoint returns an unavailable response and explicitly reports that workspace alerts may already have been saved. A later retry uses deterministic memory IDs. A future hardening stage should consider a transactional outbox if atomic cross-store delivery is required.

## Verification
Added unit coverage for provenance preservation, omission of invented scores, deterministic identity, unsafe/missing sources, duplicate IDs and batch bounds. The test is registered in the standard `npm test` command.

This change has not been independently executed in the current environment. CI, TypeScript lint, backend build, database integration, Android build/lint and Android 10 acceptance remain unverified. No provider credentials, paid service, migration, deployment, merge or live external action was added.
