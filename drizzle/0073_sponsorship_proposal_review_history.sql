-- Durable, owner-scoped sponsorship proposal versions and decision history.
-- Drafts and events are records only: no submission, acceptance, spending or payment is triggered.
CREATE TABLE IF NOT EXISTS jerry_sponsorship_proposal_versions (
  user_id integer NOT NULL,
  opportunity_id uuid NOT NULL,
  proposal_version integer NOT NULL CHECK (proposal_version > 0),
  proposal_text text NOT NULL CHECK (length(trim(proposal_text)) BETWEEN 1 AND 50000),
  proposal_sha256 char(64) NOT NULL CHECK (proposal_sha256 ~ '^[a-f0-9]{64}$'),
  source_checked_at timestamptz NOT NULL,
  fit_score smallint CHECK (fit_score IS NULL OR fit_score BETWEEN 0 AND 100),
  evidence_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(evidence_json) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, opportunity_id, proposal_version),
  FOREIGN KEY (user_id, opportunity_id)
    REFERENCES sponsorship_opportunities(user_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS jerry_sponsorship_proposal_versions_recent_idx
  ON jerry_sponsorship_proposal_versions(user_id, opportunity_id, proposal_version DESC);

CREATE TABLE IF NOT EXISTS jerry_sponsorship_review_events (
  event_id uuid PRIMARY KEY,
  user_id integer NOT NULL,
  opportunity_id uuid NOT NULL,
  proposal_version integer,
  event_type text NOT NULL CHECK (event_type IN (
    'source_checked','eligibility_reviewed','fit_scored','proposal_drafted',
    'owner_approved','owner_rejected','submission_authorized','submitted',
    'award_verified','funds_received'
  )),
  actor_uid text NOT NULL CHECK (length(trim(actor_uid)) BETWEEN 1 AND 256),
  evidence_reference text,
  details_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details_json) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (user_id, opportunity_id)
    REFERENCES sponsorship_opportunities(user_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (user_id, opportunity_id, proposal_version)
    REFERENCES jerry_sponsorship_proposal_versions(user_id, opportunity_id, proposal_version)
    ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS jerry_sponsorship_review_events_history_idx
  ON jerry_sponsorship_review_events(user_id, opportunity_id, created_at DESC, event_id);

CREATE OR REPLACE FUNCTION jerry_reject_sponsorship_history_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Sponsorship proposal versions and review events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS jerry_sponsorship_proposal_versions_immutable
  ON jerry_sponsorship_proposal_versions;
CREATE TRIGGER jerry_sponsorship_proposal_versions_immutable
  BEFORE UPDATE OR DELETE ON jerry_sponsorship_proposal_versions
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_sponsorship_history_mutation();
DROP TRIGGER IF EXISTS jerry_sponsorship_review_events_immutable
  ON jerry_sponsorship_review_events;
CREATE TRIGGER jerry_sponsorship_review_events_immutable
  BEFORE UPDATE OR DELETE ON jerry_sponsorship_review_events
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_sponsorship_history_mutation();
