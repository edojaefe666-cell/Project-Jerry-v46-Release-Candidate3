-- Generic, owner-scoped income opportunity records and append-only evidence/review history.
CREATE TABLE IF NOT EXISTS jerry_income_opportunities (
  opportunity_id text PRIMARY KEY,
  owner_uid text NOT NULL REFERENCES users(uid) ON DELETE RESTRICT,
  channel text NOT NULL CHECK (channel IN ('freelance_marketplace','remote_employment','contract_and_procurement','open_source_bounty','paid_research_and_evaluation','affiliate_and_referral','digital_product_and_licensing','productized_service','grant_and_accelerator','sponsorship_and_pilot')),
  canonical_url text NOT NULL CHECK (length(btrim(canonical_url)) BETWEEN 1 AND 2048),
  source_url text NOT NULL CHECK (length(btrim(source_url)) BETWEEN 1 AND 2048),
  operator_name text NOT NULL CHECK (length(btrim(operator_name)) BETWEEN 1 AND 200),
  listing_title text NOT NULL CHECK (length(btrim(listing_title)) BETWEEN 1 AND 300),
  discovery_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(discovery_json)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(owner_uid,canonical_url),
  UNIQUE(owner_uid,opportunity_id)
);
CREATE INDEX IF NOT EXISTS jerry_income_opportunities_owner_updated_idx
  ON jerry_income_opportunities(owner_uid,updated_at DESC);

CREATE TABLE IF NOT EXISTS jerry_income_opportunity_source_captures (
  capture_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  opportunity_id text NOT NULL,
  requested_url text NOT NULL,
  final_url text NOT NULL,
  content_sha256 char(64) NOT NULL CHECK (content_sha256 ~ '^[a-f0-9]{64}$'),
  captured_at timestamptz NOT NULL,
  capture_json jsonb NOT NULL CHECK (jsonb_typeof(capture_json)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(owner_uid,opportunity_id)
    REFERENCES jerry_income_opportunities(owner_uid,opportunity_id) ON DELETE RESTRICT,
  UNIQUE(owner_uid,opportunity_id,content_sha256),
  UNIQUE(owner_uid,capture_id)
);
CREATE INDEX IF NOT EXISTS jerry_income_source_capture_history_idx
  ON jerry_income_opportunity_source_captures(owner_uid,opportunity_id,captured_at DESC);

CREATE TABLE IF NOT EXISTS jerry_income_opportunity_review_events (
  review_event_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  opportunity_id text NOT NULL,
  capture_id text NOT NULL,
  candidate_index integer NOT NULL CHECK(candidate_index >= 0),
  source_sha256 char(64) NOT NULL CHECK(source_sha256 ~ '^[a-f0-9]{64}$'),
  category text NOT NULL CHECK(category IN ('eligibility','geography','deadline','funding','fees')),
  excerpt_sha256 char(64) NOT NULL CHECK(excerpt_sha256 ~ '^[a-f0-9]{64}$'),
  decision text NOT NULL CHECK(decision IN ('confirmed_by_owner','rejected_by_owner','needs_more_evidence')),
  reviewer_uid text NOT NULL CHECK(length(btrim(reviewer_uid)) BETWEEN 1 AND 200),
  note text CHECK(note IS NULL OR length(note)<=2000),
  reviewed_at timestamptz NOT NULL,
  automated_verification text NOT NULL DEFAULT 'not_verified' CHECK(automated_verification='not_verified'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(owner_uid,opportunity_id)
    REFERENCES jerry_income_opportunities(owner_uid,opportunity_id) ON DELETE RESTRICT,
  FOREIGN KEY(owner_uid,capture_id)
    REFERENCES jerry_income_opportunity_source_captures(owner_uid,capture_id) ON DELETE RESTRICT,
  UNIQUE(owner_uid,capture_id,candidate_index)
);
CREATE INDEX IF NOT EXISTS jerry_income_review_history_idx
  ON jerry_income_opportunity_review_events(owner_uid,opportunity_id,reviewed_at DESC);

CREATE OR REPLACE FUNCTION jerry_reject_income_evidence_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Income opportunity evidence and owner review events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS jerry_income_source_captures_immutable ON jerry_income_opportunity_source_captures;
CREATE TRIGGER jerry_income_source_captures_immutable
  BEFORE UPDATE OR DELETE ON jerry_income_opportunity_source_captures
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_income_evidence_mutation();
DROP TRIGGER IF EXISTS jerry_income_review_events_immutable ON jerry_income_opportunity_review_events;
CREATE TRIGGER jerry_income_review_events_immutable
  BEFORE UPDATE OR DELETE ON jerry_income_opportunity_review_events
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_income_evidence_mutation();

GRANT SELECT,INSERT,UPDATE ON jerry_income_opportunities TO jerry_runtime;
GRANT SELECT,INSERT ON jerry_income_opportunity_source_captures TO jerry_runtime;
GRANT SELECT,INSERT ON jerry_income_opportunity_review_events TO jerry_runtime;
