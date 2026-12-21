-- One-time buyer access to an owner-approved GSC order. The bearer token is never stored.
CREATE TABLE IF NOT EXISTS jerry_gsc_buyer_checkout_tokens (
  token_digest char(64) PRIMARY KEY CHECK (token_digest ~ '^[a-f0-9]{64}$'),
  owner_uid text NOT NULL,
  order_id text NOT NULL,
  status text NOT NULL DEFAULT 'issued'
    CHECK (status IN ('issued','initializing','checkout_ready','needs_review','revoked')),
  expires_at timestamptz NOT NULL,
  payment_order_id text,
  issued_by_uid text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jerry_gsc_buyer_checkout_owner_order_fk
    FOREIGN KEY (owner_uid,order_id)
    REFERENCES jerry_gsc_commerce_orders(owner_uid,order_id)
    ON DELETE RESTRICT,
  CONSTRAINT jerry_gsc_buyer_checkout_issuer_check
    CHECK (length(btrim(issued_by_uid)) BETWEEN 1 AND 256),
  CONSTRAINT jerry_gsc_buyer_checkout_payment_id_check
    CHECK (payment_order_id IS NULL OR length(btrim(payment_order_id)) BETWEEN 1 AND 128),
  CONSTRAINT jerry_gsc_buyer_checkout_ready_check
    CHECK (status <> 'checkout_ready' OR payment_order_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS jerry_gsc_buyer_checkout_one_active_order_uq
  ON jerry_gsc_buyer_checkout_tokens(owner_uid,order_id)
  WHERE status IN ('issued','initializing','checkout_ready','needs_review');

CREATE INDEX IF NOT EXISTS jerry_gsc_buyer_checkout_expiry_idx
  ON jerry_gsc_buyer_checkout_tokens(expires_at)
  WHERE status='issued';

CREATE TABLE IF NOT EXISTS jerry_gsc_buyer_checkout_token_events (
  event_id text PRIMARY KEY,
  token_digest char(64) NOT NULL REFERENCES jerry_gsc_buyer_checkout_tokens(token_digest) ON DELETE RESTRICT,
  owner_uid text NOT NULL,
  order_id text NOT NULL,
  actor_uid text NOT NULL,
  event_type text NOT NULL
    CHECK (event_type IN ('issued','revoked','checkout_claimed','checkout_ready','needs_review')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details)='object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (owner_uid,order_id)
    REFERENCES jerry_gsc_commerce_orders(owner_uid,order_id) ON DELETE RESTRICT,
  CHECK (length(btrim(actor_uid)) BETWEEN 1 AND 256)
);

CREATE INDEX IF NOT EXISTS jerry_gsc_buyer_checkout_token_events_order_idx
  ON jerry_gsc_buyer_checkout_token_events(owner_uid,order_id,created_at DESC,event_id);


CREATE OR REPLACE FUNCTION jerry_validate_gsc_buyer_checkout_payment_binding()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  payment_owner_uid text;
  order_offer_id text;
  order_amount bigint;
  order_currency text;
  order_status text;
  order_terms_version text;
  order_approval_ref text;
BEGIN
  IF NEW.payment_order_id IS NULL THEN RETURN NEW; END IF;
  SELECT u.uid,o.offer_id,o.amount_minor_units,o.currency,o.status,o.terms_version,o.owner_approval_ref
    INTO payment_owner_uid,order_offer_id,order_amount,order_currency,order_status,order_terms_version,order_approval_ref
    FROM jerry_gsc_commerce_orders o
    JOIN users u ON u.uid=o.owner_uid
   WHERE o.owner_uid=NEW.owner_uid AND o.order_id=NEW.order_id;
  IF payment_owner_uid IS NULL THEN
    RAISE EXCEPTION 'Buyer checkout token owner or order could not be resolved';
  END IF;
  IF order_status <> 'awaiting_payment' OR order_approval_ref IS NULL OR NOT EXISTS (
    SELECT 1 FROM payment_orders p
     WHERE p.id=NEW.payment_order_id AND p.user_id=(SELECT id FROM users WHERE uid=NEW.owner_uid)
       AND p.provider='flutterwave'
       AND p.deliverable_reference='gsc-offer:' || order_offer_id
       AND p.amount_minor_units=order_amount AND p.currency=order_currency
       AND p.metadata_json->>'offerId'=order_offer_id
       AND p.metadata_json->>'acceptedTermsVersion'=order_terms_version
  ) THEN
    RAISE EXCEPTION 'Buyer checkout payment order does not match owner, offer, amount and currency';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_gsc_buyer_checkout_payment_binding_guard
  ON jerry_gsc_buyer_checkout_tokens;
CREATE TRIGGER jerry_gsc_buyer_checkout_payment_binding_guard
  BEFORE INSERT OR UPDATE OF payment_order_id,owner_uid,order_id
  ON jerry_gsc_buyer_checkout_tokens
  FOR EACH ROW EXECUTE FUNCTION jerry_validate_gsc_buyer_checkout_payment_binding();

CREATE OR REPLACE FUNCTION jerry_validate_gsc_buyer_checkout_token_event_owner()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE token_owner text; token_order text;
BEGIN
  SELECT owner_uid,order_id INTO token_owner,token_order
    FROM jerry_gsc_buyer_checkout_tokens WHERE token_digest=NEW.token_digest;
  IF token_owner IS NULL OR token_owner<>NEW.owner_uid OR token_order<>NEW.order_id THEN
    RAISE EXCEPTION 'Buyer checkout token event owner does not match its token';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_gsc_buyer_checkout_token_event_owner_guard
  ON jerry_gsc_buyer_checkout_token_events;
CREATE TRIGGER jerry_gsc_buyer_checkout_token_event_owner_guard
  BEFORE INSERT OR UPDATE OF token_digest,owner_uid,order_id
  ON jerry_gsc_buyer_checkout_token_events
  FOR EACH ROW EXECUTE FUNCTION jerry_validate_gsc_buyer_checkout_token_event_owner();

CREATE OR REPLACE FUNCTION jerry_reject_gsc_buyer_checkout_token_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'GSC buyer checkout token events are append-only';
END;
$$;

DROP TRIGGER IF EXISTS jerry_gsc_buyer_checkout_token_events_immutable
  ON jerry_gsc_buyer_checkout_token_events;
CREATE TRIGGER jerry_gsc_buyer_checkout_token_events_immutable
  BEFORE UPDATE OR DELETE ON jerry_gsc_buyer_checkout_token_events
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_gsc_buyer_checkout_token_event_mutation();
