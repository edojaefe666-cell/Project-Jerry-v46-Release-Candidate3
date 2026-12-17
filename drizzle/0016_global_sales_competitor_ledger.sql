CREATE TABLE IF NOT EXISTS jerry_gsc_competitor_observations (
  owner_uid text NOT NULL,
  observation_id text NOT NULL,
  offer_key text NOT NULL,
  observed_at timestamptz NOT NULL,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_uid, observation_id)
);

CREATE INDEX IF NOT EXISTS jerry_gsc_competitor_offer_history_idx
  ON jerry_gsc_competitor_observations (owner_uid, offer_key, observed_at DESC, observation_id DESC);

CREATE INDEX IF NOT EXISTS jerry_gsc_competitor_owner_history_idx
  ON jerry_gsc_competitor_observations (owner_uid, observed_at DESC, observation_id DESC);
