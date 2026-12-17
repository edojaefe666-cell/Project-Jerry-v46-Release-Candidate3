-- Durable owner-isolated research refresh queue; references only, no research contents or credentials.
CREATE TABLE IF NOT EXISTS jerry_research_refresh_jobs (
 id uuid PRIMARY KEY, owner_uid text NOT NULL CHECK(length(owner_uid) BETWEEN 1 AND 256),
 review_id text NOT NULL CHECK(length(review_id) BETWEEN 1 AND 160), topic text NOT NULL CHECK(length(topic) BETWEEN 1 AND 240),
 idempotency_key text NOT NULL CHECK(length(idempotency_key) BETWEEN 1 AND 160),
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','leased','succeeded','failed','cancelled')),
 attempt_count integer NOT NULL DEFAULT 0 CHECK(attempt_count >= 0), max_attempts integer NOT NULL DEFAULT 4 CHECK(max_attempts BETWEEN 1 AND 10),
 available_at timestamptz NOT NULL DEFAULT now(), lease_token uuid, lease_until timestamptz,
 last_error text CHECK(last_error IS NULL OR length(last_error) <= 1000),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz,
 UNIQUE(owner_uid,idempotency_key),
 CHECK ((status='leased') = (lease_token IS NOT NULL AND lease_until IS NOT NULL)),
 CHECK ((status IN ('succeeded','failed','cancelled')) = (completed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS jerry_research_refresh_jobs_ready ON jerry_research_refresh_jobs(owner_uid,available_at,created_at) WHERE status='queued';
CREATE INDEX IF NOT EXISTS jerry_research_refresh_jobs_lease ON jerry_research_refresh_jobs(lease_until) WHERE status='leased';
CREATE INDEX IF NOT EXISTS jerry_research_refresh_jobs_owner_history ON jerry_research_refresh_jobs(owner_uid,created_at DESC,id DESC);
