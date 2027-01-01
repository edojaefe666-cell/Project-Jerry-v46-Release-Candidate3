-- Durable, explicitly owner-enabled schedule for read-only opportunity discovery.
CREATE TABLE IF NOT EXISTS jerry_opportunity_monitor_schedules (
  id uuid PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  interests_json jsonb NOT NULL CHECK (jsonb_typeof(interests_json)='array' AND jsonb_array_length(interests_json) BETWEEN 1 AND 20),
  available_capital_usd numeric(18,2) NOT NULL DEFAULT 0 CHECK (available_capital_usd >= 0),
  interval_seconds integer NOT NULL DEFAULT 86400 CHECK (interval_seconds BETWEEN 86400 AND 2592000),
  next_run_at timestamptz NOT NULL DEFAULT now(),
  last_run_at timestamptz,
  last_run_status text CHECK (last_run_status IS NULL OR last_run_status IN ('completed','failed','cancelled')),
  lease_token uuid,
  lease_until timestamptz,
  consecutive_failures integer NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id),
  CHECK ((lease_token IS NULL) = (lease_until IS NULL))
);
CREATE INDEX IF NOT EXISTS jerry_opportunity_monitor_due_idx
  ON jerry_opportunity_monitor_schedules(enabled,next_run_at,lease_until);

CREATE TABLE IF NOT EXISTS jerry_opportunity_monitor_runs (
  id uuid PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  schedule_id uuid NOT NULL REFERENCES jerry_opportunity_monitor_schedules(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('running','completed','failed','cancelled')),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  result_json jsonb,
  error_code text,
  error_summary text,
  source_count integer NOT NULL DEFAULT 0 CHECK (source_count >= 0),
  opportunity_count integer NOT NULL DEFAULT 0 CHECK (opportunity_count >= 0),
  UNIQUE(user_id,id),
  CHECK ((status='running') = (finished_at IS NULL))
);
CREATE INDEX IF NOT EXISTS jerry_opportunity_monitor_runs_owner_started_idx
  ON jerry_opportunity_monitor_runs(user_id,started_at DESC);
