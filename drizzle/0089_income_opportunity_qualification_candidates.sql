-- Immutable owner-scoped qualification candidates bound to their exact source capture.
CREATE TABLE IF NOT EXISTS jerry_income_opportunity_qualification_candidates (
  qualification_candidate_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  opportunity_id text NOT NULL,
  capture_id text NOT NULL,
  candidate_index integer NOT NULL CHECK(candidate_index >= 0 AND candidate_index < 500),
  schema_version integer NOT NULL CHECK(schema_version = 1),
  source_sha256 char(64) NOT NULL CHECK(source_sha256 ~ '^[a-f0-9]{64}$'),
  candidate_json jsonb NOT NULL CHECK(jsonb_typeof(candidate_json)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(owner_uid,opportunity_id)
    REFERENCES jerry_income_opportunities(owner_uid,opportunity_id) ON DELETE RESTRICT,
  FOREIGN KEY(owner_uid,capture_id)
    REFERENCES jerry_income_opportunity_source_captures(owner_uid,capture_id) ON DELETE RESTRICT,
  UNIQUE(owner_uid,capture_id,candidate_index),
  UNIQUE(owner_uid,qualification_candidate_id)
);
CREATE INDEX IF NOT EXISTS jerry_income_qualification_candidate_owner_idx
  ON jerry_income_opportunity_qualification_candidates(owner_uid,opportunity_id,created_at DESC);
DROP TRIGGER IF EXISTS jerry_income_qualification_candidates_immutable
  ON jerry_income_opportunity_qualification_candidates;
CREATE TRIGGER jerry_income_qualification_candidates_immutable
  BEFORE UPDATE OR DELETE ON jerry_income_opportunity_qualification_candidates
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_income_evidence_mutation();
GRANT SELECT,INSERT ON jerry_income_opportunity_qualification_candidates TO jerry_runtime;
