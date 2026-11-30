-- Permit provider delivery-state updates while keeping message content immutable.
DROP TRIGGER IF EXISTS jerry_phone_messages_immutable ON jerry_phone_messages;
DROP FUNCTION IF EXISTS jerry_reject_phone_message_mutation();

CREATE OR REPLACE FUNCTION jerry_protect_phone_message_content()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.phone_config_id IS DISTINCT FROM OLD.phone_config_id
     OR NEW.provider_message_sid IS DISTINCT FROM OLD.provider_message_sid
     OR NEW.direction IS DISTINCT FROM OLD.direction
     OR NEW.from_number_ciphertext IS DISTINCT FROM OLD.from_number_ciphertext
     OR NEW.to_number_ciphertext IS DISTINCT FROM OLD.to_number_ciphertext
     OR NEW.body_ciphertext IS DISTINCT FROM OLD.body_ciphertext
     OR NEW.encryption_key_version IS DISTINCT FROM OLD.encryption_key_version
     OR NEW.received_at IS DISTINCT FROM OLD.received_at
     OR NEW.retention_until IS DISTINCT FROM OLD.retention_until
  THEN
    RAISE EXCEPTION 'Jerry phone message identity and encrypted content are immutable.';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER jerry_phone_messages_content_immutable
  BEFORE UPDATE ON jerry_phone_messages
  FOR EACH ROW EXECUTE FUNCTION jerry_protect_phone_message_content();
