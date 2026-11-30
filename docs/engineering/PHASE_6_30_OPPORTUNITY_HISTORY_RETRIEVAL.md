# Phase 6.30 — Owner-scoped Opportunity Radar history retrieval

## Implemented
- Added `parseOpportunityAlertEvidenceEntry`, a bounded parser that accepts only memory records in `knowledge_experience` carrying the Opportunity Radar evidence tags and record discriminator.
- The parser rejects malformed JSON, oversized records, invalid alert identities, unsupported opportunity kinds, unsafe source URLs, malformed metadata, and out-of-bound text fields.
- Added authenticated read-only `GET /api/jerry/opportunities/history?limit=50`. It searches only the authenticated owner's existing `knowledge_experience` memory using the existing owner-scoped memory store, then returns validated Opportunity Radar evidence records.
- The endpoint accepts a limit from 1–100, returns no-store headers, marks whether the bounded 1,000-entry scan may be truncated, and explicitly reports that source authenticity is not verified, signal scores are not inferred, and no external actions were performed.
- No new table, migration, provider, credential, paid service, or external action was introduced.

## Evidence gap correction
The OpportunityAlert type allows `sourceReferences` to be absent. Previously the evidence adapter rejected such alerts, which could leave the workspace alert saved while causing the evidence-memory stage to fail. The adapter now records an alert with an empty source manifest and an explicit `no_retrieved_source_references` status and limitation. It does not represent that alert as corroborated. Present source references must still be safe HTTPS URLs.

## Safety and limitations
- Owner identity comes exclusively from authenticated middleware; no owner ID is accepted from query/body input. Memory IDs are derived from both the authenticated owner UID and alert ID, preventing cross-owner collisions.
- Search and parsing are read-only. The route does not call providers or change task/financial authority.
- A 1,000-entry scan ceiling is deliberate. If the search reaches the ceiling, `historyMayBeTruncated` is true rather than claiming a complete history.
- Evidence records preserve retrieved references and model analysis but do not establish source authenticity, semantic entailment, truth, profitability, or calibrated opportunity scores.
- The earlier separate workspace-write and memory-write boundary remains non-atomic; deterministic memory IDs support retry, but an outbox would be needed for atomic cross-store delivery.

## Tests and verification
Added parser tests for provenance, missing sources, deterministic identity, duplicate IDs, malformed records, unsafe URLs and bounds; registered them in the standard test command. These tests have not been independently executed in this environment. Backend CI, lint/build, database integration, Android build/lint, Android 10 emulator acceptance and physical-device smoke test remain outstanding.
