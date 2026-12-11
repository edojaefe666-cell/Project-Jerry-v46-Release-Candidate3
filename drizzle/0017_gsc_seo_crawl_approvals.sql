CREATE TABLE IF NOT EXISTS jerry_gsc_seo_crawl_approvals (
  owner_uid text NOT NULL,
  approval_id text NOT NULL,
  canonical_url text NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'revoked', 'expired')),
  approved_by_uid text NOT NULL,
  approved_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  max_requests integer NOT NULL CHECK (max_requests BETWEEN 1 AND 100),
  requests_used integer NOT NULL DEFAULT 0 CHECK (requests_used >= 0 AND requests_used <= max_requests),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_uid, approval_id),
  CHECK (approved_by_uid = owner_uid),
  CHECK (expires_at > approved_at),
  CHECK ((status = 'revoked' AND revoked_at IS NOT NULL) OR status <> 'revoked')
);

CREATE INDEX IF NOT EXISTS jerry_gsc_seo_crawl_approvals_active_idx
  ON jerry_gsc_seo_crawl_approvals (owner_uid, expires_at, approval_id)
  WHERE status = 'active';
