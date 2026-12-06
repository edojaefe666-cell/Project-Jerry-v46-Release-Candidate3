-- Durable owner-bound idempotency receipts for native emergency-stop requests.
CREATE TABLE IF NOT EXISTS jerry_emergency_stop_requests (
  owner_uid text NOT NULL,
  request_id varchar(128) NOT NULL,
  action text NOT NULL CHECK (action IN ('stop', 'resume')),
  payload_sha256 char(64) NOT NULL,
  resulting_epoch bigint NOT NULL CHECK (resulting_epoch >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_uid, request_id)
);

CREATE INDEX IF NOT EXISTS jerry_emergency_stop_requests_created_idx
  ON jerry_emergency_stop_requests (created_at DESC);
