CREATE TABLE IF NOT EXISTS jerry_book_patch_review_decisions (
  owner_uid text NOT NULL,
  proposal_id text NOT NULL,
  proposal_sha256 text NOT NULL CHECK (proposal_sha256 ~ '^[a-f0-9]{64}$'),
  decision text NOT NULL CHECK (decision IN ('approved_for_code_review', 'rejected')),
  decided_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_uid, proposal_id)
);

CREATE TABLE IF NOT EXISTS jerry_book_patch_deliveries (
  owner_uid text NOT NULL,
  delivery_id text NOT NULL,
  proposal_id text NOT NULL,
  proposal_sha256 text NOT NULL CHECK (proposal_sha256 ~ '^[a-f0-9]{64}$'),
  status text NOT NULL CHECK (status IN ('blocked', 'prepared_for_owner_review')),
  delivery_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_uid, delivery_id),
  FOREIGN KEY (owner_uid, proposal_id)
    REFERENCES jerry_book_patch_review_decisions(owner_uid, proposal_id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS jerry_book_patch_deliveries_owner_created_idx
  ON jerry_book_patch_deliveries(owner_uid, created_at DESC);
