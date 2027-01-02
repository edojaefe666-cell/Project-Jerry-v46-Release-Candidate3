-- Durable owner-scoped sales follow-up drafts. Drafts are not messages and cannot be sent.
CREATE TABLE IF NOT EXISTS jerry_gsc_sales_follow_up_drafts (
  owner_uid text NOT NULL,
  draft_id text NOT NULL,
  prospect_id text NOT NULL,
  idempotency_key text NOT NULL CHECK (length(btrim(idempotency_key)) BETWEEN 8 AND 128),
  evidence_fingerprint char(64) NOT NULL CHECK (evidence_fingerprint ~ '^[a-f0-9]{64}$'),
  business_name text NOT NULL CHECK (length(btrim(business_name)) BETWEEN 1 AND 160),
  recipient_name text,
  subject text NOT NULL CHECK (length(btrim(subject)) BETWEEN 1 AND 240),
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 8000),
  permission_status text NOT NULL CHECK (permission_status IN ('unknown','opted_in','opted_out','public_business_contact')),
  review_status text NOT NULL DEFAULT 'pending'
    CHECK (review_status IN ('pending','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by_uid text,
  review_note text,
  PRIMARY KEY (owner_uid, draft_id),
  UNIQUE (owner_uid, idempotency_key),
  FOREIGN KEY (owner_uid, prospect_id)
    REFERENCES jerry_gsc_prospects(owner_uid, prospect_id) ON DELETE RESTRICT,
  CHECK (
    (review_status = 'pending' AND reviewed_at IS NULL AND reviewed_by_uid IS NULL)
    OR (review_status IN ('approved','rejected') AND reviewed_at IS NOT NULL AND reviewed_by_uid = owner_uid)
  ),
  CHECK (review_note IS NULL OR length(review_note) <= 1000)
);

CREATE INDEX IF NOT EXISTS jerry_gsc_sales_follow_up_drafts_review_idx
  ON jerry_gsc_sales_follow_up_drafts(owner_uid, review_status, created_at DESC);

CREATE TABLE IF NOT EXISTS jerry_gsc_sales_follow_up_draft_events (
  event_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  draft_id text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('created','approved','rejected')),
  actor_uid text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_uid, draft_id)
    REFERENCES jerry_gsc_sales_follow_up_drafts(owner_uid, draft_id) ON DELETE RESTRICT,
  CHECK (actor_uid = owner_uid)
);

CREATE INDEX IF NOT EXISTS jerry_gsc_sales_follow_up_draft_events_history_idx
  ON jerry_gsc_sales_follow_up_draft_events(owner_uid, draft_id, created_at DESC);

CREATE OR REPLACE FUNCTION jerry_reject_gsc_sales_follow_up_draft_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'GSC sales follow-up draft events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS jerry_gsc_sales_follow_up_draft_events_immutable
  ON jerry_gsc_sales_follow_up_draft_events;
CREATE TRIGGER jerry_gsc_sales_follow_up_draft_events_immutable
  BEFORE UPDATE OR DELETE ON jerry_gsc_sales_follow_up_draft_events
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_gsc_sales_follow_up_draft_event_mutation();

CREATE OR REPLACE FUNCTION jerry_guard_gsc_sales_follow_up_draft_review()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.owner_uid <> NEW.owner_uid OR OLD.draft_id <> NEW.draft_id
     OR OLD.prospect_id <> NEW.prospect_id OR OLD.idempotency_key <> NEW.idempotency_key
     OR OLD.evidence_fingerprint <> NEW.evidence_fingerprint OR OLD.business_name <> NEW.business_name
     OR OLD.recipient_name IS DISTINCT FROM NEW.recipient_name OR OLD.subject <> NEW.subject
     OR OLD.body <> NEW.body OR OLD.permission_status <> NEW.permission_status
     OR OLD.created_at <> NEW.created_at OR OLD.review_status <> 'pending'
     OR NEW.review_status NOT IN ('approved','rejected')
     OR NEW.reviewed_by_uid <> OLD.owner_uid OR NEW.reviewed_at IS NULL THEN
    RAISE EXCEPTION 'GSC sales follow-up draft permits only one owner review decision';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS jerry_gsc_sales_follow_up_draft_review_guard
  ON jerry_gsc_sales_follow_up_drafts;
CREATE TRIGGER jerry_gsc_sales_follow_up_draft_review_guard
  BEFORE UPDATE ON jerry_gsc_sales_follow_up_drafts
  FOR EACH ROW EXECUTE FUNCTION jerry_guard_gsc_sales_follow_up_draft_review();
