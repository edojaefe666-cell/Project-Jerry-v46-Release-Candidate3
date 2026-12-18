CREATE TABLE IF NOT EXISTS seo_content_editorial_events (
  id text PRIMARY KEY,
  draft_id text NOT NULL REFERENCES seo_content_draft_records(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_uid text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('review_requested','approved_for_publishing','publication_authorized','revision_created','evidence_attested')),
  revision_number integer,
  details jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS seo_content_editorial_events_owner_draft_idx
  ON seo_content_editorial_events (user_id, draft_id, created_at);
