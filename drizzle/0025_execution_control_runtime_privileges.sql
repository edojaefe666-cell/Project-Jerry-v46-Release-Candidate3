-- Stage 2AZ.3.8C: enforce a restricted runtime boundary for shared execution control.
-- jerry_runtime is a NOLOGIN group role; production application login roles
-- must be provisioned as members. jerry_execution_control_owner is NOLOGIN.
-- A superuser may create these credential-free roles in disposable CI databases;
-- production migration principals must use pre-provisioned roles.

DO $$
DECLARE
  runtime_role record;
  owner_role record;
  runtime_member record;
  migration_is_superuser boolean;
BEGIN
  SELECT rolsuper INTO migration_is_superuser
    FROM pg_catalog.pg_roles
   WHERE rolname = current_user;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime') THEN
    IF migration_is_superuser THEN
      CREATE ROLE jerry_runtime NOLOGIN;
    ELSE
      RAISE EXCEPTION 'Stage 2AZ.3.8C prerequisite: provision NOLOGIN group role jerry_runtime and grant the application login role membership before applying migrations.';
    END IF;
  END IF;

  SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
    INTO runtime_role
    FROM pg_catalog.pg_roles
   WHERE rolname = 'jerry_runtime';
  IF runtime_role.rolcanlogin OR runtime_role.rolsuper OR runtime_role.rolcreatedb
     OR runtime_role.rolcreaterole OR runtime_role.rolreplication OR runtime_role.rolbypassrls THEN
    RAISE EXCEPTION 'jerry_runtime must be a NOLOGIN group role without elevated role attributes.';
  END IF;
  IF current_user = 'jerry_runtime'
     OR (NOT migration_is_superuser AND pg_catalog.pg_has_role(current_user, 'jerry_runtime', 'MEMBER')) THEN
    RAISE EXCEPTION 'Migrations must use MIGRATION_DATABASE_URL with a principal separate from the jerry_runtime role.';
  END IF;
  IF NOT migration_is_superuser AND NOT EXISTS (
    SELECT 1
      FROM pg_catalog.pg_auth_members m
      JOIN pg_catalog.pg_roles app_role ON app_role.oid = m.member
     WHERE m.roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
       AND app_role.rolcanlogin
       AND app_role.rolinherit
       AND m.inherit_option
       AND NOT app_role.rolsuper
       AND NOT app_role.rolcreatedb
       AND NOT app_role.rolcreaterole
       AND NOT app_role.rolreplication
       AND NOT app_role.rolbypassrls
  ) THEN
    RAISE EXCEPTION 'At least one non-privileged INHERIT login role must be a member of jerry_runtime.';
  END IF;
  IF NOT migration_is_superuser AND EXISTS (
    SELECT 1
      FROM pg_catalog.pg_auth_members m
      JOIN pg_catalog.pg_roles app_role ON app_role.oid = m.member
     WHERE m.roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
       AND (
         NOT app_role.rolcanlogin OR NOT app_role.rolinherit OR NOT m.inherit_option
         OR app_role.rolsuper OR app_role.rolcreatedb OR app_role.rolcreaterole
         OR app_role.rolreplication OR app_role.rolbypassrls
         OR EXISTS (
           SELECT 1 FROM pg_catalog.pg_auth_members nested
            WHERE nested.member = app_role.oid
              AND nested.roleid <> (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
         )
       )
  ) THEN
    RAISE EXCEPTION 'Application login members of jerry_runtime must not have elevated attributes or additional role memberships.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_auth_members
     WHERE member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
  ) THEN
    RAISE EXCEPTION 'jerry_runtime must not inherit privileges from other roles.';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_catalog.pg_class c
     WHERE c.relname IN ('jerry_execution_control', 'jerry_execution_control_audit', 'jerry_emergency_stop_requests')
       AND c.relnamespace = 'public'::regnamespace
       AND c.relowner = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
  ) THEN
    RAISE EXCEPTION 'jerry_runtime must not own any protected execution-control table.';
  END IF;
  IF (SELECT nspowner FROM pg_catalog.pg_namespace WHERE nspname = 'public')
       = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime') THEN
    RAISE EXCEPTION 'jerry_runtime must not own the public schema.';
  END IF;
  IF pg_catalog.has_schema_privilege('jerry_runtime', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'jerry_runtime must not have CREATE privilege on the public schema; remove direct or PUBLIC CREATE grants first.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_database
     WHERE datdba = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
  ) THEN
    RAISE EXCEPTION 'jerry_runtime must not own an application database.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'jerry_execution_control_owner') THEN
    IF migration_is_superuser THEN
      CREATE ROLE jerry_execution_control_owner NOLOGIN;
    ELSE
      RAISE EXCEPTION 'Stage 2AZ.3.8C prerequisite: provision NOLOGIN role jerry_execution_control_owner and grant membership to the migration principal.';
    END IF;
  END IF;

  SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
    INTO owner_role
    FROM pg_catalog.pg_roles
   WHERE rolname = 'jerry_execution_control_owner';
  IF owner_role.rolcanlogin OR owner_role.rolsuper OR owner_role.rolcreatedb
     OR owner_role.rolcreaterole OR owner_role.rolreplication OR owner_role.rolbypassrls THEN
    RAISE EXCEPTION 'jerry_execution_control_owner must be NOLOGIN and have no elevated role attributes.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_auth_members
     WHERE member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_execution_control_owner')
  ) THEN
    RAISE EXCEPTION 'jerry_execution_control_owner must not inherit privileges from other roles.';
  END IF;
  IF NOT migration_is_superuser AND EXISTS (
    SELECT 1
      FROM pg_catalog.pg_auth_members
     WHERE roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_execution_control_owner')
       AND member <> (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user)
  ) THEN
    RAISE EXCEPTION 'Only the migration principal may be a member of jerry_execution_control_owner.';
  END IF;
  IF NOT pg_catalog.pg_has_role(current_user, 'jerry_execution_control_owner', 'MEMBER')
     AND NOT (SELECT rolsuper FROM pg_catalog.pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION 'Migration principal must be a member of jerry_execution_control_owner to transfer function ownership.';
  END IF;
  IF NOT migration_is_superuser AND EXISTS (
    SELECT 1
      FROM pg_catalog.pg_class c
     WHERE c.relname IN ('jerry_execution_control', 'jerry_execution_control_audit', 'jerry_emergency_stop_requests')
       AND c.relnamespace = 'public'::regnamespace
       AND c.relowner <> (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user)
  ) THEN
    RAISE EXCEPTION 'Migration principal must own the protected execution-control tables to enforce runtime revocations safely.';
  END IF;

  IF NOT migration_is_superuser THEN
    FOR runtime_member IN
      SELECT app_role.rolname, app_role.oid
        FROM pg_catalog.pg_auth_members m
        JOIN pg_catalog.pg_roles app_role ON app_role.oid = m.member
       WHERE m.roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
    LOOP
      IF EXISTS (
        SELECT 1
          FROM pg_catalog.pg_class c
         WHERE c.relname IN ('jerry_execution_control', 'jerry_execution_control_audit', 'jerry_emergency_stop_requests')
           AND c.relnamespace = 'public'::regnamespace
           AND c.relowner = runtime_member.oid
      ) OR EXISTS (
        SELECT 1 FROM pg_catalog.pg_database WHERE datdba = runtime_member.oid
      ) OR (SELECT nspowner FROM pg_catalog.pg_namespace WHERE nspname = 'public') = runtime_member.oid
        OR pg_catalog.has_schema_privilege(runtime_member.rolname, 'public', 'CREATE') THEN
        RAISE EXCEPTION 'Runtime login role % must not own protected objects or have public-schema CREATE.', runtime_member.rolname;
      END IF;

      EXECUTE format('REVOKE ALL ON TABLE public.jerry_execution_control FROM %I', runtime_member.rolname);
      EXECUTE format('REVOKE ALL ON TABLE public.jerry_execution_control_audit FROM %I', runtime_member.rolname);
      EXECUTE format('REVOKE ALL ON TABLE public.jerry_emergency_stop_requests FROM %I', runtime_member.rolname);
      EXECUTE format('REVOKE ALL ON SEQUENCE public.jerry_execution_control_audit_id_seq FROM %I', runtime_member.rolname);
      EXECUTE format('REVOKE ALL ON FUNCTION public.audit_jerry_execution_control_transition() FROM %I', runtime_member.rolname);
    END LOOP;
  END IF;
END;
$$;

-- Runtime can inspect the latch and maintain request receipts, but cannot
-- mutate the authoritative latch or its append-only audit stream directly.
REVOKE ALL ON TABLE public.jerry_execution_control FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.jerry_execution_control FROM jerry_runtime;
GRANT SELECT ON TABLE public.jerry_execution_control TO jerry_runtime;

REVOKE ALL ON TABLE public.jerry_execution_control_audit FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.jerry_execution_control_audit FROM jerry_runtime;
REVOKE ALL ON SEQUENCE public.jerry_execution_control_audit_id_seq FROM PUBLIC;
REVOKE ALL ON SEQUENCE public.jerry_execution_control_audit_id_seq FROM jerry_runtime;

REVOKE ALL ON TABLE public.jerry_emergency_stop_requests FROM PUBLIC;
REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.jerry_emergency_stop_requests FROM jerry_runtime;
GRANT SELECT, INSERT ON TABLE public.jerry_emergency_stop_requests TO jerry_runtime;

GRANT USAGE ON SCHEMA public TO jerry_runtime;
GRANT USAGE, CREATE ON SCHEMA public TO jerry_execution_control_owner;
GRANT SELECT, UPDATE ON TABLE public.jerry_execution_control TO jerry_execution_control_owner;

CREATE OR REPLACE FUNCTION public.jerry_lock_execution_control()
RETURNS TABLE (
  stopped boolean,
  epoch bigint,
  reason text,
  updated_by text,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  control_row public.jerry_execution_control%ROWTYPE;
BEGIN
  SELECT * INTO control_row
    FROM public.jerry_execution_control
   WHERE id = 1
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shared Jerry execution-control row is missing; execution must fail closed.';
  END IF;
  RETURN QUERY SELECT control_row.stopped, control_row.epoch, control_row.reason,
                      control_row.updated_by, control_row.updated_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.jerry_update_execution_control(
  p_stopped boolean,
  p_actor_uid text,
  p_reason text,
  p_advance_epoch_when_unchanged boolean DEFAULT false,
  p_require_stopped_for_resume boolean DEFAULT false,
  p_expected_epoch bigint DEFAULT NULL
)
RETURNS TABLE (
  stopped boolean,
  epoch bigint,
  reason text,
  updated_by text,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  control_row public.jerry_execution_control%ROWTYPE;
BEGIN
  IF length(btrim(coalesce(p_actor_uid, ''))) = 0
     OR length(btrim(coalesce(p_reason, ''))) < 5
     OR length(btrim(p_reason)) > 1000 THEN
    RAISE EXCEPTION 'A valid owner UID and reason are required for shared execution control.';
  END IF;

  SELECT * INTO control_row
    FROM public.jerry_execution_control
   WHERE id = 1
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shared Jerry execution-control row is missing; execution must fail closed.';
  END IF;

  IF p_require_stopped_for_resume THEN
    IF p_stopped OR NOT control_row.stopped THEN
      RAISE EXCEPTION 'RESUME rejected because shared execution is already running; a fresh STOP is required.';
    END IF;
    IF p_expected_epoch IS NULL OR control_row.epoch <> p_expected_epoch THEN
      RAISE EXCEPTION 'RESUME rejected because its confirmed STOP epoch is stale; reconfirm the latest STOP.';
    END IF;
  END IF;

  IF control_row.stopped = p_stopped
     AND control_row.reason = btrim(p_reason)
     AND control_row.updated_by = btrim(p_actor_uid)
     AND NOT coalesce(p_advance_epoch_when_unchanged, false) THEN
    RETURN QUERY SELECT control_row.stopped, control_row.epoch, control_row.reason,
                        control_row.updated_by, control_row.updated_at;
    RETURN;
  END IF;

  UPDATE public.jerry_execution_control AS control_target
     SET stopped = p_stopped,
         epoch = control_target.epoch + 1,
         reason = btrim(p_reason),
         updated_by = btrim(p_actor_uid),
         updated_at = now()
   WHERE control_target.id = 1
   RETURNING control_target.* INTO control_row;

  RETURN QUERY SELECT control_row.stopped, control_row.epoch, control_row.reason,
                      control_row.updated_by, control_row.updated_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.jerry_acquire_execution_lease()
RETURNS TABLE (
  stopped boolean,
  epoch bigint,
  reason text,
  updated_by text,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  control_row public.jerry_execution_control%ROWTYPE;
BEGIN
  -- The row lock survives function return and remains held until the caller's
  -- surrounding transaction commits or rolls back.
  SELECT * INTO control_row
    FROM public.jerry_execution_control
   WHERE id = 1
   FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shared Jerry execution-control row is missing; execution must fail closed.';
  END IF;
  IF control_row.stopped THEN
    RAISE EXCEPTION 'Jerry shared emergency stop is engaged.';
  END IF;
  RETURN QUERY SELECT control_row.stopped, control_row.epoch, control_row.reason,
                      control_row.updated_by, control_row.updated_at;
END;
$$;

-- Transfer SECURITY DEFINER execution to the non-login, least-privilege owner.
ALTER FUNCTION public.jerry_lock_execution_control() OWNER TO jerry_execution_control_owner;
ALTER FUNCTION public.jerry_update_execution_control(boolean, text, text, boolean, boolean, bigint)
  OWNER TO jerry_execution_control_owner;
ALTER FUNCTION public.jerry_acquire_execution_lease() OWNER TO jerry_execution_control_owner;

REVOKE CREATE ON SCHEMA public FROM jerry_execution_control_owner;
REVOKE ALL ON FUNCTION public.jerry_lock_execution_control() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.jerry_update_execution_control(boolean, text, text, boolean, boolean, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.jerry_acquire_execution_lease() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.jerry_lock_execution_control() TO jerry_runtime;
GRANT EXECUTE ON FUNCTION public.jerry_update_execution_control(boolean, text, text, boolean, boolean, bigint) TO jerry_runtime;
GRANT EXECUTE ON FUNCTION public.jerry_acquire_execution_lease() TO jerry_runtime;
