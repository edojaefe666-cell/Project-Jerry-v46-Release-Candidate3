-- One-time buyer access to an owner-approved GSC order. The bearer token is never stored.
CREATE TABLE IF NOT EXISTS jerry_gsc_buyer_checkout_tokens (
  token_digest char(64) PRIMARY KEY CHECK (token_digest ~ '^[a-f0-9]{64}$'),
  owner_uid text NOT NULL,
  order_id text NOT NULL,
  status text NOT NULL DEFAULT 'issued'
    CHECK (status IN ('issued','initializing','checkout_ready','needs_review','revoked')),
  expires_at timestamptz NOT NULL,
  payment_order_id text,
  issued_by_uid text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jerry_gsc_buyer_checkout_owner_order_fk
    FOREIGN KEY (owner_uid,order_id)
    REFERENCES jerry_gsc_commerce_orders(owner_uid,order_id)
    ON DELETE RESTRICT,
  CONSTRAINT jerry_gsc_buyer_checkout_issuer_check
    CHECK (length(btrim(issued_by_uid)) BETWEEN 1 AND 256),
  CONSTRAINT jerry_gsc_buyer_checkout_payment_id_check
    CHECK (payment_order_id IS NULL OR length(btrim(payment_order_id)) BETWEEN 1 AND 128),
  CONSTRAINT jerry_gsc_buyer_checkout_ready_check
    CHECK (status <> 'checkout_ready' OR payment_order_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS jerry_gsc_buyer_checkout_one_active_order_uq
  ON jerry_gsc_buyer_checkout_tokens(owner_uid,order_id)
  WHERE status IN ('issued','initializing','checkout_ready','needs_review');

CREATE INDEX IF NOT EXISTS jerry_gsc_buyer_checkout_expiry_idx
  ON jerry_gsc_buyer_checkout_tokens(expires_at)
  WHERE status='issued';

CREATE TABLE IF NOT EXISTS jerry_gsc_buyer_checkout_token_events (
  event_id text PRIMARY KEY,
  token_digest char(64) NOT NULL REFERENCES jerry_gsc_buyer_checkout_tokens(token_digest) ON DELETE RESTRICT,
  owner_uid text NOT NULL,
  order_id text NOT NULL,
  actor_uid text NOT NULL,
  event_type text NOT NULL
    CHECK (event_type IN ('issued','revoked','checkout_claimed','checkout_ready','needs_review')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_uid,order_id)
    REFERENCES jerry_gsc_commerce_orders(owner_uid,order_id) ON DELETE RESTRICT,
  CHECK (length(btrim(actor_uid)) BETWEEN 1 AND 256)
);

CREATE INDEX IF NOT EXISTS jerry_gsc_buyer_checkout_token_events_order_idx
  ON jerry_gsc_buyer_checkout_token_events(owner_uid,order_id,created_at DESC,event_id);

CREATE OR REPLACE FUNCTION jerry_reject_gsc_buyer_checkout_token_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'GSC buyer checkout token events are append-only';
END;
$$;

DROP TRIGGER IF EXISTS jerry_gsc_buyer_checkout_token_events_immutable
  ON jerry_gsc_buyer_checkout_token_events;
CREATE TRIGGER jerry_gsc_buyer_checkout_token_events_immutable
  BEFORE UPDATE OR DELETE ON jerry_gsc_buyer_checkout_token_events
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_gsc_buyer_checkout_token_event_mutation();
