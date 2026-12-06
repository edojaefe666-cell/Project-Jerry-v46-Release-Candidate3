-- Append-only owner acknowledgement records for repeated wallet journal failures.
-- Acknowledgement is an audit event only; it never mutates the outbox financial payload.
CREATE TABLE IF NOT EXISTS wallet_journal_outbox_reviews (
  id bigserial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  outbox_id bigint NOT NULL REFERENCES wallet_journal_outbox(id),
  reviewed_by_uid text NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wallet_journal_outbox_reviews_owner_event_idx
  ON wallet_journal_outbox_reviews(user_id, outbox_id, reviewed_at DESC, id DESC);
