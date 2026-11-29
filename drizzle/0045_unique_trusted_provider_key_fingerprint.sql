-- A public signing key is a single trust identity. It must never be reintroduced
-- under a different provider/key ID after expiry or revocation.
-- Abort visibly if legacy data already contains duplicate fingerprints; do not
-- silently choose which identity remains trusted.
DO $$
BEGIN
  IF EXISTS (
    SELECT public_key_sha256
    FROM jerry_trusted_provider_keys
    GROUP BY public_key_sha256
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate trusted provider public-key fingerprints exist; reconcile trust roots before applying 0045.';
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS jerry_trusted_provider_key_fingerprint_unique
  ON jerry_trusted_provider_keys(public_key_sha256);
