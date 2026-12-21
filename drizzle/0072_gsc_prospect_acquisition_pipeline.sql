-- Owner-scoped prospect evidence and funnel history inside the existing GSC customer pipeline.
-- Contact permission is recorded as evidence, never inferred from a public source or a prospect record.
CREATE TABLE IF NOT EXISTS jerry_gsc_prospects (
  owner_uid text NOT NULL,
  prospect_id text NOT NULL,
  source_type text NOT NULL CHECK (source_type IN ('public_web','inbound','referral','interview','partner','community')),
  source_reference text NOT NULL CHECK (length(trim(source_reference)) BETWEEN 1 AND 2048),
  source_observed_at timestamptz NOT NULL,
  evidence_summary text NOT NULL CHECK (length(trim(evidence_summary)) BETWEEN 12 AND 2000),
  confidence_score smallint NOT NULL CHECK (confidence_score BETWEEN 0 AND 100),
  country_code char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  customer_segment text NOT NULL CHECK (length(trim(customer_segment)) BETWEEN 1 AND 160),
  buyer_problem text NOT NULL CHECK (length(trim(buyer_problem)) BETWEEN 8 AND 1000),
  stage text NOT NULL DEFAULT 'researched'
    CHECK (stage IN ('researched','qualified','engaged','opportunity','converted','disqualified')),
  contact_email_hmac_sha256 char(64)
    CHECK (contact_email_hmac_sha256 IS NULL OR contact_email_hmac_sha256 ~ '^[0-9a-f]{64}$'),
  contact_permission_status text NOT NULL DEFAULT 'unknown'
    CHECK (contact_permission_status IN ('unknown','opted_in','opted_out','public_business_contact')),
  contact_permission_evidence_ref text,
  contact_permission_recorded_at timestamptz,
  suppressed boolean NOT NULL DEFAULT false,
  next_action text CHECK (next_action IS NULL OR length(trim(next_action)) <= 500),
  customer_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_uid, prospect_id),
  FOREIGN KEY (owner_uid, customer_id)
    REFERENCES jerry_gsc_customers(owner_uid, customer_id),
  CHECK (
    (contact_permission_status = 'opted_in' AND contact_permission_evidence_ref IS NOT NULL
      AND length(trim(contact_permission_evidence_ref)) BETWEEN 1 AND 256
      AND contact_permission_recorded_at IS NOT NULL AND suppressed = false)
    OR contact_permission_status <> 'opted_in'
  ),
  CHECK (contact_permission_status <> 'opted_out' OR suppressed = true),
  CHECK ((stage = 'converted' AND customer_id IS NOT NULL) OR (stage <> 'converted' AND customer_id IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS jerry_gsc_prospects_owner_email_hmac_uq
  ON jerry_gsc_prospects(owner_uid, contact_email_hmac_sha256)
  WHERE contact_email_hmac_sha256 IS NOT NULL;
CREATE INDEX IF NOT EXISTS jerry_gsc_prospects_owner_stage_recent_idx
  ON jerry_gsc_prospects(owner_uid, stage, updated_at DESC);

CREATE TABLE IF NOT EXISTS jerry_gsc_prospect_events (
  event_id text PRIMARY KEY,
  owner_uid text NOT NULL,
  prospect_id text NOT NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'researched','qualified','engaged','opportunity','disqualified',
    'permission_recorded','suppressed','updated'
  )),
  actor_uid text NOT NULL,
  evidence_reference text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_uid, prospect_id)
    REFERENCES jerry_gsc_prospects(owner_uid, prospect_id)
);
CREATE INDEX IF NOT EXISTS jerry_gsc_prospect_events_history_idx
  ON jerry_gsc_prospect_events(owner_uid, prospect_id, created_at DESC, event_id);

CREATE OR REPLACE FUNCTION jerry_reject_gsc_prospect_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Global Sales prospect events are append-only';
END;
$$;
DROP TRIGGER IF EXISTS jerry_gsc_prospect_events_immutable ON jerry_gsc_prospect_events;
CREATE TRIGGER jerry_gsc_prospect_events_immutable
  BEFORE UPDATE OR DELETE ON jerry_gsc_prospect_events
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_gsc_prospect_event_mutation();
