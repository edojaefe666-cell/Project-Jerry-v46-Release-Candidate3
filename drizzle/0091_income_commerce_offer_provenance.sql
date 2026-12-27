-- Bind generated commerce drafts to the exact owner-reviewed income opportunity evidence.
-- Source trust and automated claim verification remain unchanged; this is provenance, not certification.
ALTER TABLE jerry_gsc_commerce_offers
  ADD COLUMN IF NOT EXISTS terms_text text,
  ADD COLUMN IF NOT EXISTS source_opportunity_id text,
  ADD COLUMN IF NOT EXISTS source_capture_id text,
  ADD COLUMN IF NOT EXISTS source_sha256 char(64),
  ADD COLUMN IF NOT EXISTS source_candidate_index integer,
  ADD COLUMN IF NOT EXISTS draft_creation_approval_ref text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname='jerry_gsc_commerce_offers_terms_text_length_check'
       AND conrelid='jerry_gsc_commerce_offers'::regclass
  ) THEN
    ALTER TABLE jerry_gsc_commerce_offers
      ADD CONSTRAINT jerry_gsc_commerce_offers_terms_text_length_check
      CHECK (terms_text IS NULL OR length(btrim(terms_text)) BETWEEN 20 AND 20000);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname='jerry_gsc_commerce_offer_source_provenance_check'
       AND conrelid='jerry_gsc_commerce_offers'::regclass
  ) THEN
    ALTER TABLE jerry_gsc_commerce_offers
      ADD CONSTRAINT jerry_gsc_commerce_offer_source_provenance_check
      CHECK (
        (source_opportunity_id IS NULL AND source_capture_id IS NULL AND source_sha256 IS NULL
          AND source_candidate_index IS NULL AND draft_creation_approval_ref IS NULL)
        OR
        (source_opportunity_id IS NOT NULL AND source_capture_id IS NOT NULL
          AND source_sha256 IS NOT NULL AND source_candidate_index IS NOT NULL
          AND draft_creation_approval_ref IS NOT NULL
          AND length(btrim(source_opportunity_id)) BETWEEN 1 AND 200
          AND length(btrim(source_capture_id)) BETWEEN 1 AND 200
          AND source_sha256 ~ '^[a-f0-9]{64}
      );
  END IF;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname='jerry_gsc_commerce_offer_source_opportunity_fk'
       AND conrelid='jerry_gsc_commerce_offers'::regclass
  ) THEN
    ALTER TABLE jerry_gsc_commerce_offers
      ADD CONSTRAINT jerry_gsc_commerce_offer_source_opportunity_fk
      FOREIGN KEY (owner_uid,source_opportunity_id)
      REFERENCES jerry_income_opportunities(owner_uid,opportunity_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname='jerry_gsc_commerce_offer_source_capture_fk'
       AND conrelid='jerry_gsc_commerce_offers'::regclass
  ) THEN
    ALTER TABLE jerry_gsc_commerce_offers
      ADD CONSTRAINT jerry_gsc_commerce_offer_source_capture_fk
      FOREIGN KEY (owner_uid,source_capture_id)
      REFERENCES jerry_income_opportunity_source_captures(owner_uid,capture_id);
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS jerry_gsc_commerce_offer_income_source_uq
  ON jerry_gsc_commerce_offers(owner_uid,source_opportunity_id,source_capture_id,source_candidate_index)
  WHERE source_opportunity_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS jerry_gsc_commerce_offer_draft_approval_ref_uq
  ON jerry_gsc_commerce_offers(owner_uid,draft_creation_approval_ref)
  WHERE draft_creation_approval_ref IS NOT NULL;

          AND source_candidate_index BETWEEN 0 AND 499
          AND length(btrim(draft_creation_approval_ref)) BETWEEN 1 AND 256)
      );
  END IF;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname='jerry_gsc_commerce_offer_source_opportunity_fk'
       AND conrelid='jerry_gsc_commerce_offers'::regclass
  ) THEN
    ALTER TABLE jerry_gsc_commerce_offers
      ADD CONSTRAINT jerry_gsc_commerce_offer_source_opportunity_fk
      FOREIGN KEY (owner_uid,source_opportunity_id)
      REFERENCES jerry_income_opportunities(owner_uid,opportunity_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname='jerry_gsc_commerce_offer_source_capture_fk'
       AND conrelid='jerry_gsc_commerce_offers'::regclass
  ) THEN
    ALTER TABLE jerry_gsc_commerce_offers
      ADD CONSTRAINT jerry_gsc_commerce_offer_source_capture_fk
      FOREIGN KEY (owner_uid,source_capture_id)
      REFERENCES jerry_income_opportunity_source_captures(owner_uid,capture_id);
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS jerry_gsc_commerce_offer_income_source_uq
  ON jerry_gsc_commerce_offers(owner_uid,source_opportunity_id,source_capture_id,source_candidate_index)
  WHERE source_opportunity_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS jerry_gsc_commerce_offer_draft_approval_ref_uq
  ON jerry_gsc_commerce_offers(owner_uid,draft_creation_approval_ref)
  WHERE draft_creation_approval_ref IS NOT NULL;
