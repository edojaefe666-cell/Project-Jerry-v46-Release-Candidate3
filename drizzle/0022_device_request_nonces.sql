CREATE TABLE IF NOT EXISTS device_request_nonces (
  id bigserial PRIMARY KEY,
  device_registration_id text NOT NULL REFERENCES device_registrations(id) ON DELETE CASCADE,
  nonce text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT device_request_nonces_nonce_check CHECK (length(nonce) BETWEEN 32 AND 128),
  CONSTRAINT device_request_nonces_device_nonce_unique UNIQUE (device_registration_id, nonce)
);

CREATE INDEX IF NOT EXISTS device_request_nonces_expiry_idx
  ON device_request_nonces (expires_at);
