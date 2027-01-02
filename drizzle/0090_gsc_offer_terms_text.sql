-- Store the actual buyer-facing terms alongside the version accepted at checkout.
-- Existing offers remain readable, but checkout/approval must be blocked until terms are supplied.
ALTER TABLE jerry_gsc_commerce_offers
  ADD COLUMN IF NOT EXISTS terms_text text;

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
END;
$$;
