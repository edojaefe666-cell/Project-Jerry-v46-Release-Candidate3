-- Add a keyed customer-email identifier without reinterpreting legacy SHA-256 values.
-- Existing digest rows are retained as legacy data; they cannot be converted without the
-- original email address. New records use the HMAC column and a dedicated uniqueness key.
ALTER TABLE jerry_gsc_customers
  ALTER COLUMN contact_email_sha256 DROP NOT NULL;

ALTER TABLE jerry_gsc_customers
  ADD COLUMN IF NOT EXISTS contact_email_hmac_sha256 char(64)
  CHECK (contact_email_hmac_sha256 IS NULL OR contact_email_hmac_sha256 ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX IF NOT EXISTS jerry_gsc_customers_owner_email_hmac_uq
  ON jerry_gsc_customers(owner_uid, contact_email_hmac_sha256)
  WHERE contact_email_hmac_sha256 IS NOT NULL;

COMMENT ON COLUMN jerry_gsc_customers.contact_email_hmac_sha256 IS
  'HMAC-SHA-256 of normalized email using JERRY_GSC_CUSTOMER_EMAIL_HMAC_SECRET; null for legacy rows pending verified re-key.';
