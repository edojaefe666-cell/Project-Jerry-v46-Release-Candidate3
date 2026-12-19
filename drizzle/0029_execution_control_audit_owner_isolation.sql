-- Stage 2AZ.3.8E: isolate the SECURITY DEFINER audit trigger from control-plane privileges.
-- The audit trigger owner is a dedicated NOLOGIN role with append-only access.
DO $jerry$
DECLARE
  audit_owner record;
  migration_is_superuser boolean;
BEGIN
  SELECT rolsuper INTO migration_is_superuser
    FROM pg_catalog.pg_roles
   WHERE rolname = current_user;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles
     WHERE rolname = 'jerry_execution_control_audit_owner'
  ) THEN
    IF migration_is_superuser THEN
      CREATE ROLE jerry_execution_control_audit_owner NOLOGIN;
    ELSE
      RAISE EXCEPTION 'Prerequisite: provision NOLOGIN role jerry_execution_control_audit_owner and grant it to the migration principal before applying migration 0029.';
    END IF;
  END IF;

  SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
    INTO audit_owner
    FROM pg_catalog.pg_roles
   WHERE rolname = 'jerry_execution_control_audit_owner';

  IF audit_owner.rolcanlogin
     OR audit_owner.rolsuper
     OR audit_owner.rolcreatedb
     OR audit_owner.rolcreaterole
     OR audit_owner.rolreplication
     OR audit_owner.rolbypassrls THEN
    RAISE EXCEPTION 'jerry_execution_control_audit_owner must be a restricted NOLOGIN role.';
  END IF;

  IF NOT pg_catalog.pg_has_role(current_user, 'jerry_execution_control_audit_owner', 'SET') THEN
    RAISE EXCEPTION 'Migration principal must be able to SET ROLE jerry_execution_control_audit_owner before applying migration 0029.';
  END IF;

  IF NOT migration_is_superuser
     AND (current_user = 'jerry_runtime'
          OR pg_catalog.pg_has_role(current_user, 'jerry_runtime', 'MEMBER')) THEN
    RAISE EXCEPTION 'Migration 0029 must run as a separate migration principal, not a runtime role.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_auth_members
     WHERE member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_execution_control_audit_owner')
  ) THEN
    RAISE EXCEPTION 'jerry_execution_control_audit_owner must not inherit privileges from another role.';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_catalog.pg_auth_members m
      JOIN pg_catalog.pg_roles member_role ON member_role.oid = m.member
     WHERE m.roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_execution_control_audit_owner')
       AND member_role.rolname <> current_user
  ) THEN
    RAISE EXCEPTION 'Only the migration principal may be a member of jerry_execution_control_audit_owner.';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_catalog.pg_class c
     WHERE c.relnamespace = 'public'::regnamespace
       AND c.relname IN ('jerry_execution_control', 'jerry_execution_control_audit', 'jerry_emergency_stop_requests')
       AND c.relowner = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_execution_control_audit_owner')
  ) OR (SELECT nspowner FROM pg_catalog.pg_namespace WHERE nspname = 'public')
       = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_execution_control_audit_owner')
    OR EXISTS (
      SELECT 1 FROM pg_catalog.pg_database
       WHERE datdba = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_execution_control_audit_owner')
    ) THEN
    RAISE EXCEPTION 'Audit-owner role must not own protected tables, the public schema, or an application database.';
  END IF;

  -- Check effective privileges, including grants inherited through PUBLIC.
  -- A direct REVOKE from this role cannot remove a PUBLIC grant.
  IF pg_catalog.has_schema_privilege('jerry_execution_control_audit_owner', 'public', 'CREATE')
     OR pg_catalog.has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control', 'INSERT')
     OR pg_catalog.has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control', 'SELECT')
     OR pg_catalog.has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control', 'UPDATE')
     OR pg_catalog.has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control', 'DELETE')
     OR pg_catalog.has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control', 'TRUNCATE')
     OR pg_catalog.has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control', 'REFERENCES')
     OR pg_catalog.has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control', 'TRIGGER')
     OR pg_catalog.has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit', 'INSERT')
     OR pg_catalog.has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit', 'SELECT')
     OR pg_catalog.has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit', 'UPDATE')
     OR pg_catalog.has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit', 'DELETE')
     OR pg_catalog.has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit', 'TRUNCATE')
     OR pg_catalog.has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit', 'REFERENCES')
     OR pg_catalog.has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit', 'TRIGGER')
     OR pg_catalog.has_sequence_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit_id_seq', 'USAGE')
     OR pg_catalog.has_sequence_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit_id_seq', 'SELECT')
     OR pg_catalog.has_sequence_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit_id_seq', 'UPDATE') THEN
    RAISE EXCEPTION 'Audit-owner role has unexpected effective privileges before migration 0029.';
  END IF;
END;
$jerry$;

-- Strip any pre-existing direct grants before assigning the exact audit role.
REVOKE ALL ON TABLE public.jerry_execution_control
  FROM jerry_execution_control_audit_owner;
REVOKE ALL ON TABLE public.jerry_execution_control_audit
  FROM jerry_execution_control_audit_owner;
REVOKE ALL ON SEQUENCE public.jerry_execution_control_audit_id_seq
  FROM jerry_execution_control_audit_owner;

REVOKE ALL ON TABLE public.jerry_execution_control_audit
  FROM jerry_execution_control_owner;
REVOKE ALL ON SEQUENCE public.jerry_execution_control_audit_id_seq
  FROM jerry_execution_control_owner;

GRANT USAGE ON SCHEMA public TO jerry_execution_control_audit_owner;
GRANT INSERT ON TABLE public.jerry_execution_control_audit
  TO jerry_execution_control_audit_owner;
GRANT USAGE ON SEQUENCE public.jerry_execution_control_audit_id_seq
  TO jerry_execution_control_audit_owner;

GRANT CREATE ON SCHEMA public TO jerry_execution_control_audit_owner;
ALTER FUNCTION public.audit_jerry_execution_control_transition()
  OWNER TO jerry_execution_control_audit_owner;
REVOKE CREATE ON SCHEMA public FROM jerry_execution_control_audit_owner;

REVOKE ALL ON FUNCTION public.audit_jerry_execution_control_transition()
  FROM PUBLIC;
REVOKE ALL ON FUNCTION public.audit_jerry_execution_control_transition()
  FROM jerry_runtime;
