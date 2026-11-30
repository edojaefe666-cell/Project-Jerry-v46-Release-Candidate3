# Phase 6.32 — Opportunity Radar refresh and owner dashboard integration

## Stable opportunity identity

Opportunity Radar now derives a stable, owner-scoped alert identity from the normalized opportunity kind, topic, and title. Changes to the evidence or narrative do not change the alert identity. Each materially changed observation continues to receive a separate content-sensitive memory ID, preserving immutable snapshots while allowing successive scans to be compared.

Legacy snapshots created with random alert IDs are grouped by normalized kind/topic/title when reading history and when comparing a new scan. This provides a compatibility bridge without changing existing stored records.

## Research refresh integration

The authenticated Opportunity Radar scan path now:
- retrieves the owner's prior evidence-memory snapshots;
- builds the current scan's immutable evidence records;
- compares each current observation with the most recent matching prior snapshot;
- includes the resulting evidence-lineage records in the scan response;
- reports whether lineage retrieval was unavailable or may be truncated at the 1,000-record search ceiling; and
- preserves the records in the existing owner-scoped memory store.

If history retrieval fails, the scan response explicitly reports that lineage was unavailable rather than inventing a comparison. The existing history endpoint also groups stable and legacy snapshots and returns chronological evidence changes.

## Owner-facing dashboard

The Android/web Overview Hub now loads `GET /api/jerry/opportunities/history?limit=50` using the authenticated API client. It displays saved observation count, compared refresh count, recent source additions/removals, narrative/assumption/evidence-status changes, and a partial-history warning when the 1,000-record retrieval ceiling is reached. The owner can refresh the history panel manually and page through observations with the existing stable owner-memory cursor. Lineage comparisons are calculated over a separate bounded 1,000-record window and ordered newest-first; the response discloses when that comparison window is full.

The panel is read-only. It does not authorize task execution, spending, investment, outreach, borrowing, or any external action.

## Interpretation limits

- Stable title/topic identity is a practical matching key, not a guarantee that a real-world business is the same entity. Materially renamed opportunities may form a new identity; identical titles in one topic may be grouped.
- Legacy matching uses normalized kind/topic/title and does not rewrite historical IDs.
- Source additions/removals are snapshot differences, not proof of source authenticity, editorial independence, validity, or truth.
- Narrative comparisons detect text changes, not semantic meaning.
- No signal direction, strength, confidence, probability, or profitability is inferred.
- Missing opportunities are not labelled resolved.
- Observation history is cursor-paginated using the existing descending (createdAt, id) memory cursor. Longitudinal lineage remains bounded to the newest 1,000 matching records; deeper lineage pagination is future work.

## Verification status

Added regression tests for stable identity normalization, owner/topic separation, legacy snapshot matching, source additions, changed analysis, and missing-opportunity non-resolution. Tests are committed but have not yet been executed successfully. Backend CI, Android build/unit/lint, Android 10 emulator acceptance, and physical-device smoke testing remain outstanding.
