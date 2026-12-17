-- S4.64: bind private storage metadata to the exact bytes accepted by the upload route.
-- Existing rows remain NULL until re-uploaded; a missing digest is not evidence integrity.
ALTER TABLE public.storage_objects
  ADD COLUMN IF NOT EXISTS content_sha256 varchar(64);

ALTER TABLE public.storage_objects
  ADD CONSTRAINT storage_objects_content_sha256_format_check
  CHECK (content_sha256 IS NULL OR content_sha256 ~ '^[0-9a-f]{64}$');

CREATE OR REPLACE FUNCTION public.jerry_reject_storage_content_hash_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.content_sha256 IS DISTINCT FROM NEW.content_sha256 THEN
    RAISE EXCEPTION 'Private storage content digest is immutable; create a new object for changed bytes.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS storage_objects_content_sha256_immutable ON public.storage_objects;
CREATE TRIGGER storage_objects_content_sha256_immutable
  BEFORE UPDATE OF content_sha256 ON public.storage_objects
  FOR EACH ROW
  EXECUTE FUNCTION public.jerry_reject_storage_content_hash_mutation();
