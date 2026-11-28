-- Jerry Online Phone: owner-scoped telephony state and encrypted communication metadata.
-- This migration provisions NO phone number, provider account, network gateway or paid service.
-- Message/voicemail content must be encrypted before persistence; raw provider payloads are never stored.

CREATE TABLE IF NOT EXISTS jerry_phone_service_configs (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider IN ('twilio')),
  status text NOT NULL CHECK (status IN (
    'unconfigured','awaiting_owner_approval','provisioning','active','suspended','released'
  )),
  number_type text NOT NULL CHECK (number_type = 'uk_mobile'),
  phone_number_e164 text,
  provider_number_sid text,
  voice_enabled boolean NOT NULL DEFAULT false,
  sms_enabled boolean NOT NULL DEFAULT false,
  voicemail_enabled boolean NOT NULL DEFAULT false,
  activation_approval_id text,
  activation_approved_at timestamptz,
  activated_at timestamptz,
  released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT jerry_phone_active_number_required CHECK (
    status <> 'active' OR (
      phone_number_e164 ~ '^\\+447[0-9]{9}$'
      AND provider_number_sid IS NOT NULL
      AND activation_approval_id IS NOT NULL
      AND activation_approved_at IS NOT NULL
      AND activated_at IS NOT NULL
      AND voice_enabled = true
      AND sms_enabled = true
    )
  ),
  CONSTRAINT jerry_phone_number_format CHECK (
    phone_number_e164 IS NULL OR phone_number_e164 ~ '^\\+447[0-9]{9}$'
  ),
  CONSTRAINT jerry_phone_provider_sid_unique UNIQUE(provider, provider_number_sid)
);
CREATE UNIQUE INDEX IF NOT EXISTS jerry_phone_one_live_config_per_owner
  ON jerry_phone_service_configs(user_id)
  WHERE status IN ('awaiting_owner_approval','provisioning','active','suspended');

CREATE TABLE IF NOT EXISTS jerry_phone_device_presence (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  device_registration_id text NOT NULL REFERENCES device_registrations(id) ON DELETE RESTRICT,
  connection_state text NOT NULL CHECK (connection_state IN ('online','connecting','offline')),
  last_heartbeat_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, device_registration_id)
);
CREATE INDEX IF NOT EXISTS jerry_phone_presence_owner_heartbeat
  ON jerry_phone_device_presence(user_id,last_heartbeat_at DESC);

-- Provider callback inbox stores hashes and event identifiers only, never raw payloads,
-- authorization headers, message bodies, call audio, or provider secrets.
CREATE TABLE IF NOT EXISTS jerry_phone_webhook_inbox (
  id text PRIMARY KEY,
  provider text NOT NULL CHECK (provider = 'twilio'),
  provider_event_key text NOT NULL,
  payload_sha256 text NOT NULL CHECK (payload_sha256 ~ '^[a-f0-9]{64}$'),
  signature_verified boolean NOT NULL,
  processing_status text NOT NULL CHECK (processing_status IN ('received','processed','rejected')),
  rejection_code text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE(provider,provider_event_key),
  CHECK (processing_status <> 'processed' OR signature_verified = true)
);
CREATE INDEX IF NOT EXISTS jerry_phone_webhook_status
  ON jerry_phone_webhook_inbox(processing_status,received_at);

CREATE TABLE IF NOT EXISTS jerry_phone_messages (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  phone_config_id text NOT NULL REFERENCES jerry_phone_service_configs(id) ON DELETE RESTRICT,
  provider_message_sid text NOT NULL UNIQUE,
  direction text NOT NULL CHECK (direction IN ('inbound','outbound')),
  from_number_ciphertext text NOT NULL,
  to_number_ciphertext text NOT NULL,
  body_ciphertext text NOT NULL,
  encryption_key_version integer NOT NULL CHECK (encryption_key_version > 0),
  delivery_status text NOT NULL CHECK (delivery_status IN (
    'received','queued','sending','sent','delivered','undelivered','failed'
  )),
  segment_count integer CHECK (segment_count IS NULL OR segment_count > 0),
  provider_error_code text,
  received_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  retention_until timestamptz NOT NULL,
  UNIQUE(user_id,id)
);
CREATE INDEX IF NOT EXISTS jerry_phone_messages_owner_recent
  ON jerry_phone_messages(user_id,received_at DESC);

CREATE TABLE IF NOT EXISTS jerry_phone_calls (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  phone_config_id text NOT NULL REFERENCES jerry_phone_service_configs(id) ON DELETE RESTRICT,
  provider_call_sid text NOT NULL UNIQUE,
  direction text NOT NULL CHECK (direction IN ('inbound','outbound')),
  from_number_ciphertext text NOT NULL,
  to_number_ciphertext text NOT NULL,
  call_status text NOT NULL CHECK (call_status IN (
    'queued','ringing','in_progress','completed','busy','no_answer','failed','canceled'
  )),
  duration_seconds integer CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  started_at timestamptz,
  ended_at timestamptz,
  voicemail_storage_object_id text REFERENCES storage_objects(id) ON DELETE RESTRICT,
  voicemail_duration_seconds integer CHECK (
    voicemail_duration_seconds IS NULL OR voicemail_duration_seconds >= 0
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id,id),
  CHECK (ended_at IS NULL OR started_at IS NOT NULL),
  CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE INDEX IF NOT EXISTS jerry_phone_calls_owner_recent
  ON jerry_phone_calls(user_id,created_at DESC);

-- Immutable audit facts for provider callbacks and call/message lifecycle transitions.
CREATE TABLE IF NOT EXISTS jerry_phone_audit_events (
  id text PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  phone_config_id text NOT NULL REFERENCES jerry_phone_service_configs(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN (
    'number_configured','activation_requested','activation_approved','activated',
    'suspended','released','inbound_call','outbound_call_requested','call_status_changed',
    'inbound_sms','outbound_sms_requested','sms_status_changed','voicemail_saved',
    'device_online','device_offline','provider_webhook_rejected'
  )),
  subject_id text,
  event_sha256 text NOT NULL CHECK (event_sha256 ~ '^[a-f0-9]{64}$'),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS jerry_phone_audit_owner_recent
  ON jerry_phone_audit_events(user_id,occurred_at DESC);

CREATE OR REPLACE FUNCTION jerry_reject_phone_audit_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry phone audit events are append-only.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_phone_audit_immutable ON jerry_phone_audit_events;
CREATE TRIGGER jerry_phone_audit_immutable
  BEFORE UPDATE OR DELETE ON jerry_phone_audit_events
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_phone_audit_mutation();

CREATE OR REPLACE FUNCTION jerry_reject_phone_message_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry phone message records are immutable; append a delivery event instead.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_phone_messages_immutable ON jerry_phone_messages;
CREATE TRIGGER jerry_phone_messages_immutable
  BEFORE UPDATE OR DELETE ON jerry_phone_messages
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_phone_message_mutation();
