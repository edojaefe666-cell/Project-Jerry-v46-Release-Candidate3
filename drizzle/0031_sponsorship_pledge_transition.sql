-- S4.67: database-enforced, owner-approved pending -> pledged transition.
-- The runtime role retains SELECT/INSERT only. A narrowly scoped SECURITY DEFINER
-- function performs the one permitted transition after checking consumed approval.
-- This migration does not settle funds, post journal entries, contact sponsors or spend.

ALTER TABLE public.jerry_sponsorship_submissions
  ADD COLUMN pledge_approval_id text,
  ADD COLUMN pledge_scope_hash varchar(64),
  ADD COLUMN pledge_terms_hash varchar(64),
  ADD COLUMN pledge_evidence_sha256 varchar(64),
  ADD COLUMN pledged_by_uid text,
  ADD COLUMN pledged_at timestamptz;

ALTER TABLE public.jerry_sponsorship_submissions
  DROP CONSTRAINT IF EXISTS jerry_sponsorship_submissions_status_check;

ALTER TABLE public.jerry_sponsorship_submissions
  ADD CONSTRAINT jerry_sponsorship_status_lifecycle_check
    CHECK (status IN ('pending', 'pledged')),
  ADD CONSTRAINT jerry_sponsorship_pledge_binding_check
    CHECK (
      (status = 'pending'
        AND pledge_approval_id IS NULL
        AND pledge_scope_hash IS NULL
        AND pledge_terms_hash IS NULL
        AND pledge_evidence_sha256 IS NULL
        AND pledged_by_uid IS NULL
        AND pledged_at IS NULL)
      OR
      (status = 'pledged'
        AND pledge_approval_id IS NOT NULL
        AND pledge_approval_id IS NOT NULL
        AND pledge_scope_hash IS NOT NULL AND pledge_scope_hash ~ '^[0-9a-f]{64}
        AND pledged_at IS NOT NULL)
    ),
  ADD CONSTRAINT jerry_sponsorship_pledge_scope_hash_check
    CHECK (pledge_scope_hash IS NULL OR pledge_scope_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_terms_hash_check
    CHECK (pledge_terms_hash IS NULL OR pledge_terms_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_evidence_hash_check
    CHECK (pledge_evidence_sha256 IS NULL OR pledge_evidence_sha256 ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX jerry_sponsorship_pledge_approval_unique
  ON public.jerry_sponsorship_submissions(pledge_approval_id)
  WHERE pledge_approval_id IS NOT NULL;

-- A direct UPDATE is never an accepted transition. The only permitted update
-- runs inside the SECURITY DEFINER transition function below: its effective
-- current_user is the trusted table owner, while session_user remains runtime.
CREATE OR REPLACE FUNCTION public.jerry_guard_sponsorship_pledge_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  trusted_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO trusted_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;

  IF current_user <> trusted_owner OR session_user = current_user THEN
    RAISE EXCEPTION 'Sponsorship status changes require the controlled pledge transition function.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending' OR NEW.status <> 'pledged'
     OR (to_jsonb(NEW) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) THEN
    RAISE EXCEPTION 'Only an immutable pending-to-pledged sponsorship transition is permitted.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_sponsorship_pledge_transition_guard
  ON public.jerry_sponsorship_submissions;
CREATE TRIGGER jerry_sponsorship_pledge_transition_guard
  BEFORE UPDATE ON public.jerry_sponsorship_submissions
  FOR EACH ROW EXECUTE FUNCTION public.jerry_guard_sponsorship_pledge_update();

CREATE OR REPLACE FUNCTION public.jerry_pledge_sponsorship_submission(
  p_submission_id text,
  p_owner_uid text,
  p_approval_id text,
  p_scope_hash text,
  p_terms_hash text,
  p_evidence_sha256 text,
  p_actor_uid text
)
RETURNS SETOF public.jerry_sponsorship_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  submission public.jerry_sponsorship_submissions%ROWTYPE;
  approval public.jerry_security_approvals%ROWTYPE;
  owner_uid text;
  evidence_digest text;
BEGIN
  IF p_submission_id IS NULL OR p_approval_id IS NULL
     OR p_owner_uid IS NULL OR length(btrim(p_owner_uid)) = 0
     OR p_actor_uid IS DISTINCT FROM p_owner_uid
     OR p_scope_hash IS NULL OR p_scope_hash !~ '^[0-9a-f]{64}
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json IS NULL
     OR approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR EXISTS (
       SELECT 1
         FROM pg_catalog.pg_proc p
         CROSS JOIN LATERAL pg_catalog.aclexplode(COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))) acl
        WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure
          AND acl.grantee = 0 AND acl.privilege_type = 'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';

        AND pledge_terms_hash IS NOT NULL AND pledge_terms_hash ~ '^[0-9a-f]{64}
        AND pledged_at IS NOT NULL)
    ),
  ADD CONSTRAINT jerry_sponsorship_pledge_scope_hash_check
    CHECK (pledge_scope_hash IS NULL OR pledge_scope_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_terms_hash_check
    CHECK (pledge_terms_hash IS NULL OR pledge_terms_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_evidence_hash_check
    CHECK (pledge_evidence_sha256 IS NULL OR pledge_evidence_sha256 ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX jerry_sponsorship_pledge_approval_unique
  ON public.jerry_sponsorship_submissions(pledge_approval_id)
  WHERE pledge_approval_id IS NOT NULL;

-- A direct UPDATE is never an accepted transition. The only permitted update
-- runs inside the SECURITY DEFINER transition function below: its effective
-- current_user is the trusted table owner, while session_user remains runtime.
CREATE OR REPLACE FUNCTION public.jerry_guard_sponsorship_pledge_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  trusted_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO trusted_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;

  IF current_user <> trusted_owner OR session_user = current_user THEN
    RAISE EXCEPTION 'Sponsorship status changes require the controlled pledge transition function.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending' OR NEW.status <> 'pledged'
     OR (to_jsonb(NEW) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) THEN
    RAISE EXCEPTION 'Only an immutable pending-to-pledged sponsorship transition is permitted.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_sponsorship_pledge_transition_guard
  ON public.jerry_sponsorship_submissions;
CREATE TRIGGER jerry_sponsorship_pledge_transition_guard
  BEFORE UPDATE ON public.jerry_sponsorship_submissions
  FOR EACH ROW EXECUTE FUNCTION public.jerry_guard_sponsorship_pledge_update();

CREATE OR REPLACE FUNCTION public.jerry_pledge_sponsorship_submission(
  p_submission_id text,
  p_owner_uid text,
  p_approval_id text,
  p_scope_hash text,
  p_terms_hash text,
  p_evidence_sha256 text,
  p_actor_uid text
)
RETURNS SETOF public.jerry_sponsorship_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  submission public.jerry_sponsorship_submissions%ROWTYPE;
  approval public.jerry_security_approvals%ROWTYPE;
  owner_uid text;
  evidence_digest text;
BEGIN
  IF p_owner_uid IS NULL OR length(btrim(p_owner_uid)) = 0
     OR p_actor_uid IS DISTINCT FROM p_owner_uid
     OR p_scope_hash !~ '^[0-9a-f]{64}$'
     OR p_terms_hash !~ '^[0-9a-f]{64}$'
     OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_function_privilege('public',
       'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';

        AND pledge_evidence_sha256 IS NOT NULL AND pledge_evidence_sha256 ~ '^[0-9a-f]{64}
        AND pledged_at IS NOT NULL)
    ),
  ADD CONSTRAINT jerry_sponsorship_pledge_scope_hash_check
    CHECK (pledge_scope_hash IS NULL OR pledge_scope_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_terms_hash_check
    CHECK (pledge_terms_hash IS NULL OR pledge_terms_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_evidence_hash_check
    CHECK (pledge_evidence_sha256 IS NULL OR pledge_evidence_sha256 ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX jerry_sponsorship_pledge_approval_unique
  ON public.jerry_sponsorship_submissions(pledge_approval_id)
  WHERE pledge_approval_id IS NOT NULL;

-- A direct UPDATE is never an accepted transition. The only permitted update
-- runs inside the SECURITY DEFINER transition function below: its effective
-- current_user is the trusted table owner, while session_user remains runtime.
CREATE OR REPLACE FUNCTION public.jerry_guard_sponsorship_pledge_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  trusted_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO trusted_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;

  IF current_user <> trusted_owner OR session_user = current_user THEN
    RAISE EXCEPTION 'Sponsorship status changes require the controlled pledge transition function.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending' OR NEW.status <> 'pledged'
     OR (to_jsonb(NEW) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) THEN
    RAISE EXCEPTION 'Only an immutable pending-to-pledged sponsorship transition is permitted.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_sponsorship_pledge_transition_guard
  ON public.jerry_sponsorship_submissions;
CREATE TRIGGER jerry_sponsorship_pledge_transition_guard
  BEFORE UPDATE ON public.jerry_sponsorship_submissions
  FOR EACH ROW EXECUTE FUNCTION public.jerry_guard_sponsorship_pledge_update();

CREATE OR REPLACE FUNCTION public.jerry_pledge_sponsorship_submission(
  p_submission_id text,
  p_owner_uid text,
  p_approval_id text,
  p_scope_hash text,
  p_terms_hash text,
  p_evidence_sha256 text,
  p_actor_uid text
)
RETURNS SETOF public.jerry_sponsorship_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  submission public.jerry_sponsorship_submissions%ROWTYPE;
  approval public.jerry_security_approvals%ROWTYPE;
  owner_uid text;
  evidence_digest text;
BEGIN
  IF p_owner_uid IS NULL OR length(btrim(p_owner_uid)) = 0
     OR p_actor_uid IS DISTINCT FROM p_owner_uid
     OR p_scope_hash !~ '^[0-9a-f]{64}$'
     OR p_terms_hash !~ '^[0-9a-f]{64}$'
     OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_function_privilege('public',
       'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';

        AND pledged_by_uid IS NOT NULL
        AND pledged_at IS NOT NULL)
    ),
  ADD CONSTRAINT jerry_sponsorship_pledge_scope_hash_check
    CHECK (pledge_scope_hash IS NULL OR pledge_scope_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_terms_hash_check
    CHECK (pledge_terms_hash IS NULL OR pledge_terms_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_evidence_hash_check
    CHECK (pledge_evidence_sha256 IS NULL OR pledge_evidence_sha256 ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX jerry_sponsorship_pledge_approval_unique
  ON public.jerry_sponsorship_submissions(pledge_approval_id)
  WHERE pledge_approval_id IS NOT NULL;

-- A direct UPDATE is never an accepted transition. The only permitted update
-- runs inside the SECURITY DEFINER transition function below: its effective
-- current_user is the trusted table owner, while session_user remains runtime.
CREATE OR REPLACE FUNCTION public.jerry_guard_sponsorship_pledge_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  trusted_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO trusted_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;

  IF current_user <> trusted_owner OR session_user = current_user THEN
    RAISE EXCEPTION 'Sponsorship status changes require the controlled pledge transition function.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending' OR NEW.status <> 'pledged'
     OR (to_jsonb(NEW) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) THEN
    RAISE EXCEPTION 'Only an immutable pending-to-pledged sponsorship transition is permitted.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_sponsorship_pledge_transition_guard
  ON public.jerry_sponsorship_submissions;
CREATE TRIGGER jerry_sponsorship_pledge_transition_guard
  BEFORE UPDATE ON public.jerry_sponsorship_submissions
  FOR EACH ROW EXECUTE FUNCTION public.jerry_guard_sponsorship_pledge_update();

CREATE OR REPLACE FUNCTION public.jerry_pledge_sponsorship_submission(
  p_submission_id text,
  p_owner_uid text,
  p_approval_id text,
  p_scope_hash text,
  p_terms_hash text,
  p_evidence_sha256 text,
  p_actor_uid text
)
RETURNS SETOF public.jerry_sponsorship_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  submission public.jerry_sponsorship_submissions%ROWTYPE;
  approval public.jerry_security_approvals%ROWTYPE;
  owner_uid text;
  evidence_digest text;
BEGIN
  IF p_owner_uid IS NULL OR length(btrim(p_owner_uid)) = 0
     OR p_actor_uid IS DISTINCT FROM p_owner_uid
     OR p_scope_hash !~ '^[0-9a-f]{64}$'
     OR p_terms_hash !~ '^[0-9a-f]{64}$'
     OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_function_privilege('public',
       'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';

     OR p_terms_hash IS NULL OR p_terms_hash !~ '^[0-9a-f]{64}
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_function_privilege('public',
       'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';

        AND pledge_terms_hash IS NOT NULL AND pledge_terms_hash ~ '^[0-9a-f]{64}
        AND pledged_at IS NOT NULL)
    ),
  ADD CONSTRAINT jerry_sponsorship_pledge_scope_hash_check
    CHECK (pledge_scope_hash IS NULL OR pledge_scope_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_terms_hash_check
    CHECK (pledge_terms_hash IS NULL OR pledge_terms_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_evidence_hash_check
    CHECK (pledge_evidence_sha256 IS NULL OR pledge_evidence_sha256 ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX jerry_sponsorship_pledge_approval_unique
  ON public.jerry_sponsorship_submissions(pledge_approval_id)
  WHERE pledge_approval_id IS NOT NULL;

-- A direct UPDATE is never an accepted transition. The only permitted update
-- runs inside the SECURITY DEFINER transition function below: its effective
-- current_user is the trusted table owner, while session_user remains runtime.
CREATE OR REPLACE FUNCTION public.jerry_guard_sponsorship_pledge_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  trusted_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO trusted_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;

  IF current_user <> trusted_owner OR session_user = current_user THEN
    RAISE EXCEPTION 'Sponsorship status changes require the controlled pledge transition function.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending' OR NEW.status <> 'pledged'
     OR (to_jsonb(NEW) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) THEN
    RAISE EXCEPTION 'Only an immutable pending-to-pledged sponsorship transition is permitted.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_sponsorship_pledge_transition_guard
  ON public.jerry_sponsorship_submissions;
CREATE TRIGGER jerry_sponsorship_pledge_transition_guard
  BEFORE UPDATE ON public.jerry_sponsorship_submissions
  FOR EACH ROW EXECUTE FUNCTION public.jerry_guard_sponsorship_pledge_update();

CREATE OR REPLACE FUNCTION public.jerry_pledge_sponsorship_submission(
  p_submission_id text,
  p_owner_uid text,
  p_approval_id text,
  p_scope_hash text,
  p_terms_hash text,
  p_evidence_sha256 text,
  p_actor_uid text
)
RETURNS SETOF public.jerry_sponsorship_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  submission public.jerry_sponsorship_submissions%ROWTYPE;
  approval public.jerry_security_approvals%ROWTYPE;
  owner_uid text;
  evidence_digest text;
BEGIN
  IF p_owner_uid IS NULL OR length(btrim(p_owner_uid)) = 0
     OR p_actor_uid IS DISTINCT FROM p_owner_uid
     OR p_scope_hash !~ '^[0-9a-f]{64}$'
     OR p_terms_hash !~ '^[0-9a-f]{64}$'
     OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_function_privilege('public',
       'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';

        AND pledge_evidence_sha256 IS NOT NULL AND pledge_evidence_sha256 ~ '^[0-9a-f]{64}
        AND pledged_at IS NOT NULL)
    ),
  ADD CONSTRAINT jerry_sponsorship_pledge_scope_hash_check
    CHECK (pledge_scope_hash IS NULL OR pledge_scope_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_terms_hash_check
    CHECK (pledge_terms_hash IS NULL OR pledge_terms_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_evidence_hash_check
    CHECK (pledge_evidence_sha256 IS NULL OR pledge_evidence_sha256 ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX jerry_sponsorship_pledge_approval_unique
  ON public.jerry_sponsorship_submissions(pledge_approval_id)
  WHERE pledge_approval_id IS NOT NULL;

-- A direct UPDATE is never an accepted transition. The only permitted update
-- runs inside the SECURITY DEFINER transition function below: its effective
-- current_user is the trusted table owner, while session_user remains runtime.
CREATE OR REPLACE FUNCTION public.jerry_guard_sponsorship_pledge_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  trusted_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO trusted_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;

  IF current_user <> trusted_owner OR session_user = current_user THEN
    RAISE EXCEPTION 'Sponsorship status changes require the controlled pledge transition function.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending' OR NEW.status <> 'pledged'
     OR (to_jsonb(NEW) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) THEN
    RAISE EXCEPTION 'Only an immutable pending-to-pledged sponsorship transition is permitted.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_sponsorship_pledge_transition_guard
  ON public.jerry_sponsorship_submissions;
CREATE TRIGGER jerry_sponsorship_pledge_transition_guard
  BEFORE UPDATE ON public.jerry_sponsorship_submissions
  FOR EACH ROW EXECUTE FUNCTION public.jerry_guard_sponsorship_pledge_update();

CREATE OR REPLACE FUNCTION public.jerry_pledge_sponsorship_submission(
  p_submission_id text,
  p_owner_uid text,
  p_approval_id text,
  p_scope_hash text,
  p_terms_hash text,
  p_evidence_sha256 text,
  p_actor_uid text
)
RETURNS SETOF public.jerry_sponsorship_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  submission public.jerry_sponsorship_submissions%ROWTYPE;
  approval public.jerry_security_approvals%ROWTYPE;
  owner_uid text;
  evidence_digest text;
BEGIN
  IF p_owner_uid IS NULL OR length(btrim(p_owner_uid)) = 0
     OR p_actor_uid IS DISTINCT FROM p_owner_uid
     OR p_scope_hash !~ '^[0-9a-f]{64}$'
     OR p_terms_hash !~ '^[0-9a-f]{64}$'
     OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_function_privilege('public',
       'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';

        AND pledged_by_uid IS NOT NULL
        AND pledged_at IS NOT NULL)
    ),
  ADD CONSTRAINT jerry_sponsorship_pledge_scope_hash_check
    CHECK (pledge_scope_hash IS NULL OR pledge_scope_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_terms_hash_check
    CHECK (pledge_terms_hash IS NULL OR pledge_terms_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_evidence_hash_check
    CHECK (pledge_evidence_sha256 IS NULL OR pledge_evidence_sha256 ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX jerry_sponsorship_pledge_approval_unique
  ON public.jerry_sponsorship_submissions(pledge_approval_id)
  WHERE pledge_approval_id IS NOT NULL;

-- A direct UPDATE is never an accepted transition. The only permitted update
-- runs inside the SECURITY DEFINER transition function below: its effective
-- current_user is the trusted table owner, while session_user remains runtime.
CREATE OR REPLACE FUNCTION public.jerry_guard_sponsorship_pledge_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  trusted_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO trusted_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;

  IF current_user <> trusted_owner OR session_user = current_user THEN
    RAISE EXCEPTION 'Sponsorship status changes require the controlled pledge transition function.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending' OR NEW.status <> 'pledged'
     OR (to_jsonb(NEW) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) THEN
    RAISE EXCEPTION 'Only an immutable pending-to-pledged sponsorship transition is permitted.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_sponsorship_pledge_transition_guard
  ON public.jerry_sponsorship_submissions;
CREATE TRIGGER jerry_sponsorship_pledge_transition_guard
  BEFORE UPDATE ON public.jerry_sponsorship_submissions
  FOR EACH ROW EXECUTE FUNCTION public.jerry_guard_sponsorship_pledge_update();

CREATE OR REPLACE FUNCTION public.jerry_pledge_sponsorship_submission(
  p_submission_id text,
  p_owner_uid text,
  p_approval_id text,
  p_scope_hash text,
  p_terms_hash text,
  p_evidence_sha256 text,
  p_actor_uid text
)
RETURNS SETOF public.jerry_sponsorship_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  submission public.jerry_sponsorship_submissions%ROWTYPE;
  approval public.jerry_security_approvals%ROWTYPE;
  owner_uid text;
  evidence_digest text;
BEGIN
  IF p_owner_uid IS NULL OR length(btrim(p_owner_uid)) = 0
     OR p_actor_uid IS DISTINCT FROM p_owner_uid
     OR p_scope_hash !~ '^[0-9a-f]{64}$'
     OR p_terms_hash !~ '^[0-9a-f]{64}$'
     OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_function_privilege('public',
       'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';

     OR p_evidence_sha256 IS NULL OR p_evidence_sha256 !~ '^[0-9a-f]{64}
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_function_privilege('public',
       'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';

        AND pledge_terms_hash IS NOT NULL AND pledge_terms_hash ~ '^[0-9a-f]{64}
        AND pledged_at IS NOT NULL)
    ),
  ADD CONSTRAINT jerry_sponsorship_pledge_scope_hash_check
    CHECK (pledge_scope_hash IS NULL OR pledge_scope_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_terms_hash_check
    CHECK (pledge_terms_hash IS NULL OR pledge_terms_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_evidence_hash_check
    CHECK (pledge_evidence_sha256 IS NULL OR pledge_evidence_sha256 ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX jerry_sponsorship_pledge_approval_unique
  ON public.jerry_sponsorship_submissions(pledge_approval_id)
  WHERE pledge_approval_id IS NOT NULL;

-- A direct UPDATE is never an accepted transition. The only permitted update
-- runs inside the SECURITY DEFINER transition function below: its effective
-- current_user is the trusted table owner, while session_user remains runtime.
CREATE OR REPLACE FUNCTION public.jerry_guard_sponsorship_pledge_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  trusted_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO trusted_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;

  IF current_user <> trusted_owner OR session_user = current_user THEN
    RAISE EXCEPTION 'Sponsorship status changes require the controlled pledge transition function.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending' OR NEW.status <> 'pledged'
     OR (to_jsonb(NEW) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) THEN
    RAISE EXCEPTION 'Only an immutable pending-to-pledged sponsorship transition is permitted.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_sponsorship_pledge_transition_guard
  ON public.jerry_sponsorship_submissions;
CREATE TRIGGER jerry_sponsorship_pledge_transition_guard
  BEFORE UPDATE ON public.jerry_sponsorship_submissions
  FOR EACH ROW EXECUTE FUNCTION public.jerry_guard_sponsorship_pledge_update();

CREATE OR REPLACE FUNCTION public.jerry_pledge_sponsorship_submission(
  p_submission_id text,
  p_owner_uid text,
  p_approval_id text,
  p_scope_hash text,
  p_terms_hash text,
  p_evidence_sha256 text,
  p_actor_uid text
)
RETURNS SETOF public.jerry_sponsorship_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  submission public.jerry_sponsorship_submissions%ROWTYPE;
  approval public.jerry_security_approvals%ROWTYPE;
  owner_uid text;
  evidence_digest text;
BEGIN
  IF p_owner_uid IS NULL OR length(btrim(p_owner_uid)) = 0
     OR p_actor_uid IS DISTINCT FROM p_owner_uid
     OR p_scope_hash !~ '^[0-9a-f]{64}$'
     OR p_terms_hash !~ '^[0-9a-f]{64}$'
     OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_function_privilege('public',
       'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';

        AND pledge_evidence_sha256 IS NOT NULL AND pledge_evidence_sha256 ~ '^[0-9a-f]{64}
        AND pledged_at IS NOT NULL)
    ),
  ADD CONSTRAINT jerry_sponsorship_pledge_scope_hash_check
    CHECK (pledge_scope_hash IS NULL OR pledge_scope_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_terms_hash_check
    CHECK (pledge_terms_hash IS NULL OR pledge_terms_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_evidence_hash_check
    CHECK (pledge_evidence_sha256 IS NULL OR pledge_evidence_sha256 ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX jerry_sponsorship_pledge_approval_unique
  ON public.jerry_sponsorship_submissions(pledge_approval_id)
  WHERE pledge_approval_id IS NOT NULL;

-- A direct UPDATE is never an accepted transition. The only permitted update
-- runs inside the SECURITY DEFINER transition function below: its effective
-- current_user is the trusted table owner, while session_user remains runtime.
CREATE OR REPLACE FUNCTION public.jerry_guard_sponsorship_pledge_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  trusted_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO trusted_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;

  IF current_user <> trusted_owner OR session_user = current_user THEN
    RAISE EXCEPTION 'Sponsorship status changes require the controlled pledge transition function.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending' OR NEW.status <> 'pledged'
     OR (to_jsonb(NEW) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) THEN
    RAISE EXCEPTION 'Only an immutable pending-to-pledged sponsorship transition is permitted.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_sponsorship_pledge_transition_guard
  ON public.jerry_sponsorship_submissions;
CREATE TRIGGER jerry_sponsorship_pledge_transition_guard
  BEFORE UPDATE ON public.jerry_sponsorship_submissions
  FOR EACH ROW EXECUTE FUNCTION public.jerry_guard_sponsorship_pledge_update();

CREATE OR REPLACE FUNCTION public.jerry_pledge_sponsorship_submission(
  p_submission_id text,
  p_owner_uid text,
  p_approval_id text,
  p_scope_hash text,
  p_terms_hash text,
  p_evidence_sha256 text,
  p_actor_uid text
)
RETURNS SETOF public.jerry_sponsorship_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  submission public.jerry_sponsorship_submissions%ROWTYPE;
  approval public.jerry_security_approvals%ROWTYPE;
  owner_uid text;
  evidence_digest text;
BEGIN
  IF p_owner_uid IS NULL OR length(btrim(p_owner_uid)) = 0
     OR p_actor_uid IS DISTINCT FROM p_owner_uid
     OR p_scope_hash !~ '^[0-9a-f]{64}$'
     OR p_terms_hash !~ '^[0-9a-f]{64}$'
     OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_function_privilege('public',
       'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';

        AND pledged_by_uid IS NOT NULL
        AND pledged_at IS NOT NULL)
    ),
  ADD CONSTRAINT jerry_sponsorship_pledge_scope_hash_check
    CHECK (pledge_scope_hash IS NULL OR pledge_scope_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_terms_hash_check
    CHECK (pledge_terms_hash IS NULL OR pledge_terms_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_evidence_hash_check
    CHECK (pledge_evidence_sha256 IS NULL OR pledge_evidence_sha256 ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX jerry_sponsorship_pledge_approval_unique
  ON public.jerry_sponsorship_submissions(pledge_approval_id)
  WHERE pledge_approval_id IS NOT NULL;

-- A direct UPDATE is never an accepted transition. The only permitted update
-- runs inside the SECURITY DEFINER transition function below: its effective
-- current_user is the trusted table owner, while session_user remains runtime.
CREATE OR REPLACE FUNCTION public.jerry_guard_sponsorship_pledge_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  trusted_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO trusted_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;

  IF current_user <> trusted_owner OR session_user = current_user THEN
    RAISE EXCEPTION 'Sponsorship status changes require the controlled pledge transition function.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending' OR NEW.status <> 'pledged'
     OR (to_jsonb(NEW) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) THEN
    RAISE EXCEPTION 'Only an immutable pending-to-pledged sponsorship transition is permitted.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_sponsorship_pledge_transition_guard
  ON public.jerry_sponsorship_submissions;
CREATE TRIGGER jerry_sponsorship_pledge_transition_guard
  BEFORE UPDATE ON public.jerry_sponsorship_submissions
  FOR EACH ROW EXECUTE FUNCTION public.jerry_guard_sponsorship_pledge_update();

CREATE OR REPLACE FUNCTION public.jerry_pledge_sponsorship_submission(
  p_submission_id text,
  p_owner_uid text,
  p_approval_id text,
  p_scope_hash text,
  p_terms_hash text,
  p_evidence_sha256 text,
  p_actor_uid text
)
RETURNS SETOF public.jerry_sponsorship_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  submission public.jerry_sponsorship_submissions%ROWTYPE;
  approval public.jerry_security_approvals%ROWTYPE;
  owner_uid text;
  evidence_digest text;
BEGIN
  IF p_owner_uid IS NULL OR length(btrim(p_owner_uid)) = 0
     OR p_actor_uid IS DISTINCT FROM p_owner_uid
     OR p_scope_hash !~ '^[0-9a-f]{64}$'
     OR p_terms_hash !~ '^[0-9a-f]{64}$'
     OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_function_privilege('public',
       'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';
 THEN
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_function_privilege('public',
       'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';

        AND pledge_terms_hash IS NOT NULL AND pledge_terms_hash ~ '^[0-9a-f]{64}
        AND pledged_at IS NOT NULL)
    ),
  ADD CONSTRAINT jerry_sponsorship_pledge_scope_hash_check
    CHECK (pledge_scope_hash IS NULL OR pledge_scope_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_terms_hash_check
    CHECK (pledge_terms_hash IS NULL OR pledge_terms_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_evidence_hash_check
    CHECK (pledge_evidence_sha256 IS NULL OR pledge_evidence_sha256 ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX jerry_sponsorship_pledge_approval_unique
  ON public.jerry_sponsorship_submissions(pledge_approval_id)
  WHERE pledge_approval_id IS NOT NULL;

-- A direct UPDATE is never an accepted transition. The only permitted update
-- runs inside the SECURITY DEFINER transition function below: its effective
-- current_user is the trusted table owner, while session_user remains runtime.
CREATE OR REPLACE FUNCTION public.jerry_guard_sponsorship_pledge_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  trusted_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO trusted_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;

  IF current_user <> trusted_owner OR session_user = current_user THEN
    RAISE EXCEPTION 'Sponsorship status changes require the controlled pledge transition function.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending' OR NEW.status <> 'pledged'
     OR (to_jsonb(NEW) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) THEN
    RAISE EXCEPTION 'Only an immutable pending-to-pledged sponsorship transition is permitted.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_sponsorship_pledge_transition_guard
  ON public.jerry_sponsorship_submissions;
CREATE TRIGGER jerry_sponsorship_pledge_transition_guard
  BEFORE UPDATE ON public.jerry_sponsorship_submissions
  FOR EACH ROW EXECUTE FUNCTION public.jerry_guard_sponsorship_pledge_update();

CREATE OR REPLACE FUNCTION public.jerry_pledge_sponsorship_submission(
  p_submission_id text,
  p_owner_uid text,
  p_approval_id text,
  p_scope_hash text,
  p_terms_hash text,
  p_evidence_sha256 text,
  p_actor_uid text
)
RETURNS SETOF public.jerry_sponsorship_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  submission public.jerry_sponsorship_submissions%ROWTYPE;
  approval public.jerry_security_approvals%ROWTYPE;
  owner_uid text;
  evidence_digest text;
BEGIN
  IF p_owner_uid IS NULL OR length(btrim(p_owner_uid)) = 0
     OR p_actor_uid IS DISTINCT FROM p_owner_uid
     OR p_scope_hash !~ '^[0-9a-f]{64}$'
     OR p_terms_hash !~ '^[0-9a-f]{64}$'
     OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_function_privilege('public',
       'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';

        AND pledge_evidence_sha256 IS NOT NULL AND pledge_evidence_sha256 ~ '^[0-9a-f]{64}
        AND pledged_at IS NOT NULL)
    ),
  ADD CONSTRAINT jerry_sponsorship_pledge_scope_hash_check
    CHECK (pledge_scope_hash IS NULL OR pledge_scope_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_terms_hash_check
    CHECK (pledge_terms_hash IS NULL OR pledge_terms_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_evidence_hash_check
    CHECK (pledge_evidence_sha256 IS NULL OR pledge_evidence_sha256 ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX jerry_sponsorship_pledge_approval_unique
  ON public.jerry_sponsorship_submissions(pledge_approval_id)
  WHERE pledge_approval_id IS NOT NULL;

-- A direct UPDATE is never an accepted transition. The only permitted update
-- runs inside the SECURITY DEFINER transition function below: its effective
-- current_user is the trusted table owner, while session_user remains runtime.
CREATE OR REPLACE FUNCTION public.jerry_guard_sponsorship_pledge_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  trusted_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO trusted_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;

  IF current_user <> trusted_owner OR session_user = current_user THEN
    RAISE EXCEPTION 'Sponsorship status changes require the controlled pledge transition function.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending' OR NEW.status <> 'pledged'
     OR (to_jsonb(NEW) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) THEN
    RAISE EXCEPTION 'Only an immutable pending-to-pledged sponsorship transition is permitted.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_sponsorship_pledge_transition_guard
  ON public.jerry_sponsorship_submissions;
CREATE TRIGGER jerry_sponsorship_pledge_transition_guard
  BEFORE UPDATE ON public.jerry_sponsorship_submissions
  FOR EACH ROW EXECUTE FUNCTION public.jerry_guard_sponsorship_pledge_update();

CREATE OR REPLACE FUNCTION public.jerry_pledge_sponsorship_submission(
  p_submission_id text,
  p_owner_uid text,
  p_approval_id text,
  p_scope_hash text,
  p_terms_hash text,
  p_evidence_sha256 text,
  p_actor_uid text
)
RETURNS SETOF public.jerry_sponsorship_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  submission public.jerry_sponsorship_submissions%ROWTYPE;
  approval public.jerry_security_approvals%ROWTYPE;
  owner_uid text;
  evidence_digest text;
BEGIN
  IF p_owner_uid IS NULL OR length(btrim(p_owner_uid)) = 0
     OR p_actor_uid IS DISTINCT FROM p_owner_uid
     OR p_scope_hash !~ '^[0-9a-f]{64}$'
     OR p_terms_hash !~ '^[0-9a-f]{64}$'
     OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_function_privilege('public',
       'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';

        AND pledged_by_uid IS NOT NULL
        AND pledged_at IS NOT NULL)
    ),
  ADD CONSTRAINT jerry_sponsorship_pledge_scope_hash_check
    CHECK (pledge_scope_hash IS NULL OR pledge_scope_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_terms_hash_check
    CHECK (pledge_terms_hash IS NULL OR pledge_terms_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT jerry_sponsorship_pledge_evidence_hash_check
    CHECK (pledge_evidence_sha256 IS NULL OR pledge_evidence_sha256 ~ '^[0-9a-f]{64}$');

CREATE UNIQUE INDEX jerry_sponsorship_pledge_approval_unique
  ON public.jerry_sponsorship_submissions(pledge_approval_id)
  WHERE pledge_approval_id IS NOT NULL;

-- A direct UPDATE is never an accepted transition. The only permitted update
-- runs inside the SECURITY DEFINER transition function below: its effective
-- current_user is the trusted table owner, while session_user remains runtime.
CREATE OR REPLACE FUNCTION public.jerry_guard_sponsorship_pledge_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  trusted_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner)
    INTO trusted_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;

  IF current_user <> trusted_owner OR session_user = current_user THEN
    RAISE EXCEPTION 'Sponsorship status changes require the controlled pledge transition function.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.status <> 'pending' OR NEW.status <> 'pledged'
     OR (to_jsonb(NEW) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) IS DISTINCT FROM
        (to_jsonb(OLD) - ARRAY[
       'status','pledge_approval_id','pledge_scope_hash','pledge_terms_hash',
       'pledge_evidence_sha256','pledged_by_uid','pledged_at'
     ]) THEN
    RAISE EXCEPTION 'Only an immutable pending-to-pledged sponsorship transition is permitted.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS jerry_sponsorship_pledge_transition_guard
  ON public.jerry_sponsorship_submissions;
CREATE TRIGGER jerry_sponsorship_pledge_transition_guard
  BEFORE UPDATE ON public.jerry_sponsorship_submissions
  FOR EACH ROW EXECUTE FUNCTION public.jerry_guard_sponsorship_pledge_update();

CREATE OR REPLACE FUNCTION public.jerry_pledge_sponsorship_submission(
  p_submission_id text,
  p_owner_uid text,
  p_approval_id text,
  p_scope_hash text,
  p_terms_hash text,
  p_evidence_sha256 text,
  p_actor_uid text
)
RETURNS SETOF public.jerry_sponsorship_submissions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  submission public.jerry_sponsorship_submissions%ROWTYPE;
  approval public.jerry_security_approvals%ROWTYPE;
  owner_uid text;
  evidence_digest text;
BEGIN
  IF p_owner_uid IS NULL OR length(btrim(p_owner_uid)) = 0
     OR p_actor_uid IS DISTINCT FROM p_owner_uid
     OR p_scope_hash !~ '^[0-9a-f]{64}$'
     OR p_terms_hash !~ '^[0-9a-f]{64}$'
     OR p_evidence_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Valid owner identity, actor and SHA-256 bindings are required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT s.* INTO submission
    FROM public.jerry_sponsorship_submissions s
   WHERE s.id = p_submission_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sponsorship submission not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.uid INTO owner_uid
    FROM public.users u
   WHERE u.id = submission.owner_user_id;

  IF owner_uid IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Sponsorship submission belongs to another owner.'
      USING ERRCODE = '42501';
  END IF;

  -- Exact retry is safe and does not mutate or append another audit event.
  IF submission.status = 'pledged' THEN
    IF submission.pledge_approval_id = p_approval_id
       AND submission.pledge_scope_hash = p_scope_hash
       AND submission.pledge_terms_hash = p_terms_hash
       AND submission.pledge_evidence_sha256 = p_evidence_sha256
       AND submission.pledged_by_uid = p_actor_uid THEN
      RETURN NEXT submission;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Submission is already pledged under a different approval or scope.'
      USING ERRCODE = '23505';
  END IF;

  SELECT so.content_sha256 INTO evidence_digest
    FROM public.storage_objects so
   WHERE so.id = submission.evidence_object_id
     AND so.user_id = submission.owner_user_id;

  IF evidence_digest IS NULL OR evidence_digest IS DISTINCT FROM p_evidence_sha256 THEN
    RAISE EXCEPTION 'Sponsorship evidence digest is missing or no longer matches.'
      USING ERRCODE = '23514';
  END IF;

  SELECT a.* INTO approval
    FROM public.jerry_security_approvals a
   WHERE a.id = p_approval_id
     AND a.owner_uid = p_owner_uid
     AND a.action = 'financial_commitment'
     AND a.status = 'approved'
     AND a.consumed_at IS NOT NULL
     AND a.reservation_id IS NULL
     AND a.created_at >= now() - interval '15 minutes'
     AND a.scope_hash = p_scope_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A fresh, consumed, owner-matching financial commitment approval with the exact scope is required.'
      USING ERRCODE = '42501';
  END IF;

  IF approval.scope_json->>'operation' IS DISTINCT FROM 'sponsorship_pledge'
     OR approval.scope_json->>'submissionId' IS DISTINCT FROM submission.id
     OR approval.scope_json->>'ownerUid' IS DISTINCT FROM p_owner_uid
     OR approval.scope_json->>'sponsorName' IS DISTINCT FROM submission.sponsor_name
     OR approval.scope_json->>'amount' IS DISTINCT FROM submission.amount::text
     OR approval.scope_json->>'currencyCode' IS DISTINCT FROM submission.currency_code
     OR approval.scope_json->>'purpose' IS DISTINCT FROM submission.purpose
     OR approval.scope_json->>'termsHash' IS DISTINCT FROM p_terms_hash
     OR approval.scope_json->>'evidenceObjectId' IS DISTINCT FROM submission.evidence_object_id
     OR approval.scope_json->>'evidenceSha256' IS DISTINCT FROM p_evidence_sha256
     OR approval.decided_by IS DISTINCT FROM p_owner_uid THEN
    RAISE EXCEPTION 'Approval scope does not exactly match the immutable sponsorship submission and evidence.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  UPDATE public.jerry_sponsorship_submissions s
     SET status = 'pledged',
         pledge_approval_id = p_approval_id,
         pledge_scope_hash = p_scope_hash,
         pledge_terms_hash = p_terms_hash,
         pledge_evidence_sha256 = p_evidence_sha256,
         pledged_by_uid = p_actor_uid,
         pledged_at = now()
   WHERE s.id = submission.id
     AND s.status = 'pending'
  RETURNING s.*;
END;
$$;

DO $$
DECLARE
  table_owner name;
  function_owner name;
BEGIN
  SELECT pg_catalog.pg_get_userbyid(c.relowner) INTO table_owner
    FROM pg_catalog.pg_class c
   WHERE c.oid = 'public.jerry_sponsorship_submissions'::regclass;
  SELECT pg_catalog.pg_get_userbyid(p.proowner) INTO function_owner
    FROM pg_catalog.pg_proc p
   WHERE p.oid = 'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)'::regprocedure;

  IF table_owner IS DISTINCT FROM current_user OR function_owner IS DISTINCT FROM table_owner THEN
    RAISE EXCEPTION 'Pledge transition function must be owned by the sponsorship table owner and migration principal.';
  END IF;

  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM PUBLIC;
  REVOKE ALL ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) FROM jerry_runtime;
  GRANT EXECUTE ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) TO jerry_runtime;

  IF pg_catalog.has_table_privilege('jerry_runtime',
       'public.jerry_sponsorship_submissions', 'UPDATE')
     OR pg_catalog.has_function_privilege('public',
       'public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Sponsorship runtime privileges are not safely constrained.';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.jerry_pledge_sponsorship_submission(text,text,text,text,text,text,text) IS
  'The sole runtime-callable pending-to-pledged transition. Caller must hold the shared Emergency STOP lease, consume the exact approval and append both audit records in the same transaction.';
