-- Append-only owner acknowledgement records for repeated wallet journal failures.
-- Composite ownership FK prevents an acknowledgement from binding another user's event.
-- Acknowledgement is an audit event only; it never mutates the outbox financial payload.
CREATE UNIQUE INDEX IF NOT EXISTS wallet_journal_outbox_owner_id_unique
  ON wallet_journal_outbox(user_id, id);
CREATE TABLE IF NOT EXISTS wallet_journal_outbox_reviews (
  id bigserial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  outbox_id bigint NOT NULL,
  reviewed_by_uid text NOT NULL REFERENCES users(uid),
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wallet_journal_outbox_reviews_one_ack_per_event UNIQUE (user_id, outbox_id),
  CONSTRAINT wallet_journal_outbox_reviews_owner_event_fk
    FOREIGN KEY (user_id, outbox_id)
    REFERENCES wallet_journal_outbox(user_id, id)
);
CREATE INDEX IF NOT EXISTS wallet_journal_outbox_reviews_owner_event_idx
  ON wallet_journal_outbox_reviews(user_id, outbox_id, reviewed_at DESC, id DESC);

-- Acknowledgement history is immutable at the database layer.
CREATE OR REPLACE FUNCTION reject_wallet_journal_review_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Wallet journal review audit records are append-only.';
END;
$$;
DROP TRIGGER IF EXISTS wallet_journal_outbox_reviews_immutable ON wallet_journal_outbox_reviews;
CREATE TRIGGER wallet_journal_outbox_reviews_immutable
  BEFORE UPDATE OR DELETE ON wallet_journal_outbox_reviews
  FOR EACH ROW EXECUTE FUNCTION reject_wallet_journal_review_mutation();
