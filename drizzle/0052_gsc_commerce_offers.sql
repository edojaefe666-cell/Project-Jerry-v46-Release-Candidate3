-- Stage 2: owner-scoped Global Sales offer catalog.
-- Catalog records are not checkout authorization until explicitly approved.
CREATE TABLE IF NOT EXISTS jerry_gsc_commerce_offers (
  owner_uid text NOT NULL,
  offer_id text NOT NULL,
  brand text NOT NULL CHECK (brand IN ('personal','company')),
  offer_type text NOT NULL CHECK (offer_type IN ('digital_product','software')),
  sales_model text NOT NULL CHECK (sales_model IN ('direct_digital','affiliate','reseller','dropshipping')),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','pending_owner_approval','approved','paused')),
  amount_minor_units bigint NOT NULL CHECK (amount_minor_units > 0),
  currency text NOT NULL CHECK (currency IN ('USD','NGN')),
  eligible_countries text[] NOT NULL CHECK (
    cardinality(eligible_countries) BETWEEN 1 AND 100
    AND array_position(eligible_countries, NULL) IS NULL
  ),
  terms_version text NOT NULL CHECK (length(trim(terms_version)) BETWEEN 1 AND 80),
  owner_approval_ref text,
  approved_by_uid text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_uid, offer_id),
  CHECK (
    (status = 'approved' AND owner_approval_ref IS NOT NULL
      AND approved_by_uid = owner_uid AND approved_at IS NOT NULL)
    OR
    (status <> 'approved' AND approved_at IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS jerry_gsc_commerce_offers_owner_status_idx
  ON jerry_gsc_commerce_offers (owner_uid, status, updated_at DESC);
