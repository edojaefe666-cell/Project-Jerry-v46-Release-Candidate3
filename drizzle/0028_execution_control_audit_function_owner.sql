-- Stage 2AZ.3.8D: give the audit trigger a dedicated least-privilege owner.
-- The role receives only the privileges required to append transition records.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles
     WHERE rolname = 'jerry_execution_control_owner'
       AND NOT rolcanlogin
       AND NOT rolsuper
       AND NOT rolcreatedb
       AND NOT rolcreaterole
       AND NOT rolreplication
       AND NOT rolbypassrls
  ) THEN
    RAISE EXCEPTION 'Restricted execution-control owner role is missing or has unsafe attributes.';
  END IF;

  IF to_regclass('public.jerry_execution_control_audit') IS NULL
     OR to_regclass('public.jerry_execution_control_audit_id_seq') IS NULL
     OR to_regprocedure('public.audit_jerry_execution_control_transition()') IS NULL THEN
    RAISE EXCEPTION 'Emergency STOP audit table, sequence, or trigger function is missing.';
  END IF;
END;
$$;

-- Reset the function owner's direct table/sequence grants to the minimum
-- required for the SECURITY DEFINER trigger to append one audit record.
REVOKE ALL ON TABLE public.jerry_execution_control_audit
  FROM jerry_execution_control_owner;
REVOKE ALL ON SEQUENCE public.jerry_execution_control_audit_id_seq
  FROM jerry_execution_control_owner;

GRANT USAGE ON SCHEMA public TO jerry_execution_control_owner;
GRANT INSERT ON TABLE public.jerry_execution_control_audit
  TO jerry_execution_control_owner;
GRANT USAGE ON SEQUENCE public.jerry_execution_control_audit_id_seq
  TO jerry_execution_control_owner;

-- PostgreSQL requires CREATE on the containing schema when transferring
-- function ownership. Grant it only for the transfer, then revoke it.
GRANT CREATE ON SCHEMA public TO jerry_execution_control_owner;
ALTER FUNCTION public.audit_jerry_execution_control_transition()
  OWNER TO jerry_execution_control_owner;
REVOKE CREATE ON SCHEMA public FROM jerry_execution_control_owner;

-- Runtime may cause audited transitions only through the approved control
-- functions; it cannot invoke the trigger function directly.
REVOKE ALL ON FUNCTION public.audit_jerry_execution_control_transition()
  FROM PUBLIC;
REVOKE ALL ON FUNCTION public.audit_jerry_execution_control_transition()
  FROM jerry_runtime;
