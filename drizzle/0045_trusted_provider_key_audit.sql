-- Immutable platform-wide audit evidence for provider trust-root lifecycle events.
CREATE TABLE IF NOT EXISTS jerry_trusted_provider_key_audit (
  audit_id uuid PRIMARY KEY,
  provider_name text NOT NULL,
  key_id text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('key_registered','key_revoked')),
  actor text NOT NULL CHECK (length(actor) BETWEEN 1 AND 256),
  event_at timestamptz NOT NULL DEFAULT now(),
  public_key_sha256 text NOT NULL CHECK (public_key_sha256 ~ '^[a-f0-9]{64}$'),
  allowed_actions text[] NOT NULL CHECK (cardinality(allowed_actions) > 0),
  reason text,
  FOREIGN KEY(provider_name,key_id)
    REFERENCES jerry_trusted_provider_keys(provider_name,key_id) ON DELETE RESTRICT,
  CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 1000)
);
CREATE INDEX IF NOT EXISTS jerry_trusted_provider_key_audit_order
  ON jerry_trusted_provider_key_audit(event_at,audit_id);
CREATE OR REPLACE FUNCTION jerry_reject_trusted_provider_key_audit_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry provider trust-root audit records are append-only.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_trusted_provider_key_audit_immutable ON jerry_trusted_provider_key_audit;
CREATE TRIGGER jerry_trusted_provider_key_audit_immutable
  BEFORE UPDATE OR DELETE ON jerry_trusted_provider_key_audit
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_trusted_provider_key_audit_mutation();
