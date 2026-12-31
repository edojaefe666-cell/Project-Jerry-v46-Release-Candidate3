-- One-time customer acceptance credentials bound to a delivered GSC order and exact delivery reference.
-- Raw tokens are returned once to the owner for delivery to the customer; only SHA-256 digests are stored.
CREATE TABLE IF NOT EXISTS jerry_gsc_customer_acceptance_tokens (
  token_id uuid PRIMARY KEY,
  owner_uid text NOT NULL,
  order_id text NOT NULL,
  token_sha256 char(64) NOT NULL UNIQUE CHECK (token_sha256 ~ '^[0-9a-f]{64}$'),
  delivery_reference text NOT NULL CHECK (length(trim(delivery_reference)) BETWEEN 8 AND 256),
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  revoked_at timestamptz,
  CHECK (expires_at > issued_at),
  CHECK (NOT (consumed_at IS NOT NULL AND revoked_at IS NOT NULL)),
  FOREIGN KEY (owner_uid, order_id)
    REFERENCES jerry_gsc_commerce_orders(owner_uid, order_id)
);
CREATE INDEX IF NOT EXISTS jerry_gsc_customer_acceptance_order_idx
  ON jerry_gsc_customer_acceptance_tokens(owner_uid, order_id, issued_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS jerry_gsc_customer_acceptance_one_active_idx
  ON jerry_gsc_customer_acceptance_tokens(owner_uid, order_id)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;
