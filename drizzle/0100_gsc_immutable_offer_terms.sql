-- Stage 2: immutable canonical terms artifacts for owner-controlled GSC offers.
-- The artifact is stored before publication; the owner approval event attests to its digest.
CREATE TABLE IF NOT EXISTS jerry_gsc_commerce_offer_terms (
  owner_uid text NOT NULL,
  offer_id text NOT NULL,
  terms_version text NOT NULL CHECK (length(trim(terms_version)) BETWEEN 1 AND 80),
  terms_content text NOT NULL CHECK (length(trim(terms_content)) BETWEEN 20 AND 50000),
  terms_sha256 text NOT NULL CHECK (terms_sha256 ~ '^[a-f0-9]{64}$'),
  created_by_uid text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_uid, offer_id, terms_version),
  FOREIGN KEY (owner_uid, offer_id)
    REFERENCES jerry_gsc_commerce_offers(owner_uid, offer_id)
);
CREATE INDEX IF NOT EXISTS jerry_gsc_commerce_offer_terms_digest_idx
  ON jerry_gsc_commerce_offer_terms(owner_uid, terms_sha256);

CREATE OR REPLACE FUNCTION jerry_reject_gsc_commerce_offer_terms_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Global Sales offer terms artifacts are immutable; publish a new version';
END;
$$;

DROP TRIGGER IF EXISTS jerry_gsc_commerce_offer_terms_immutable
  ON jerry_gsc_commerce_offer_terms;
CREATE TRIGGER jerry_gsc_commerce_offer_terms_immutable
  BEFORE UPDATE OR DELETE ON jerry_gsc_commerce_offer_terms
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_gsc_commerce_offer_terms_mutation();
