-- Allow immutable records from the dedicated trusted executed-agreement verifier.
ALTER TABLE jerry_sponsorship_review_events
  DROP CONSTRAINT IF EXISTS jerry_sponsorship_review_events_event_type_check;
ALTER TABLE jerry_sponsorship_review_events
  ADD CONSTRAINT jerry_sponsorship_review_events_event_type_check
  CHECK (event_type IN (
    'source_checked','eligibility_reviewed','fit_scored','proposal_drafted',
    'owner_approved','owner_rejected','submission_authorized','submitted',
    'award_verified','funds_received','fulfilment_verified','agreement_verified'
  ));

CREATE UNIQUE INDEX IF NOT EXISTS jerry_sponsorship_agreement_evidence_once_idx
  ON jerry_sponsorship_review_events
    (user_id, opportunity_id, (details_json->'agreementEvidence'->>'agreementFingerprintSha256'))
  WHERE event_type = 'agreement_verified';
