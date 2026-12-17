-- S4.20: owner-scoped, evidence-backed pending sponsorship submissions.
-- This stage records offers only. It does not accept obligations, pledge funds,
-- recognize revenue, settle money, or authorize outreach or spending.

CREATE UNIQUE INDEX IF NOT EXISTS storage_objects_id_user_id_unique
  ON storage_objects(id, user_id);

CREATE TABLE IF NOT EXISTS jerry_sponsorship_submissions (
  id text PRIMARY KEY,
  owner_user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sponsor_name varchar(160) NOT NULL
    CHECK (length(btrim(sponsor_name)) BETWEEN 1 AND 160),
  amount numeric(20,4) NOT NULL CHECK (amount > 0),
  currency_code varchar(3) NOT NULL
    CHECK (currency_code ~ '^[A-Z]{3}$'),
  purpose text NOT NULL
    CHECK (length(btrim(purpose)) BETWEEN 5 AND 1000),
  terms_json jsonb NOT NULL
    CHECK (jsonb_typeof(terms_json) = 'object'),
  evidence_object_id text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status = 'pending'),
  idempotency_key varchar(128) NOT NULL
    CHECK (length(btrim(idempotency_key)) BETWEEN 1 AND 128),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jerry_sponsorship_evidence_owner_fk
    FOREIGN KEY (evidence_object_id, owner_user_id)
    REFERENCES storage_objects(id, user_id)
    ON DELETE RESTRICT,
  CONSTRAINT jerry_sponsorship_owner_idempotency_unique
    UNIQUE (owner_user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS jerry_sponsorship_owner_created_idx
  ON jerry_sponsorship_submissions(owner_user_id, created_at DESC);

COMMENT ON TABLE jerry_sponsorship_submissions IS
  'Owner-scoped pending sponsorship submissions; not accepted obligations, settled funds, or revenue.';
COMMENT ON COLUMN jerry_sponsorship_submissions.status IS
  'Pending-only in this stage. Pledge and settlement lifecycle requires later approved transitions.';
COMMENT ON COLUMN jerry_sponsorship_submissions.evidence_object_id IS
  'Must reference a storage object belonging to the same owner_user_id.';
