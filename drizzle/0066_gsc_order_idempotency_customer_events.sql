-- Idempotency records are owner-scoped and reference exactly one durable order.
CREATE TABLE IF NOT EXISTS jerry_gsc_order_idempotency (
  owner_uid text NOT NULL,
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[0-9a-f]{64}
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_uid, idempotency_key),
  UNIQUE (owner_uid, order_id),
  FOREIGN KEY (owner_uid, order_id)
    REFERENCES jerry_gsc_commerce_orders(owner_uid, order_id)
);
CREATE INDEX IF NOT EXISTS jerry_gsc_order_idempotency_created_idx
  ON jerry_gsc_order_idempotency(owner_uid, created_at DESC);

CREATE TABLE IF NOT EXISTS jerry_gsc_customer_events (
  event_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  customer_id text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('created','updated','consent_recorded')),
  actor_uid text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_uid, customer_id)
    REFERENCES jerry_gsc_customers(owner_uid, customer_id)
);
CREATE INDEX IF NOT EXISTS jerry_gsc_customer_events_history_idx
  ON jerry_gsc_customer_events(owner_uid, customer_id, created_at DESC);
CREATE OR REPLACE FUNCTION jerry_reject_gsc_customer_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Global Sales customer events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS jerry_gsc_customer_events_immutable ON jerry_gsc_customer_events;
CREATE TRIGGER jerry_gsc_customer_events_immutable
  BEFORE UPDATE OR DELETE ON jerry_gsc_customer_events
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_gsc_customer_event_mutation();
),
  order_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_uid, idempotency_key),
  UNIQUE (owner_uid, order_id),
  FOREIGN KEY (owner_uid, order_id)
    REFERENCES jerry_gsc_commerce_orders(owner_uid, order_id)
);
CREATE INDEX IF NOT EXISTS jerry_gsc_order_idempotency_created_idx
  ON jerry_gsc_order_idempotency(owner_uid, created_at DESC);

CREATE TABLE IF NOT EXISTS jerry_gsc_customer_events (
  event_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  customer_id text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('created','updated','consent_recorded')),
  actor_uid text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_uid, customer_id)
    REFERENCES jerry_gsc_customers(owner_uid, customer_id)
);
CREATE INDEX IF NOT EXISTS jerry_gsc_customer_events_history_idx
  ON jerry_gsc_customer_events(owner_uid, customer_id, created_at DESC);
CREATE OR REPLACE FUNCTION jerry_reject_gsc_customer_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Global Sales customer events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS jerry_gsc_customer_events_immutable ON jerry_gsc_customer_events;
CREATE TRIGGER jerry_gsc_customer_events_immutable
  BEFORE UPDATE OR DELETE ON jerry_gsc_customer_events
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_gsc_customer_event_mutation();
