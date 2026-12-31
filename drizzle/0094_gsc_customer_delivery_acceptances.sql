-- Immutable evidence that the authenticated, bound customer accepted the exact delivered artifact.
-- Acceptance is a database-only state transition; it does not capture or move funds.
CREATE UNIQUE INDEX IF NOT EXISTS jerry_gsc_customer_identity_owner_customer_uid_uq
  ON jerry_gsc_customer_identity_bindings(owner_uid, customer_id, firebase_uid);

CREATE UNIQUE INDEX IF NOT EXISTS jerry_gsc_order_event_acceptance_binding_uq
  ON jerry_gsc_commerce_order_events(owner_uid, order_id, event_id);

CREATE UNIQUE INDEX IF NOT EXISTS jerry_gsc_delivery_acceptance_binding_uq
  ON jerry_gsc_order_delivery_artifacts
    (owner_uid, order_id, customer_id, delivery_id, artifact_id, artifact_version, artifact_sha256);

CREATE TABLE IF NOT EXISTS jerry_gsc_order_delivery_acceptances (
  acceptance_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  order_id text NOT NULL,
  customer_id text NOT NULL,
  firebase_uid text NOT NULL CHECK (length(trim(firebase_uid)) BETWEEN 1 AND 256),
  delivery_id text NOT NULL,
  artifact_id text NOT NULL,
  artifact_version integer NOT NULL CHECK (artifact_version BETWEEN 1 AND 2147483647),
  artifact_sha256 char(64) NOT NULL CHECK (artifact_sha256 ~ '^[a-f0-9]{64}$'),
  request_key text NOT NULL CHECK (length(trim(request_key)) BETWEEN 8 AND 128),
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[a-f0-9]{64}$'),
  accepted_event_id text NOT NULL UNIQUE,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_uid, order_id, customer_id)
    REFERENCES jerry_gsc_commerce_orders(owner_uid, order_id, customer_id),
  FOREIGN KEY (owner_uid, order_id, accepted_event_id)
    REFERENCES jerry_gsc_commerce_order_events(owner_uid, order_id, event_id),
  FOREIGN KEY (owner_uid, customer_id, firebase_uid)
    REFERENCES jerry_gsc_customer_identity_bindings(owner_uid, customer_id, firebase_uid),
  FOREIGN KEY (owner_uid, order_id, customer_id, delivery_id, artifact_id, artifact_version, artifact_sha256)
    REFERENCES jerry_gsc_order_delivery_artifacts
      (owner_uid, order_id, customer_id, delivery_id, artifact_id, artifact_version, artifact_sha256),
  UNIQUE (owner_uid, order_id, customer_id, request_key)
);

CREATE INDEX IF NOT EXISTS jerry_gsc_order_delivery_acceptances_customer_idx
  ON jerry_gsc_order_delivery_acceptances(owner_uid, customer_id, accepted_at DESC);

CREATE OR REPLACE FUNCTION jerry_reject_gsc_order_delivery_acceptance_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Global Sales customer delivery acceptance evidence is immutable';
END;
$$;
DROP TRIGGER IF EXISTS jerry_gsc_order_delivery_acceptances_immutable
  ON jerry_gsc_order_delivery_acceptances;
CREATE TRIGGER jerry_gsc_order_delivery_acceptances_immutable
  BEFORE UPDATE OR DELETE ON jerry_gsc_order_delivery_acceptances
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_gsc_order_delivery_acceptance_mutation();
