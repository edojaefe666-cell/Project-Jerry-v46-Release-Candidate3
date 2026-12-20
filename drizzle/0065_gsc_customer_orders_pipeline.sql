-- Stage 2 customer pipeline: owner-scoped leads, proposals, orders and append-only events.
-- Customer contact details are represented by a normalized SHA-256 digest; raw PII is not stored here.
CREATE TABLE IF NOT EXISTS jerry_gsc_customers (
  owner_uid text NOT NULL,
  customer_id text NOT NULL,
  display_name text NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 160),
  contact_email_sha256 char(64) NOT NULL CHECK (contact_email_sha256 ~ '^[0-9a-f]{64}$'),
  country_code char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  consent_reference text NOT NULL CHECK (length(trim(consent_reference)) BETWEEN 1 AND 256),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_uid, customer_id),
  UNIQUE (owner_uid, contact_email_sha256)
);
CREATE INDEX IF NOT EXISTS jerry_gsc_customers_owner_recent_idx
  ON jerry_gsc_customers(owner_uid, updated_at DESC);

CREATE TABLE IF NOT EXISTS jerry_gsc_commerce_orders (
  owner_uid text NOT NULL,
  order_id text NOT NULL,
  customer_id text NOT NULL,
  offer_id text NOT NULL,
  status text NOT NULL DEFAULT 'proposal_draft'
    CHECK (status IN ('proposal_draft','proposal_approved','awaiting_payment','paid','in_fulfillment','delivered','accepted','cancelled','refunded')),
  amount_minor_units bigint NOT NULL CHECK (amount_minor_units > 0),
  currency text NOT NULL CHECK (currency IN ('USD','NGN')),
  terms_version text NOT NULL CHECK (length(trim(terms_version)) BETWEEN 1 AND 80),
  owner_approval_ref text,
  payment_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_uid, order_id),
  FOREIGN KEY (owner_uid, customer_id) REFERENCES jerry_gsc_customers(owner_uid, customer_id),
  FOREIGN KEY (owner_uid, offer_id) REFERENCES jerry_gsc_commerce_offers(owner_uid, offer_id),
  CHECK (status NOT IN ('proposal_approved','awaiting_payment','paid','in_fulfillment','delivered','accepted') OR owner_approval_ref IS NOT NULL),
  CHECK (status NOT IN ('paid','in_fulfillment','delivered','accepted') OR payment_reference IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS jerry_gsc_commerce_orders_payment_ref_uq
  ON jerry_gsc_commerce_orders(owner_uid, payment_reference)
  WHERE payment_reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS jerry_gsc_commerce_orders_owner_status_idx
  ON jerry_gsc_commerce_orders(owner_uid, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS jerry_gsc_commerce_order_events (
  event_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  order_id text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('created','proposal_approved','payment_linked','fulfillment_started','delivered','accepted','cancelled','refunded')),
  actor_uid text NOT NULL,
  approval_reference text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_uid, order_id) REFERENCES jerry_gsc_commerce_orders(owner_uid, order_id)
);
CREATE INDEX IF NOT EXISTS jerry_gsc_commerce_order_events_history_idx
  ON jerry_gsc_commerce_order_events(owner_uid, order_id, created_at DESC, event_id);

CREATE OR REPLACE FUNCTION jerry_reject_gsc_commerce_order_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Global Sales commerce order events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS jerry_gsc_commerce_order_events_immutable
  ON jerry_gsc_commerce_order_events;
CREATE TRIGGER jerry_gsc_commerce_order_events_immutable
  BEFORE UPDATE OR DELETE ON jerry_gsc_commerce_order_events
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_gsc_commerce_order_event_mutation();
