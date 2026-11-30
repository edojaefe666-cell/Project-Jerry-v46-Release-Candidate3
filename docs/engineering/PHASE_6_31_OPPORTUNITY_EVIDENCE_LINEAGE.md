# Phase 6.31 — Opportunity Radar evidence lineage

## Connected behavior

The owner-scoped Opportunity Radar history now compares successive persisted evidence snapshots for the same alert. The authenticated `GET /api/jerry/opportunities/history` response includes an `evidenceLineage` collection alongside the source records.

Each snapshot has an owner-bound, content-sensitive memory identity. Replaying identical content is idempotent; materially changed evidence or analysis creates a new memory record rather than overwriting the earlier observation. This preserves a longitudinal record in the existing owner-scoped memory store.

Lineage compares only observable record changes:
- source URLs added or removed from a later refresh;
- source-supported observation text changes;
- assumption text changes;
- analysis text changes; and
- evidence-status changes.

A missing alert is classified as `not_observed_in_refresh`; it is never marked resolved, ended, or disproved. An unchanged later snapshot is labelled `snapshot_refreshed`.

## Safety and interpretation limits

This is evidence-history bookkeeping, not market prediction or investment advice. It does not infer signal direction, strength, confidence, probabilities, profitability, or truth from narrative alert content. URL changes do not prove source authenticity, editorial independence, validity, or semantic support. Narrative comparisons detect text changes, not meaning. The existing numeric opportunity-signal trend engine remains separate and may only receive genuinely reviewed structured signals with explicit provenance.

History remains owner-scoped and read-only. No dispatch, outreach, investment, borrowing, spending, provider activation, paid service, migration, or deployment is enabled.

## Verification status

Unit tests were added for immutable snapshot identity, source additions, analysis changes, and non-resolution of missing alerts. They are committed but have not yet been executed successfully in the current environment. CI, Android build/unit/lint, Android 10 emulator acceptance, and physical-device smoke testing remain outstanding.
