CREATE TABLE IF NOT EXISTS seo_content_draft_revisions (
  id text PRIMARY KEY,
  draft_id text NOT NULL REFERENCES seo_content_draft_records(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  revision_number integer NOT NULL CHECK (revision_number > 0),
  draft_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT seo_content_draft_revisions_draft_revision_unique UNIQUE (draft_id, revision_number)
);
CREATE INDEX IF NOT EXISTS seo_content_draft_revisions_owner_draft_idx
  ON seo_content_draft_revisions (user_id, draft_id, revision_number);
