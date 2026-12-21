-- Distinguish caller-provided evidence from server-persisted evidence snapshots.
-- Neither status authorizes journal posting; all snapshots remain immutable.
ALTER TABLE jerry_sponsorship_revenue_recognition_reviews
  DROP CONSTRAINT IF EXISTS jerry_sponsorship_revenue_recognition_reviews_evidence_trust_status_check;
ALTER TABLE jerry_sponsorship_revenue_recognition_reviews
  ADD CONSTRAINT jerry_sponsorship_revenue_recognition_reviews_evidence_trust_status_check
  CHECK (evidence_trust_status IN (
    'caller_supplied_unverified',
    'persisted_server_verified',
    'persisted_server_records_unreconciled'
  ));
