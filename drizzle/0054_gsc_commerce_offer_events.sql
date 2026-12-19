-- Append-only owner audit trail for Global Sales offer lifecycle decisions.
CREATE TABLE IF NOT EXISTS jerry_gsc_commerce_offer_events (
  event_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  offer_id text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('created','approved','paused','resumed')),
  actor_uid text NOT NULL,
  approval_reference text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_uid, offer_id)
    REFERENCES jerry_gsc_commerce_offers(owner_uid, offer_id)
);
CREATE INDEX IF NOT EXISTS jerry_gsc_commerce_offer_events_history_idx
  ON jerry_gsc_commerce_offer_events(owner_uid, offer_id, created_at DESC, event_id);
