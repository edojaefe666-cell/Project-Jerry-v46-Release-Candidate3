-- A provider settlement may be reconciled to exactly one independent bank transaction.
DROP INDEX IF EXISTS jerry_sponsorship_reconciliation_once_idx;
CREATE UNIQUE INDEX jerry_sponsorship_reconciliation_once_idx
  ON jerry_sponsorship_review_events
    (user_id, opportunity_id, (details_json->>'settlementEventId'))
  WHERE event_type = 'settlement_reconciled';
