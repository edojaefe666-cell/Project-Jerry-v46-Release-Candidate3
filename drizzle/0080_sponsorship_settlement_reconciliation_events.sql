-- Add immutable bank-feed reconciliation events with replay and transaction reuse protection.
ALTER TABLE jerry_sponsorship_review_events
  DROP CONSTRAINT IF EXISTS jerry_sponsorship_review_events_event_type_check;
ALTER TABLE jerry_sponsorship_review_events
  ADD CONSTRAINT jerry_sponsorship_review_events_event_type_check
  CHECK (event_type IN (
    'source_checked','eligibility_reviewed','fit_scored','proposal_drafted',
    'owner_approved','owner_rejected','submission_authorized','submitted',
    'award_verified','funds_received','fulfilment_verified','agreement_verified',
    'settlement_reconciled'
  ));

CREATE UNIQUE INDEX IF NOT EXISTS jerry_sponsorship_reconciliation_once_idx
  ON jerry_sponsorship_review_events
    (user_id, opportunity_id,
     (details_json->>'settlementEventId'),
     (details_json->>'evidenceFingerprintSha256'))
  WHERE event_type = 'settlement_reconciled';

CREATE UNIQUE INDEX IF NOT EXISTS jerry_sponsorship_bank_transaction_once_idx
  ON jerry_sponsorship_review_events
    (user_id,
     (details_json->>'bankAccountRef'),
     (details_json->'bankEvidence'->>'transactionReference'))
  WHERE event_type = 'settlement_reconciled';
