-- Owner-only classification of already verified provider receipts into goals and ventures.
-- The financial event itself is immutable; attribution changes are append-only audit facts.
CREATE TABLE IF NOT EXISTS jerry_business_financial_event_attribution_audit (
  id bigserial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  financial_event_id text NOT NULL REFERENCES jerry_business_financial_events(id) ON DELETE RESTRICT,
  request_key text NOT NULL CHECK (length(trim(request_key)) BETWEEN 1 AND 120),
  previous_goal_id text,
  previous_venture_id text,
  goal_id text,
  venture_id text,
  action text NOT NULL CHECK (action IN ('attributed','reassigned')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (goal_id IS NOT NULL OR venture_id IS NOT NULL),
  UNIQUE (user_id, financial_event_id, request_key)
);

CREATE INDEX IF NOT EXISTS jerry_business_event_attribution_owner_event_idx
  ON jerry_business_financial_event_attribution_audit
    (user_id, financial_event_id, created_at DESC, id DESC);

CREATE OR REPLACE FUNCTION jerry_reject_business_event_attribution_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry provider revenue attribution is append-only; add a correction event instead.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_business_event_attribution_immutable
  ON jerry_business_financial_event_attribution_audit;
CREATE TRIGGER jerry_business_event_attribution_immutable
  BEFORE UPDATE OR DELETE ON jerry_business_financial_event_attribution_audit
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_business_event_attribution_mutation();
