CREATE TABLE IF NOT EXISTS jerry_betting_predictions (
  id text PRIMARY KEY,
  owner_uid text NOT NULL,
  event_name text NOT NULL,
  market text NOT NULL,
  selection text NOT NULL,
  decimal_odds numeric(10,4),
  model_probability_pct numeric(5,2),
  confidence_basis text NOT NULL CHECK (confidence_basis IN ('model-estimate','historical-calibration','unverified')),
  source_urls jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(source_urls) = 'array'),
  fixture_starts_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_uid, id),
  CHECK (model_probability_pct IS NULL OR (model_probability_pct >= 0 AND model_probability_pct <= 100)),
  CHECK (decimal_odds IS NULL OR decimal_odds > 1)
);

CREATE INDEX IF NOT EXISTS jerry_betting_predictions_owner_created_idx
  ON jerry_betting_predictions(owner_uid, created_at DESC);

CREATE TABLE IF NOT EXISTS jerry_betting_settlements (
  id text PRIMARY KEY,
  owner_uid text NOT NULL,
  prediction_id text NOT NULL,
  result text NOT NULL CHECK (result IN ('win','loss','push','void')),
  settled_at timestamptz NOT NULL,
  evidence_urls jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(evidence_urls) = 'array'),
  verified_by text NOT NULL,
  verification_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_uid, prediction_id),
  FOREIGN KEY (owner_uid, prediction_id)
    REFERENCES jerry_betting_predictions(owner_uid, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS jerry_betting_settlements_owner_settled_idx
  ON jerry_betting_settlements(owner_uid, settled_at DESC);

-- Application access must always scope reads/writes by the authenticated owner_uid.
-- Never accept owner_uid from model output or an untrusted request body.
