-- Immutable, customer-bound evidence for each delivered artifact version.
-- This migration records metadata only; it does not expose customer acceptance.
CREATE UNIQUE INDEX IF NOT EXISTS jerry_gsc_commerce_orders_owner_order_customer_uq
  ON jerry_gsc_commerce_orders(owner_uid, order_id, customer_id);

CREATE TABLE IF NOT EXISTS jerry_gsc_order_delivery_artifacts (
  delivery_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  order_id text NOT NULL,
  customer_id text NOT NULL,
  artifact_id text NOT NULL CHECK (length(trim(artifact_id)) BETWEEN 1 AND 200),
  artifact_version integer NOT NULL CHECK (artifact_version BETWEEN 1 AND 2147483647),
  artifact_sha256 char(64) NOT NULL CHECK (artifact_sha256 ~ '^[a-f0-9]{64}$'),
  delivery_event_id text NOT NULL UNIQUE REFERENCES jerry_gsc_commerce_order_events(event_id),
  delivered_by_uid text NOT NULL CHECK (length(trim(delivered_by_uid)) BETWEEN 1 AND 256),
  delivered_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_uid, order_id, customer_id)
    REFERENCES jerry_gsc_commerce_orders(owner_uid, order_id, customer_id),
  UNIQUE (owner_uid, order_id, artifact_id, artifact_version),
  UNIQUE (owner_uid, delivery_id)
);

CREATE INDEX IF NOT EXISTS jerry_gsc_order_delivery_artifacts_customer_idx
  ON jerry_gsc_order_delivery_artifacts(owner_uid, customer_id, delivered_at DESC);

CREATE OR REPLACE FUNCTION jerry_reject_gsc_order_delivery_artifact_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Global Sales delivered artifact evidence is immutable';
END;
$$;
DROP TRIGGER IF EXISTS jerry_gsc_order_delivery_artifacts_immutable
  ON jerry_gsc_order_delivery_artifacts;
CREATE TRIGGER jerry_gsc_order_delivery_artifacts_immutable
  BEFORE UPDATE OR DELETE ON jerry_gsc_order_delivery_artifacts
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_gsc_order_delivery_artifact_mutation();
