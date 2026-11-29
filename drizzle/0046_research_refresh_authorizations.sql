-- One-time, owner-scoped authorization for a single queued research refresh.
-- Monetary ceiling is stored as integer USD micros to avoid floating-point rounding.
CREATE TABLE IF NOT EXISTS jerry_research_refresh_authorizations (
 id uuid PRIMARY KEY,
 owner_uid text NOT NULL CHECK(length(owner_uid) BETWEEN 1 AND 256),
 job_id uuid NOT NULL,
 review_id text NOT NULL CHECK(length(review_id) BETWEEN 1 AND 160),
 topic_sha256 text NOT NULL CHECK(topic_sha256 ~ '^[a-f0-9]{64}$'),
 max_cost_micros bigint NOT NULL CHECK(max_cost_micros >= 0 AND max_cost_micros <= 1000000000000),
 max_operations integer NOT NULL CHECK(max_operations BETWEEN 2 AND 20),
 reserved_cost_micros bigint NOT NULL DEFAULT 0 CHECK(reserved_cost_micros >= 0),
 reserved_operations integer NOT NULL DEFAULT 0 CHECK(reserved_operations >= 0 AND reserved_operations <= max_operations),
 allowed_provider_ids jsonb NOT NULL CHECK(jsonb_typeof(allowed_provider_ids)='array' AND jsonb_array_length(allowed_provider_ids) BETWEEN 1 AND 10),
 expires_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','consumed','revoked','expired')),
 created_at timestamptz NOT NULL DEFAULT now(),
 consumed_at timestamptz,
 revoked_at timestamptz,
 UNIQUE(owner_uid,job_id),
 CHECK ((status='consumed') = (consumed_at IS NOT NULL)),
 CHECK ((status='revoked') = (revoked_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS jerry_research_refresh_authorizations_expiry
 ON jerry_research_refresh_authorizations(owner_uid,expires_at) WHERE status='active';
