CREATE TABLE IF NOT EXISTS seo_audit_records (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  page_url text NOT NULL CHECK (char_length(page_url) BETWEEN 1 AND 2048),
  score integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  grade text NOT NULL CHECK (grade IN ('A', 'B', 'C', 'D', 'F')),
  evidence_coverage integer NOT NULL CHECK (evidence_coverage BETWEEN 0 AND 100),
  audit_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS seo_audit_records_owner_created_idx
  ON seo_audit_records(user_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS seo_audit_records_owner_url_created_idx
  ON seo_audit_records(user_id, page_url, created_at DESC);
