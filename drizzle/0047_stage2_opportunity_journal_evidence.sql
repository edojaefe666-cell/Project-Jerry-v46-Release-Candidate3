-- Add independently verified settlement evidence and token precision before opportunity journal posting.
ALTER TABLE sponsorship_opportunities
  ADD COLUMN IF NOT EXISTS settlement_reference text,
  ADD COLUMN IF NOT EXISTS settlement_evidence_sha256 text
    CHECK (settlement_evidence_sha256 IS NULL OR settlement_evidence_sha256 ~ '^[a-f0-9]{64}$'),
  ADD COLUMN IF NOT EXISTS settlement_verified_at timestamptz;

ALTER TABLE sponsorship_opportunities
  DROP CONSTRAINT IF EXISTS sponsorship_opportunities_settlement_evidence_required;
ALTER TABLE sponsorship_opportunities
  ADD CONSTRAINT sponsorship_opportunities_settlement_evidence_required
  CHECK (status NOT IN ('settled','reconciled','closed') OR
    (settlement_reference IS NOT NULL AND settlement_evidence_sha256 IS NOT NULL
     AND settlement_verified_at IS NOT NULL));

ALTER TABLE airdrop_claims
  ADD COLUMN IF NOT EXISTS token_decimals smallint
    CHECK (token_decimals IS NULL OR token_decimals BETWEEN 0 AND 36),
  ADD COLUMN IF NOT EXISTS journal_entry_ref text;

ALTER TABLE airdrop_claims
  DROP CONSTRAINT IF EXISTS airdrop_claims_verified_precision_required;
ALTER TABLE airdrop_claims
  ADD CONSTRAINT airdrop_claims_verified_precision_required
  CHECK (status NOT IN ('onchain_verified','reconciled') OR token_decimals IS NOT NULL);
