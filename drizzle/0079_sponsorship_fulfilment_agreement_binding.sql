-- Bind fulfilment-event idempotency to the exact executed agreement fingerprint.
DROP INDEX IF EXISTS jerry_sponsorship_fulfilment_evidence_once_idx;
CREATE UNIQUE INDEX jerry_sponsorship_fulfilment_evidence_once_idx
  ON jerry_sponsorship_review_events
    (user_id, opportunity_id,
     (details_json->>'agreementFingerprintSha256'),
     (details_json->'fulfilmentEvidence'->>'fulfilmentFingerprintSha256'))
  WHERE event_type = 'fulfilment_verified';
