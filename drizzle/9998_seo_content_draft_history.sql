CREATE TABLE IF NOT EXISTS seo_content_draft_records (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic_id text NOT NULL,
  primary_keyword text NOT NULL,
  title text NOT NULL,
  draft_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS seo_content_draft_records_owner_created_idx
  ON seo_content_draft_records (user_id, created_at, id);
CREATE INDEX IF NOT EXISTS seo_content_draft_records_owner_keyword_idx
  ON seo_content_draft_records (user_id, primary_keyword, created_at);
