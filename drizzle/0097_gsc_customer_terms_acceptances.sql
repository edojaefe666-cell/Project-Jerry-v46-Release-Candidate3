-- Stage 2: bind each commerce order to the immutable offer terms digest and
-- record customer acceptance of that exact artifact before checkout.
ALTER TABLE jerry_gsc_commerce_orders
  ADD COLUMN IF NOT EXISTS terms_sha256 char(64)
  CHECK (terms_sha256 IS NULL OR terms_sha256 ~ '^[a-f0-9]{64}$');

CREATE UNIQUE INDEX IF NOT EXISTS jerry_gsc_commerce_offer_terms_binding_uq
  ON jerry_gsc_commerce_offer_terms(owner_uid, offer_id, terms_version, terms_sha256);

UPDATE jerry_gsc_commerce_orders o
   SET terms_sha256=t.terms_sha256
  FROM jerry_gsc_commerce_offer_terms t
 WHERE o.owner_uid=t.owner_uid AND o.offer_id=t.offer_id
   AND o.terms_version=t.terms_version AND o.terms_sha256 IS NULL;

CREATE TABLE IF NOT EXISTS jerry_gsc_commerce_terms_acceptances (
  acceptance_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  order_id text NOT NULL,
  customer_id text NOT NULL,
  firebase_uid text NOT NULL CHECK (length(trim(firebase_uid)) BETWEEN 1 AND 256),
  offer_id text NOT NULL,
  terms_version text NOT NULL,
  terms_sha256 char(64) NOT NULL CHECK (terms_sha256 ~ '^[a-f0-9]{64}$'),
  request_key text NOT NULL CHECK (length(trim(request_key)) BETWEEN 8 AND 128),
  request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[a-f0-9]{64}$'),
  accepted_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_uid, order_id, customer_id)
    REFERENCES jerry_gsc_commerce_orders(owner_uid, order_id, customer_id),
  FOREIGN KEY (owner_uid, customer_id, firebase_uid)
    REFERENCES jerry_gsc_customer_identity_bindings(owner_uid, customer_id, firebase_uid),
  FOREIGN KEY (owner_uid, offer_id, terms_version, terms_sha256)
    REFERENCES jerry_gsc_commerce_offer_terms(owner_uid, offer_id, terms_version, terms_sha256),
  UNIQUE (owner_uid, order_id, customer_id),
  UNIQUE (owner_uid, order_id, customer_id, request_key)
);

CREATE INDEX IF NOT EXISTS jerry_gsc_commerce_terms_acceptances_customer_idx
  ON jerry_gsc_commerce_terms_acceptances(owner_uid, customer_id, accepted_at DESC);

CREATE OR REPLACE FUNCTION jerry_reject_gsc_commerce_terms_acceptance_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Global Sales customer terms acceptance evidence is immutable';
END;
$$;
DROP TRIGGER IF EXISTS jerry_gsc_commerce_terms_acceptances_immutable
  ON jerry_gsc_commerce_terms_acceptances;
CREATE TRIGGER jerry_gsc_commerce_terms_acceptances_immutable
  BEFORE UPDATE OR DELETE ON jerry_gsc_commerce_terms_acceptances
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_gsc_commerce_terms_acceptance_mutation();
