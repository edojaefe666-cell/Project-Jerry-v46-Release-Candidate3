-- Stage 2: durable, owner-scoped financial payment and payout evidence.
-- Storage only: no provider credentials, webhooks, live charges, or payouts.
CREATE TABLE IF NOT EXISTS payment_orders (
 id uuid PRIMARY KEY, user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 idempotency_key text NOT NULL, customer_reference text, deliverable_reference text NOT NULL,
 provider text NOT NULL, provider_account_ref text, provider_payment_ref text, checkout_reference text,
 amount_minor_units bigint NOT NULL CHECK (amount_minor_units > 0),
 currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
 status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','checkout_pending','provider_confirmed','settled','ledger_posted','reconciled','cancelled','refunded','disputed')),
 metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (user_id,idempotency_key), UNIQUE (user_id,id),
 UNIQUE (provider,provider_account_ref,provider_payment_ref)
);
CREATE INDEX IF NOT EXISTS payment_orders_owner_created_idx ON payment_orders(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS payment_orders_owner_status_idx ON payment_orders(user_id,status);
CREATE TABLE IF NOT EXISTS payment_provider_events (
 id bigserial PRIMARY KEY, user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 provider text NOT NULL, provider_account_ref text NOT NULL, provider_event_id text NOT NULL,
 provider_payment_ref text, payment_order_id uuid, event_type text NOT NULL,
 raw_body_sha256 text NOT NULL CHECK (raw_body_sha256 ~ '^[a-f0-9]{64}$'),
 signature_verified boolean NOT NULL DEFAULT false, received_at timestamptz NOT NULL DEFAULT now(),
 processed_at timestamptz, processing_status text NOT NULL DEFAULT 'received'
 CHECK (processing_status IN ('received','verified','processed','rejected','review')), rejection_reason text,
 FOREIGN KEY (user_id,payment_order_id) REFERENCES payment_orders(user_id,id),
 UNIQUE (provider,provider_account_ref,provider_event_id), UNIQUE (user_id,id)
);
CREATE INDEX IF NOT EXISTS payment_provider_events_owner_status_idx ON payment_provider_events(user_id,processing_status,received_at);
CREATE TABLE IF NOT EXISTS payment_settlements (
 id uuid PRIMARY KEY, user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 payment_order_id uuid NOT NULL, provider text NOT NULL, provider_account_ref text NOT NULL,
 provider_settlement_ref text NOT NULL, gross_minor_units bigint NOT NULL CHECK (gross_minor_units > 0),
 fee_minor_units bigint NOT NULL CHECK (fee_minor_units >= 0), net_minor_units bigint NOT NULL CHECK (net_minor_units > 0),
 currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
 evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[a-f0-9]{64}$'),
 independently_verified_at timestamptz NOT NULL, reconciled_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (user_id,payment_order_id) REFERENCES payment_orders(user_id,id),
 CHECK (gross_minor_units-fee_minor_units=net_minor_units),
 UNIQUE (provider,provider_account_ref,provider_settlement_ref), UNIQUE (user_id,payment_order_id)
);
CREATE TABLE IF NOT EXISTS payout_requests (
 id uuid PRIMARY KEY, user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 idempotency_key text NOT NULL, provider text NOT NULL, provider_account_ref text NOT NULL,
 destination_token_ref text NOT NULL, amount_minor_units bigint NOT NULL CHECK (amount_minor_units > 0),
 currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
 status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','owner_approved','submitted','paid','failed','cancelled','review')),
 owner_approved_at timestamptz, owner_approval_audit_ref text, provider_payout_ref text,
 provider_evidence_sha256 text CHECK (provider_evidence_sha256 IS NULL OR provider_evidence_sha256 ~ '^[a-f0-9]{64}$'),
 provider_paid_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (user_id,idempotency_key), UNIQUE (provider,provider_account_ref,provider_payout_ref), UNIQUE (user_id,id)
);
CREATE INDEX IF NOT EXISTS payout_requests_owner_status_idx ON payout_requests(user_id,status,created_at DESC);
-- Reserve funds in the same transaction that locks reconciled-balance source rows.
CREATE TABLE IF NOT EXISTS payout_reservations (
 id uuid PRIMARY KEY, user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 payout_request_id uuid NOT NULL, amount_minor_units bigint NOT NULL CHECK (amount_minor_units > 0),
 currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
 status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','consumed','released')),
 created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz,
 FOREIGN KEY (user_id,payout_request_id) REFERENCES payout_requests(user_id,id),
 UNIQUE (user_id,payout_request_id)
);
CREATE INDEX IF NOT EXISTS payout_reservations_owner_status_idx ON payout_reservations(user_id,currency,status);
