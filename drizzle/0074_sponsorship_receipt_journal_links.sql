-- Durable linkage from an immutable provider-verified sponsorship receipt to its journal posting.
-- Reconciliation remains a separate evidence-backed lifecycle transition.
CREATE UNIQUE INDEX IF NOT EXISTS jerry_sponsorship_review_events_owner_opportunity_event_uidx
  ON jerry_sponsorship_review_events(user_id, opportunity_id, event_id);

CREATE TABLE IF NOT EXISTS jerry_sponsorship_receipt_journal_links (
  user_id integer NOT NULL,
  opportunity_id uuid NOT NULL,
  receipt_event_id uuid NOT NULL,
  journal_entry_id bigint NOT NULL,
  evidence_sha256 char(64) NOT NULL CHECK (evidence_sha256 ~ '^[a-f0-9]{64}$'),
  amount_minor_units bigint NOT NULL CHECK (amount_minor_units > 0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, receipt_event_id),
  UNIQUE (user_id, journal_entry_id),
  FOREIGN KEY (user_id, opportunity_id)
    REFERENCES sponsorship_opportunities(user_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (user_id, opportunity_id, receipt_event_id)
    REFERENCES jerry_sponsorship_review_events(user_id, opportunity_id, event_id) ON DELETE RESTRICT,
  FOREIGN KEY (user_id, journal_entry_id)
    REFERENCES journal_entries(user_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS jerry_sponsorship_receipt_journal_links_opportunity_idx
  ON jerry_sponsorship_receipt_journal_links(user_id, opportunity_id, created_at DESC);
