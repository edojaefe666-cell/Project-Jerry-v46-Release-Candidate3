-- Stage 2AZ.3.9: isolate shared security audit ownership from application logins.
-- The owner role is NOLOGIN. Only the migration principal may become its member;
-- runtime identities must never inherit ownership or trigger-administration rights.

DO $$
DECLARE
  migration_is_superuser boolean;
  owner_role record;
  runtime_member record;
  audit_table text;
  audit_sequence text;
BEGIN
  SELECT rolsuper INTO migration_is_superuser
    FROM pg_catalog.pg_roles
   WHERE rolname = current_user;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'jerry_security_audit_owner'
  ) THEN
    IF migration_is_superuser THEN
      CREATE ROLE jerry_security_audit_owner NOLOGIN;
    ELSE
      RAISE EXCEPTION 'Provision NOLOGIN role jerry_security_audit_owner and grant it only to the migration principal before applying migrations.';
    END IF;
  END IF;

  SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
    INTO owner_role
    FROM pg_catalog.pg_roles
   WHERE rolname = 'jerry_security_audit_owner';

  IF owner_role.rolcanlogin OR owner_role.rolsuper OR owner_role.rolcreatedb
     OR owner_role.rolcreaterole OR owner_role.rolreplication OR owner_role.rolbypassrls THEN
    RAISE EXCEPTION 'jerry_security_audit_owner must be NOLOGIN and have no elevated role attributes.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_auth_members
     WHERE member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_security_audit_owner')
  ) THEN
    RAISE EXCEPTION 'jerry_security_audit_owner must not inherit privileges from another role.';
  END IF;

  IF NOT migration_is_superuser AND NOT pg_catalog.pg_has_role(
    current_user, 'jerry_security_audit_owner', 'MEMBER'
  ) THEN
    RAISE EXCEPTION 'Migration principal must be a member of jerry_security_audit_owner to transfer audit ownership.';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_catalog.pg_auth_members membership
      JOIN pg_catalog.pg_roles member_role ON member_role.oid = membership.member
     WHERE membership.roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_security_audit_owner')
       AND (
         member_role.rolname <> current_user
         OR member_role.rolname = 'jerry_runtime'
       )
  ) THEN
    RAISE EXCEPTION 'Only the migration principal may be a member of jerry_security_audit_owner; application logins are forbidden.';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_catalog.pg_auth_members runtime_membership
      JOIN pg_catalog.pg_roles runtime_member_role ON runtime_member_role.oid = runtime_membership.member
     WHERE runtime_membership.roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
       AND NOT runtime_member_role.rolsuper
       AND pg_catalog.pg_has_role(runtime_member_role.oid, 'jerry_security_audit_owner', 'MEMBER')
       AND NOT (migration_is_superuser AND runtime_member_role.rolname = current_user)
  ) THEN
    RAISE EXCEPTION 'A jerry_runtime login must not inherit jerry_security_audit_owner.';
  END IF;

  -- Superusers bypass object ACLs entirely, so no superuser may be the
  -- runtime role or participate anywhere in its nested/parent membership graph.
  IF EXISTS (
    WITH RECURSIVE runtime_members(role_oid) AS (
      SELECT membership.member
        FROM pg_catalog.pg_auth_members membership
       WHERE membership.roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
      UNION
      SELECT membership.member
        FROM pg_catalog.pg_auth_members membership
        JOIN runtime_members parent_role ON membership.roleid = parent_role.role_oid
    ),
    runtime_parent_roles(role_oid) AS (
      SELECT membership.roleid
        FROM pg_catalog.pg_auth_members membership
       WHERE membership.member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
      UNION
      SELECT membership.roleid
        FROM pg_catalog.pg_auth_members membership
        JOIN runtime_parent_roles child_role ON membership.member = child_role.role_oid
    )
    SELECT 1
      FROM pg_catalog.pg_roles app_role
     WHERE app_role.rolsuper
       AND (
         app_role.oid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
         OR app_role.oid IN (SELECT role_oid FROM runtime_members)
         OR app_role.oid IN (SELECT role_oid FROM runtime_parent_roles)
       )
  ) THEN
    RAISE EXCEPTION 'Superuser roles must not participate in the jerry_runtime membership graph.';
  END IF;

  -- Schema privileges are provisioned by the database owner before migration.
  -- This avoids requiring grant-option rights from a non-superuser migrator.
  IF migration_is_superuser THEN
    GRANT USAGE, CREATE ON SCHEMA public TO jerry_security_audit_owner;
  ELSIF NOT pg_catalog.has_schema_privilege('jerry_security_audit_owner', 'public', 'USAGE')
     OR NOT pg_catalog.has_schema_privilege('jerry_security_audit_owner', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'Provision USAGE and CREATE on schema public to jerry_security_audit_owner before applying this migration.';
  END IF;

  FOREACH audit_table IN ARRAY ARRAY[
    'jerry_security_audit',
    'jerry_security_approval_audit',
    'jerry_security_legacy_audit_archive'
  ] LOOP
    IF to_regclass(format('public.%I', audit_table)) IS NULL THEN
      RAISE EXCEPTION 'Required shared audit table public.% is missing.', audit_table;
    END IF;

    IF NOT migration_is_superuser AND (
      SELECT c.relowner
        FROM pg_catalog.pg_class c
       WHERE c.oid = to_regclass(format('public.%I', audit_table))
    ) <> (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = current_user) THEN
      RAISE EXCEPTION 'Migration principal must own public.% before transferring it to the dedicated audit owner.', audit_table;
    END IF;

    EXECUTE format('ALTER TABLE public.%I OWNER TO jerry_security_audit_owner', audit_table);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', audit_table);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM jerry_runtime', audit_table);
    EXECUTE format('GRANT SELECT, INSERT ON TABLE public.%I TO jerry_runtime', audit_table);

    -- Include every role whose privileges jerry_runtime can actually inherit,
    -- not only direct members. Nested group roles can otherwise retain DML grants.
    FOR runtime_member IN
      WITH RECURSIVE runtime_members(role_oid) AS (
        SELECT membership.member
          FROM pg_catalog.pg_auth_members membership
         WHERE membership.roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
        UNION
        SELECT membership.member
          FROM pg_catalog.pg_auth_members membership
          JOIN runtime_members parent_role ON membership.roleid = parent_role.role_oid
      ),
      runtime_parent_roles(role_oid) AS (
        SELECT membership.roleid
          FROM pg_catalog.pg_auth_members membership
         WHERE membership.member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
        UNION
        SELECT membership.roleid
          FROM pg_catalog.pg_auth_members membership
          JOIN runtime_parent_roles child_role ON membership.member = child_role.role_oid
      )
      SELECT app_role.rolname
        FROM pg_catalog.pg_roles app_role
       WHERE app_role.oid <> (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
         AND (
           app_role.oid IN (SELECT role_oid FROM runtime_members)
           OR app_role.oid IN (SELECT role_oid FROM runtime_parent_roles)
         )
    LOOP
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', audit_table, runtime_member.rolname);
    END LOOP;
  END LOOP;

  FOREACH audit_sequence IN ARRAY ARRAY[
    'jerry_security_audit_seq_seq',
    'jerry_security_approval_audit_seq_seq',
    'jerry_security_legacy_audit_archive_id_seq'
  ] LOOP
    IF to_regclass(format('public.%I', audit_sequence)) IS NULL THEN
      RAISE EXCEPTION 'Required shared audit sequence public.% is missing.', audit_sequence;
    END IF;

    IF (
      SELECT c.relowner
        FROM pg_catalog.pg_class c
       WHERE c.oid = to_regclass(format('public.%I', audit_sequence))
    ) <> (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_security_audit_owner') THEN
      RAISE EXCEPTION 'Sequence public.% was not transferred with its owning audit table.', audit_sequence;
    END IF;

    EXECUTE format('REVOKE ALL ON SEQUENCE public.%I FROM PUBLIC', audit_sequence);
    EXECUTE format('REVOKE ALL ON SEQUENCE public.%I FROM jerry_runtime', audit_sequence);
    EXECUTE format('GRANT USAGE ON SEQUENCE public.%I TO jerry_runtime', audit_sequence);

    -- Include every role whose privileges jerry_runtime can actually inherit,
    -- not only direct members. Nested group roles can otherwise retain DML grants.
    FOR runtime_member IN
      WITH RECURSIVE runtime_members(role_oid) AS (
        SELECT membership.member
          FROM pg_catalog.pg_auth_members membership
         WHERE membership.roleid = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
        UNION
        SELECT membership.member
          FROM pg_catalog.pg_auth_members membership
          JOIN runtime_members parent_role ON membership.roleid = parent_role.role_oid
      ),
      runtime_parent_roles(role_oid) AS (
        SELECT membership.roleid
          FROM pg_catalog.pg_auth_members membership
         WHERE membership.member = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
        UNION
        SELECT membership.roleid
          FROM pg_catalog.pg_auth_members membership
          JOIN runtime_parent_roles child_role ON membership.member = child_role.role_oid
      )
      SELECT app_role.rolname
        FROM pg_catalog.pg_roles app_role
       WHERE app_role.oid <> (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'jerry_runtime')
         AND (
           app_role.oid IN (SELECT role_oid FROM runtime_members)
           OR app_role.oid IN (SELECT role_oid FROM runtime_parent_roles)
         )
    LOOP
      EXECUTE format('REVOKE ALL ON SEQUENCE public.%I FROM %I', audit_sequence, runtime_member.rolname);
    END LOOP;
  END LOOP;
END;
$$;

-- Ownership, not a trigger alone, is the final boundary: application logins
-- cannot ALTER TABLE, disable triggers, transfer ownership, or rewrite history.
