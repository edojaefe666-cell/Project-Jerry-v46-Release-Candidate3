-- Platform trust roots are provisioned only by privileged backend operations.
-- Public keys are not secrets; private signing keys must remain with the provider.
CREATE TABLE IF NOT EXISTS jerry_trusted_provider_keys (
  provider_name text NOT NULL CHECK (length(provider_name) BETWEEN 1 AND 128),
  key_id text NOT NULL CHECK (length(key_id) BETWEEN 1 AND 200),
  public_key_pem text NOT NULL CHECK (length(public_key_pem) BETWEEN 1 AND 16384),
  public_key_sha256 text NOT NULL CHECK (public_key_sha256 ~ '^[a-f0-9]{64}$'),
  allowed_actions text[] NOT NULL CHECK (cardinality(allowed_actions) > 0),
  not_before timestamptz NOT NULL,
  not_after timestamptz NOT NULL,
  registered_by text NOT NULL CHECK (length(registered_by) BETWEEN 1 AND 256),
  registered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(provider_name,key_id),
  CHECK (not_after > not_before),
  CHECK (array_position(allowed_actions,NULL) IS NULL)
);
CREATE TABLE IF NOT EXISTS jerry_trusted_provider_key_revocations (
  provider_name text NOT NULL,
  key_id text NOT NULL,
  revoked_at timestamptz NOT NULL,
  revoked_by text NOT NULL CHECK (length(revoked_by) BETWEEN 1 AND 256),
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 1000),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(provider_name,key_id),
  FOREIGN KEY(provider_name,key_id)
    REFERENCES jerry_trusted_provider_keys(provider_name,key_id) ON DELETE RESTRICT
);
CREATE OR REPLACE FUNCTION jerry_reject_trusted_provider_key_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry trusted provider key records are append-only.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_trusted_provider_keys_immutable ON jerry_trusted_provider_keys;
CREATE TRIGGER jerry_trusted_provider_keys_immutable
  BEFORE UPDATE OR DELETE ON jerry_trusted_provider_keys
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_trusted_provider_key_mutation();
DROP TRIGGER IF EXISTS jerry_trusted_provider_key_revocations_immutable ON jerry_trusted_provider_key_revocations;
CREATE TRIGGER jerry_trusted_provider_key_revocations_immutable
  BEFORE UPDATE OR DELETE ON jerry_trusted_provider_key_revocations
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_trusted_provider_key_mutation();
