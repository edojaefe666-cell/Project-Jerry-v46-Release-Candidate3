-- Immutable owner-scoped snapshots of sponsorship revenue-recognition reviews.
-- Caller-supplied evidence is explicitly untrusted; records cannot authorize journal posting.
CREATE TABLE IF NOT EXISTS jerry_sponsorship_revenue_recognition_reviews (
  review_id uuid PRIMARY KEY,
  user_id integer NOT NULL,
  opportunity_id uuid NOT NULL,
  agreement_reference text NOT NULL CHECK (length(trim(agreement_reference)) BETWEEN 1 AND 2048),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  deferred_balance_minor_units bigint NOT NULL CHECK (deferred_balance_minor_units >= 0),
  proposed_recognition_minor_units bigint CHECK (proposed_recognition_minor_units IS NULL OR proposed_recognition_minor_units >= 0),
  decision_status text NOT NULL CHECK (decision_status IN ('eligible_for_owner_review','blocked')),
  blockers_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(blockers_json) = 'array'),
  evidence_snapshot_json jsonb NOT NULL CHECK (jsonb_typeof(evidence_snapshot_json) = 'object'),
  evidence_snapshot_sha256 char(64) NOT NULL CHECK (evidence_snapshot_sha256 ~ '^[a-f0-9]{64}$'),
  evidence_trust_status text NOT NULL DEFAULT 'caller_supplied_unverified'
    CHECK (evidence_trust_status = 'caller_supplied_unverified'),
  journal_posting_authorized boolean NOT NULL DEFAULT false CHECK (journal_posting_authorized = false),
  actor_uid text NOT NULL CHECK (length(trim(actor_uid)) BETWEEN 1 AND 256),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, opportunity_id, evidence_snapshot_sha256),
  FOREIGN KEY (user_id, opportunity_id)
    REFERENCES sponsorship_opportunities(user_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS jerry_sponsorship_revenue_recognition_reviews_recent_idx
  ON jerry_sponsorship_revenue_recognition_reviews(user_id, opportunity_id, created_at DESC);
CREATE OR REPLACE FUNCTION jerry_reject_sponsorship_recognition_review_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Sponsorship revenue-recognition review snapshots are append-only';
END;
$$;
DROP TRIGGER IF EXISTS jerry_sponsorship_revenue_recognition_reviews_immutable
  ON jerry_sponsorship_revenue_recognition_reviews;
CREATE TRIGGER jerry_sponsorship_revenue_recognition_reviews_immutable
  BEFORE UPDATE OR DELETE ON jerry_sponsorship_revenue_recognition_reviews
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_sponsorship_recognition_review_mutation();
