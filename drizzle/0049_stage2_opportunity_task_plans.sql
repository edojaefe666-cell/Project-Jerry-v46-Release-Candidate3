-- Durable owner-scoped plans produced by the recurring opportunity workflow.
-- Preparation records only; no provider or wallet execution.
CREATE TABLE IF NOT EXISTS jerry_opportunity_tasks (
 id uuid PRIMARY KEY,user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 opportunity_id text NOT NULL CHECK(length(opportunity_id) BETWEEN 1 AND 200),
 opportunity_type text NOT NULL CHECK(opportunity_type IN ('paid_work','productized_service','sponsorship','grant','affiliate','free_airdrop','other')),
 action text NOT NULL CHECK(action IN ('verify_official_source','assess_eligibility','prepare_offer','prepare_sponsorship_proposal','prepare_grant_application','review_airdrop_requirements','research_opportunity')),
 idempotency_key char(64) NOT NULL CHECK(idempotency_key ~ '^[a-f0-9]{64}$'),
 title text NOT NULL CHECK(length(title) BETWEEN 1 AND 240),
 status text NOT NULL CHECK(status IN ('ready','blocked','completed','cancelled')),blocked_reason text,
 source_urls_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(source_urls_json)='array'),
 country_availability_json jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(country_availability_json)='array'),
 upfront_cost_usd numeric(18,2) CHECK(upfront_cost_usd IS NULL OR upfront_cost_usd>=0),
 requires_owner_approval boolean NOT NULL DEFAULT false,external_side_effect boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(user_id,id),UNIQUE(user_id,idempotency_key),CHECK(requires_owner_approval=false AND external_side_effect=false)
);
CREATE INDEX IF NOT EXISTS jerry_opportunity_tasks_owner_created_idx ON jerry_opportunity_tasks(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS jerry_opportunity_tasks_owner_status_idx ON jerry_opportunity_tasks(user_id,status,created_at DESC);
CREATE TABLE IF NOT EXISTS jerry_opportunity_task_events (
 id bigserial PRIMARY KEY,user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,task_id uuid NOT NULL,
 event_type text NOT NULL CHECK(event_type IN ('planned','deduplicated')),
 event_json jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(event_json)='object'),created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(user_id,task_id) REFERENCES jerry_opportunity_tasks(user_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS jerry_opportunity_task_events_owner_task_idx ON jerry_opportunity_task_events(user_id,task_id,created_at);
