-- Bind a verified Firebase customer identity without changing owner authentication.
-- A customer can have one identity; a Firebase UID can identify one customer per owner.
CREATE TABLE IF NOT EXISTS jerry_gsc_customer_identity_bindings (
  owner_uid text NOT NULL,
  customer_id text NOT NULL,
  firebase_uid text NOT NULL CHECK (length(trim(firebase_uid)) BETWEEN 1 AND 256),
  identity_provider text NOT NULL DEFAULT 'firebase'
    CHECK (identity_provider = 'firebase'),
  verified_email_hmac_sha256 char(64) NOT NULL
    CHECK (verified_email_hmac_sha256 ~ '^[0-9a-f]{64}$'),
  linked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_uid, customer_id),
  UNIQUE (owner_uid, firebase_uid),
  FOREIGN KEY (owner_uid, customer_id)
    REFERENCES jerry_gsc_customers(owner_uid, customer_id)
);
CREATE INDEX IF NOT EXISTS jerry_gsc_customer_identity_email_idx
  ON jerry_gsc_customer_identity_bindings(owner_uid, verified_email_hmac_sha256);

CREATE OR REPLACE FUNCTION jerry_reject_gsc_customer_identity_binding_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Global Sales customer identity bindings are immutable';
END;
$$;
DROP TRIGGER IF EXISTS jerry_gsc_customer_identity_bindings_immutable
  ON jerry_gsc_customer_identity_bindings;
CREATE TRIGGER jerry_gsc_customer_identity_bindings_immutable
  BEFORE UPDATE OR DELETE ON jerry_gsc_customer_identity_bindings
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_gsc_customer_identity_binding_mutation();
