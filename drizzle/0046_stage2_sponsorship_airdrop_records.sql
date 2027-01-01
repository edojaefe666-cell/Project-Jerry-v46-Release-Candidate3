-- Stage 2: owner-scoped sponsorship and free-airdrop opportunity evidence.
-- Tracking only: no applications, wallet signing, claims, token transfers or money movement.
CREATE TABLE IF NOT EXISTS sponsorship_opportunities (
 id uuid PRIMARY KEY,
 user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 idempotency_key text NOT NULL,
 sponsor_name text NOT NULL CHECK (length(trim(sponsor_name)) BETWEEN 1 AND 200),
 program_name text NOT NULL CHECK (length(trim(program_name)) BETWEEN 1 AND 240),
 source_url text NOT NULL CHECK (source_url ~ '^https://'),
 opportunity_type text NOT NULL CHECK (opportunity_type IN ('sponsorship','grant','donation','prize')),
 geography text,
 deadline_at timestamptz,
 eligibility_status text NOT NULL DEFAULT 'unknown' CHECK (eligibility_status IN ('unknown','eligible','ineligible','needs_review')),
 status text NOT NULL DEFAULT 'discovered' CHECK (status IN ('discovered','qualified','prepared','owner_approved','submitted','awarded','pledged','received','settled','reconciled','closed','rejected','expired')),
 amount_minor_units bigint CHECK (amount_minor_units IS NULL OR amount_minor_units > 0),
 currency text CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
 restrictions_json jsonb NOT NULL DEFAULT '{}'::jsonb,
 deliverables_json jsonb NOT NULL DEFAULT '[]'::jsonb,
 owner_approval_audit_ref text,
 submission_reference text,
 award_evidence_sha256 text CHECK (award_evidence_sha256 IS NULL OR award_evidence_sha256 ~ '^[a-f0-9]{64}$'),
 receipt_evidence_sha256 text CHECK (receipt_evidence_sha256 IS NULL OR receipt_evidence_sha256 ~ '^[a-f0-9]{64}$'),
 journal_entry_ref text,
 received_at timestamptz,
 reconciled_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(user_id,idempotency_key),
 UNIQUE(user_id,id),
 CHECK ((amount_minor_units IS NULL) = (currency IS NULL)),
 CHECK (status NOT IN ('received','settled','reconciled','closed') OR (receipt_evidence_sha256 IS NOT NULL AND received_at IS NOT NULL)),
 CHECK (status NOT IN ('settled','reconciled','closed') OR journal_entry_ref IS NOT NULL),
 CHECK (status NOT IN ('reconciled','closed') OR reconciled_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS sponsorship_opportunities_owner_status_idx ON sponsorship_opportunities(user_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS sponsorship_opportunities_owner_deadline_idx ON sponsorship_opportunities(user_id,deadline_at);

CREATE TABLE IF NOT EXISTS airdrop_campaigns (
 id uuid PRIMARY KEY,
 user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 idempotency_key text NOT NULL,
 project_name text NOT NULL CHECK (length(trim(project_name)) BETWEEN 1 AND 200),
 official_source_url text NOT NULL CHECK (official_source_url ~ '^https://'),
 token_symbol text,
 token_contract text,
 network_id text,
 campaign_starts_at timestamptz,
 campaign_ends_at timestamptz,
 eligibility_status text NOT NULL DEFAULT 'unknown' CHECK (eligibility_status IN ('unknown','eligible','ineligible','needs_review')),
 status text NOT NULL DEFAULT 'discovered' CHECK (status IN ('discovered','source_verified','eligibility_pending','eligible','ineligible','owner_review','owner_authorized','claim_pending','received_pending_verification','onchain_verified','reconciled','rejected','expired','failed')),
 claim_conditions_json jsonb NOT NULL DEFAULT '{}'::jsonb,
 risk_notes_json jsonb NOT NULL DEFAULT '[]'::jsonb,
 source_verified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(user_id,idempotency_key),
 UNIQUE(user_id,id),
 CHECK (status NOT IN ('source_verified','eligibility_pending','eligible','owner_review','owner_authorized','claim_pending','received_pending_verification','onchain_verified','reconciled') OR source_verified_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS airdrop_campaigns_owner_status_idx ON airdrop_campaigns(user_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS airdrop_claims (
 id uuid PRIMARY KEY,
 user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 campaign_id uuid NOT NULL,
 wallet_address text,
 transaction_hash text,
 token_contract text,
 network_id text,
 token_amount_numeric numeric(78,0),
 confirmations integer CHECK (confirmations IS NULL OR confirmations >= 0),
 finality_verified_at timestamptz,
 token_evidence_sha256 text CHECK (token_evidence_sha256 IS NULL OR token_evidence_sha256 ~ '^[a-f0-9]{64}$'),
 valuation_minor_units bigint CHECK (valuation_minor_units IS NULL OR valuation_minor_units >= 0),
 valuation_currency text CHECK (valuation_currency IS NULL OR valuation_currency ~ '^[A-Z]{3}$'),
 valuation_source_url text,
 valuation_observed_at timestamptz,
 status text NOT NULL DEFAULT 'claim_pending' CHECK (status IN ('claim_pending','submitted_by_owner','received_pending_verification','onchain_verified','reconciled','failed','rejected','reorg_review')),
 owner_authorization_audit_ref text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(user_id,campaign_id) REFERENCES airdrop_campaigns(user_id,id),
 UNIQUE(user_id,id),
 CHECK ((valuation_minor_units IS NULL) = (valuation_currency IS NULL)),
 CHECK (status NOT IN ('onchain_verified','reconciled') OR
   (transaction_hash IS NOT NULL AND token_contract IS NOT NULL AND network_id IS NOT NULL
    AND token_amount_numeric > 0 AND confirmations > 0 AND finality_verified_at IS NOT NULL
    AND token_evidence_sha256 IS NOT NULL)),
 CHECK (status <> 'reconciled' OR
   (valuation_minor_units IS NOT NULL AND valuation_source_url IS NOT NULL AND valuation_observed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS airdrop_claims_owner_status_idx ON airdrop_claims(user_id,status,created_at DESC);
