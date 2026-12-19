-- Trusted, independently verified customer-country evidence for checkout eligibility.
-- Only a verified provider/billing-profile ingestion path may insert or refresh rows.
CREATE TABLE IF NOT EXISTS jerry_gsc_customer_country_evidence (
  owner_uid text NOT NULL,
  customer_email_sha256 text NOT NULL CHECK (customer_email_sha256 ~ '^[a-f0-9]{64}$'),
  country_code text NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  source text NOT NULL CHECK (source IN ('verified_provider_profile','verified_billing_profile')),
  evidence_reference text NOT NULL CHECK (length(trim(evidence_reference)) BETWEEN 1 AND 256),
  verified_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_uid, customer_email_sha256, source)
);
CREATE INDEX IF NOT EXISTS jerry_gsc_customer_country_recent_idx
  ON jerry_gsc_customer_country_evidence(owner_uid, customer_email_sha256, verified_at DESC);
