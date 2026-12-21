-- Permit only the trusted server-side adapter path to append fulfilment verification events.
-- Generic owner review routes must never expose this event type.
ALTER TABLE jerry_sponsorship_review_events
  DROP CONSTRAINT IF EXISTS jerry_sponsorship_review_events_event_type_check;
ALTER TABLE jerry_sponsorship_review_events
  ADD CONSTRAINT jerry_sponsorship_review_events_event_type_check
  CHECK (event_type IN (
    'source_checked','eligibility_reviewed','fit_scored','proposal_drafted',
    'owner_approved','owner_rejected','submission_authorized','submitted',
    'award_verified','funds_received','fulfilment_verified'
  ));

-- One immutable fulfilment event per owner/opportunity/evidence fingerprint,
-- including concurrent retries.
CREATE UNIQUE INDEX IF NOT EXISTS jerry_sponsorship_fulfilment_evidence_once_idx
  ON jerry_sponsorship_review_events
    (user_id, opportunity_id, (details_json->'fulfilmentEvidence'->>'fulfilmentFingerprintSha256'))
  WHERE event_type = 'fulfilment_verified';
