-- Stable mapping from the authenticated Firebase owner account to Jerry's UUID tenant boundary.
CREATE TABLE IF NOT EXISTS jerry_owner_tenants (
  owner_user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  tenant_id uuid NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION jerry_reject_owner_tenant_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry owner tenant mapping is immutable.';
END;
$$;

DROP TRIGGER IF EXISTS jerry_owner_tenant_mapping_immutable ON jerry_owner_tenants;
CREATE TRIGGER jerry_owner_tenant_mapping_immutable
  BEFORE UPDATE OR DELETE ON jerry_owner_tenants
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_owner_tenant_mutation();
