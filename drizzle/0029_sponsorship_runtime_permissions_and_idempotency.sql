-- S4.34: least-privilege runtime access and payload-bound sponsorship idempotency.
-- This migration is additive; migration 0028 remains immutable.
-- payload_hash is nullable for pre-service rows. The service computes SHA-256
-- over its canonical, validated request and safely binds legacy rows on exact replay.

ALTER TABLE public.jerry_sponsorship_submissions
  ADD COLUMN IF NOT EXISTS payload_hash varchar(64);

DO $$
DECLARE
  runtime_role oid;
  runtime_login record;
BEGIN
  SELECT oid INTO runtime_role
    FROM pg_catalog.pg_roles
   WHERE rolname = 'jerry_runtime';

  IF runtime_role IS NULL THEN
    RAISE EXCEPTION 'Required role jerry_runtime is missing.';
  END IF;

  -- Revoke only grants to PUBLIC and the dedicated runtime role. Do not revoke
  -- ACLs from shared group roles, which could unexpectedly affect other apps.
  EXECUTE 'REVOKE ALL ON TABLE public.jerry_sponsorship_submissions FROM PUBLIC';
  EXECUTE 'REVOKE ALL ON TABLE public.jerry_sponsorship_submissions FROM jerry_runtime';
  EXECUTE 'GRANT SELECT, INSERT ON TABLE public.jerry_sponsorship_submissions TO jerry_runtime';

  IF EXISTS (
    SELECT 1
      FROM pg_catalog.pg_class relation
      JOIN pg_catalog.pg_roles owner_role ON owner_role.oid = relation.relowner
     WHERE relation.oid = 'public.jerry_sponsorship_submissions'::regclass
       AND owner_role.rolname = 'jerry_runtime'
  ) THEN
    RAISE EXCEPTION 'jerry_runtime must not own jerry_sponsorship_submissions.';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_catalog.pg_roles
     WHERE rolname = 'jerry_runtime'
       AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'jerry_runtime must not have elevated role attributes.';
  END IF;

  -- PostgreSQL ACLs are additive: there is no DENY privilege. Fail closed
  -- instead of revoking a shared parent/group role and affecting unrelated users.
  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'DELETE')
     OR pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'TRUNCATE')
     OR pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'REFERENCES')
     OR pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'TRIGGER') THEN
    RAISE EXCEPTION 'jerry_runtime inherits unauthorized sponsorship-table privileges; remove the unsafe grant or membership before migration.';
  END IF;

  FOR runtime_login IN
    WITH RECURSIVE runtime_logins(role_oid) AS (
      SELECT membership.member
        FROM pg_catalog.pg_auth_members membership
       WHERE membership.roleid = runtime_role
      UNION
      SELECT membership.member
        FROM pg_catalog.pg_auth_members membership
        JOIN runtime_logins parent_role ON membership.roleid = parent_role.role_oid
    )
    SELECT DISTINCT member_role.rolname
      FROM pg_catalog.pg_roles member_role
     WHERE member_role.oid IN (SELECT role_oid FROM runtime_logins)
  LOOP
    IF pg_catalog.has_table_privilege(runtime_login.rolname,
         'public.jerry_sponsorship_submissions', 'UPDATE')
       OR pg_catalog.has_table_privilege(runtime_login.rolname,
         'public.jerry_sponsorship_submissions', 'DELETE')
       OR pg_catalog.has_table_privilege(runtime_login.rolname,
         'public.jerry_sponsorship_submissions', 'TRUNCATE')
       OR pg_catalog.has_table_privilege(runtime_login.rolname,
         'public.jerry_sponsorship_submissions', 'REFERENCES')
       OR pg_catalog.has_table_privilege(runtime_login.rolname,
         'public.jerry_sponsorship_submissions', 'TRIGGER') THEN
      RAISE EXCEPTION 'Runtime login % has an additional sponsorship-table privilege; remove its direct grant before migration.', runtime_login.rolname;
    END IF;
  END LOOP;
END;
$$;

ALTER TABLE public.jerry_sponsorship_submissions
  ADD CONSTRAINT jerry_sponsorship_payload_hash_format_check
  CHECK (payload_hash IS NULL OR payload_hash ~ '^[0-9a-f]{64}$');
