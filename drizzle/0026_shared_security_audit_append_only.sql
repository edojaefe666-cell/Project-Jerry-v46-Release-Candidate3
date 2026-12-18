-- Protect every shared security audit stream from mutation after insertion.
-- Runtime principals may read and append records, but cannot rewrite history.

CREATE OR REPLACE FUNCTION public.reject_shared_security_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'Shared security audit records are append-only.'
    USING ERRCODE = '55000';
END;
$$;

REVOKE ALL ON FUNCTION public.reject_shared_security_audit_mutation() FROM PUBLIC;

DO $$
DECLARE
  audit_table text;
  audit_sequence text;
  runtime_member record;
  migration_is_superuser boolean;
BEGIN
  SELECT rolsuper INTO migration_is_superuser
    FROM pg_catalog.pg_roles
   WHERE rolname = current_user;

  FOREACH audit_table IN ARRAY ARRAY[
    'jerry_security_audit',
    'jerry_security_approval_audit',
    'jerry_security_legacy_audit_archive'
  ] LOOP
    IF to_regclass(format('public.%I', audit_table)) IS NULL THEN
      RAISE EXCEPTION 'Required shared audit table public.% is missing.', audit_table;
    END IF;

    IF NOT migration_is_superuser AND EXISTS (
      SELECT 1
        FROM pg_catalog.pg_class protected
       WHERE protected.relnamespace = 'public'::regnamespace
         AND protected.relname = audit_table
         AND (
           protected.relowner = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
           OR protected.relowner IN (
             SELECT membership.member
               FROM pg_catalog.pg_auth_members membership
              WHERE membership.roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
           )
         )
    ) THEN
      RAISE EXCEPTION 'Runtime role and its login members must not own protected audit table public.%.', audit_table;
    END IF;

    EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.%I FROM PUBLIC', audit_table);
    EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.%I FROM jerry_runtime', audit_table);
    EXECUTE format('GRANT SELECT, INSERT ON TABLE public.%I TO jerry_runtime', audit_table);

    -- Remove direct grants too; revoking from the group role alone would not
    -- cancel privileges granted independently to an application login.
    FOR runtime_member IN
      SELECT app_role.rolname
        FROM pg_catalog.pg_auth_members membership
        JOIN pg_catalog.pg_roles app_role ON app_role.oid = membership.member
       WHERE membership.roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
    LOOP
      EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.%I FROM %I', audit_table, runtime_member.rolname);
    END LOOP;

    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', audit_table || '_reject_update_delete', audit_table);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.reject_shared_security_audit_mutation()',
      audit_table || '_reject_update_delete', audit_table
    );
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', audit_table || '_reject_truncate', audit_table);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.reject_shared_security_audit_mutation()',
      audit_table || '_reject_truncate', audit_table
    );
  END LOOP;

  FOREACH audit_sequence IN ARRAY ARRAY[
    'jerry_security_audit_seq_seq',
    'jerry_security_approval_audit_seq_seq',
    'jerry_security_legacy_audit_archive_id_seq'
  ] LOOP
    IF to_regclass(format('public.%I', audit_sequence)) IS NULL THEN
      RAISE EXCEPTION 'Required shared audit sequence public.% is missing.', audit_sequence;
    END IF;
    EXECUTE format('REVOKE ALL ON SEQUENCE public.%I FROM PUBLIC', audit_sequence);
    EXECUTE format('REVOKE ALL ON SEQUENCE public.%I FROM jerry_runtime', audit_sequence);
    EXECUTE format('GRANT USAGE ON SEQUENCE public.%I TO jerry_runtime', audit_sequence);
    FOR runtime_member IN
      SELECT app_role.rolname
        FROM pg_catalog.pg_auth_members membership
        JOIN pg_catalog.pg_roles app_role ON app_role.oid = membership.member
       WHERE membership.roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
    LOOP
      EXECUTE format('REVOKE ALL ON SEQUENCE public.%I FROM %I', audit_sequence, runtime_member.rolname);
    END LOOP;
  END LOOP;
END;
$$;
