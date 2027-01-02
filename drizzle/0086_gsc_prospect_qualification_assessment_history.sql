-- Append-only owner-scoped history of qualification assessments.
-- Snapshots preserve what Jerry knew at decision time; they never advance prospects or authorize contact.
CREATE TABLE IF NOT EXISTS jerry_gsc_prospect_qualification_assessments (
  assessment_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  prospect_id text NOT NULL,
  evidence_fingerprint char(64) NOT NULL CHECK (evidence_fingerprint ~ '^[0-9a-f]{64}$'),
  decision text NOT NULL CHECK (decision IN ('qualify_candidate','refresh_evidence','manual_review','already_advanced','suppressed')),
  evidence_status text NOT NULL CHECK (evidence_status IN ('fresh','stale','future_dated','invalid_date')),
  qualification_score integer NOT NULL,
  assessment_json jsonb NOT NULL CHECK (jsonb_typeof(assessment_json) = 'object'),
  assessed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_uid, prospect_id)
    REFERENCES jerry_gsc_prospects(owner_uid, prospect_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS jerry_gsc_prospect_qualification_history_idx
  ON jerry_gsc_prospect_qualification_assessments(owner_uid, prospect_id, assessed_at DESC, assessment_id);
CREATE INDEX IF NOT EXISTS jerry_gsc_prospect_qualification_decision_idx
  ON jerry_gsc_prospect_qualification_assessments(owner_uid, decision, assessed_at DESC);
CREATE OR REPLACE FUNCTION jerry_reject_gsc_qualification_assessment_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'GSC qualification assessment history is append-only';
END;
$$;
DROP TRIGGER IF EXISTS jerry_gsc_qualification_assessments_immutable
  ON jerry_gsc_prospect_qualification_assessments;
CREATE TRIGGER jerry_gsc_qualification_assessments_immutable
  BEFORE UPDATE OR DELETE ON jerry_gsc_prospect_qualification_assessments
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_gsc_qualification_assessment_mutation();
