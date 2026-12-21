-- Durable, owner-scoped queue and immutable retrieval evidence for approved prospect research.
CREATE TABLE IF NOT EXISTS jerry_gsc_seo_prospect_refresh_jobs (
  job_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  prospect_id text NOT NULL,
  approval_id text NOT NULL CHECK (length(btrim(approval_id)) BETWEEN 8 AND 128),
  canonical_url text NOT NULL CHECK (length(btrim(canonical_url)) BETWEEN 1 AND 2048),
  idempotency_key text NOT NULL CHECK (length(btrim(idempotency_key)) BETWEEN 8 AND 160),
  request_hash char(64) NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','claimed','retry_wait','completed','failed','blocked')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 5),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_owner text,
  lease_expires_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  FOREIGN KEY (owner_uid,prospect_id) REFERENCES jerry_gsc_prospects(owner_uid,prospect_id),
  FOREIGN KEY (owner_uid,approval_id) REFERENCES jerry_gsc_seo_crawl_approvals(owner_uid,approval_id) ON DELETE RESTRICT,
  UNIQUE (owner_uid,idempotency_key),
  UNIQUE (owner_uid,job_id),
  CHECK (
    (status='claimed' AND lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)
    OR (status<>'claimed' AND lease_owner IS NULL AND lease_expires_at IS NULL)
  ),
  CHECK ((status='completed' AND completed_at IS NOT NULL) OR (status<>'completed' AND completed_at IS NULL))
);
CREATE INDEX IF NOT EXISTS jerry_gsc_seo_refresh_claim_idx
  ON jerry_gsc_seo_prospect_refresh_jobs(owner_uid,available_at,created_at)
  WHERE status IN ('queued','retry_wait','claimed');

CREATE TABLE IF NOT EXISTS jerry_gsc_seo_prospect_retrieval_evidence (
  evidence_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  prospect_id text NOT NULL,
  job_id text NOT NULL,
  attempt_number integer NOT NULL CHECK (attempt_number BETWEEN 1 AND 5),
  requested_url text NOT NULL,
  retrieved_url text NOT NULL,
  http_status smallint NOT NULL CHECK (http_status=200),
  observed_at timestamptz NOT NULL,
  bytes_received integer NOT NULL CHECK (bytes_received BETWEEN 1 AND 1048576),
  content_sha256 char(64) NOT NULL CHECK (content_sha256 ~ '^[a-f0-9]{64}$'),
  extracted_summary text NOT NULL CHECK (length(btrim(extracted_summary)) BETWEEN 12 AND 1800),
  redirects_followed smallint NOT NULL CHECK (redirects_followed BETWEEN 0 AND 3),
  verification_status text NOT NULL CHECK (verification_status IN ('verified','verification_failed')),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_uid,prospect_id) REFERENCES jerry_gsc_prospects(owner_uid,prospect_id),
  FOREIGN KEY (owner_uid,job_id) REFERENCES jerry_gsc_seo_prospect_refresh_jobs(owner_uid,job_id) ON DELETE RESTRICT,
  UNIQUE (job_id,attempt_number),
  CHECK ((verification_status='verified' AND verified_at IS NOT NULL) OR
         (verification_status='verification_failed' AND verified_at IS NULL))
);
CREATE INDEX IF NOT EXISTS jerry_gsc_seo_retrieval_history_idx
  ON jerry_gsc_seo_prospect_retrieval_evidence(owner_uid,prospect_id,observed_at DESC);

CREATE TABLE IF NOT EXISTS jerry_gsc_seo_prospect_refresh_events (
  event_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  job_id text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('enqueued','claimed','retrieved','verified','retry_scheduled','failed','blocked')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_uid,job_id) REFERENCES jerry_gsc_seo_prospect_refresh_jobs(owner_uid,job_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS jerry_gsc_seo_refresh_events_idx
  ON jerry_gsc_seo_prospect_refresh_events(owner_uid,job_id,created_at,event_id);

CREATE OR REPLACE FUNCTION jerry_reject_gsc_seo_retrieval_evidence_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'SEO retrieval evidence is immutable';
END;
$$;
DROP TRIGGER IF EXISTS jerry_gsc_seo_retrieval_evidence_immutable ON jerry_gsc_seo_prospect_retrieval_evidence;
CREATE TRIGGER jerry_gsc_seo_retrieval_evidence_immutable
  BEFORE UPDATE OR DELETE ON jerry_gsc_seo_prospect_retrieval_evidence
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_gsc_seo_retrieval_evidence_mutation();

CREATE OR REPLACE FUNCTION jerry_reject_gsc_seo_refresh_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'SEO prospect refresh events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS jerry_gsc_seo_refresh_events_immutable ON jerry_gsc_seo_prospect_refresh_events;
CREATE TRIGGER jerry_gsc_seo_refresh_events_immutable
  BEFORE UPDATE OR DELETE ON jerry_gsc_seo_prospect_refresh_events
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_gsc_seo_refresh_event_mutation();
