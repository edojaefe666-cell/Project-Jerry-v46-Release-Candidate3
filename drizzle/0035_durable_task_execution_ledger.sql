-- Durable, owner-bound execution ledger. This schema does not dispatch work:
-- only a future worker may move an admitted execution into an external side effect.
CREATE UNIQUE INDEX IF NOT EXISTS jerry_tasks_tenant_task_unique
  ON jerry_tasks(tenant_id, task_id);

CREATE UNIQUE INDEX IF NOT EXISTS jerry_owner_tenants_owner_tenant_unique
  ON jerry_owner_tenants(owner_user_id, tenant_id);

CREATE TABLE IF NOT EXISTS jerry_task_executions (
  execution_id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  task_id uuid NOT NULL,
  owner_user_id integer NOT NULL,
  owner_uid text NOT NULL CHECK (length(owner_uid) BETWEEN 1 AND 256),
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 256),
  action text NOT NULL CHECK (action IN ('outgoing_payment','bitcoin_transfer','purchase','subscription','contract','financial_commitment','confidential_external_share','high_impact_change')),
  payload_sha256 text NOT NULL CHECK (payload_sha256 ~ '^[a-f0-9]{64}$'),
  task_definition_sha256 text NOT NULL CHECK (task_definition_sha256 ~ '^[a-f0-9]{64}$'),
  approval_id text NOT NULL,
  approval_reservation_id text NOT NULL,
  approval_scope_sha256 text NOT NULL CHECK (approval_scope_sha256 ~ '^[a-f0-9]{64}  status text NOT NULL CHECK (status IN (
    'admitted','claimed','executing','succeeded','failed','cancelled',
    'interrupted','reconciliation_required'
  )),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts integer NOT NULL CHECK (max_attempts BETWEEN 1 AND 20),
  fencing_token bigint NOT NULL DEFAULT 0 CHECK (fencing_token >= 0),
  stop_epoch bigint NOT NULL CHECK (stop_epoch >= 1),
  lease_token_sha256 text CHECK (lease_token_sha256 IS NULL OR lease_token_sha256 ~ '^[a-f0-9]{64}$'),
  lease_expires_at timestamptz,
  external_reference text,
  result_json jsonb,
  failure_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  UNIQUE (tenant_id, idempotency_key),
  UNIQUE (approval_id),
  UNIQUE (approval_reservation_id),
  UNIQUE (execution_id, tenant_id),
  FOREIGN KEY (task_id, tenant_id)
    REFERENCES jerry_tasks(task_id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (owner_user_id, tenant_id)
    REFERENCES jerry_owner_tenants(owner_user_id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (approval_id)
    REFERENCES jerry_security_approvals(id) ON DELETE RESTRICT,
  CHECK ((lease_token_sha256 IS NULL) = (lease_expires_at IS NULL)),
  CHECK (
    (status IN ('succeeded','failed','cancelled') AND finished_at IS NOT NULL)
    OR (status NOT IN ('succeeded','failed','cancelled') AND finished_at IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS jerry_task_executions_tenant_status_created_idx
  ON jerry_task_executions(tenant_id, status, created_at);
CREATE INDEX IF NOT EXISTS jerry_task_executions_recovery_idx
  ON jerry_task_executions(status, lease_expires_at)
  WHERE status IN ('claimed','executing','interrupted','reconciliation_required');

-- Attempt records are immutable evidence, separate from the mutable current state.
CREATE TABLE IF NOT EXISTS jerry_task_execution_attempts (
  attempt_id uuid PRIMARY KEY,
  execution_id uuid NOT NULL,
  tenant_id uuid NOT NULL,
  attempt_number integer NOT NULL CHECK (attempt_number >= 1),
  fencing_token bigint NOT NULL CHECK (fencing_token >= 1),
  status text NOT NULL CHECK (status IN (
    'claimed','started','succeeded','failed','interrupted','reconciliation_required','cancelled'
  )),
  worker_id text NOT NULL CHECK (length(worker_id) BETWEEN 1 AND 256),
  stop_epoch bigint NOT NULL CHECK (stop_epoch >= 1),
  started_at timestamptz NOT NULL,
  finished_at timestamptz,
  external_reference text,
  outcome_json jsonb,
  failure_code text,
  UNIQUE (execution_id, attempt_number),
  FOREIGN KEY (execution_id, tenant_id)
    REFERENCES jerry_task_executions(execution_id, tenant_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS jerry_task_execution_attempts_history_idx
  ON jerry_task_execution_attempts(tenant_id, execution_id, attempt_number);

CREATE OR REPLACE FUNCTION jerry_reject_task_execution_attempt_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry task execution attempts are append-only.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_task_execution_attempts_immutable ON jerry_task_execution_attempts;
CREATE TRIGGER jerry_task_execution_attempts_immutable
  BEFORE UPDATE OR DELETE ON jerry_task_execution_attempts
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_task_execution_attempt_mutation();


CREATE OR REPLACE FUNCTION jerry_validate_task_execution_owner()
RETURNS trigger LANGUAGE plpgsql AS $
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users
    WHERE id = NEW.owner_user_id AND uid = NEW.owner_uid
  ) THEN
    RAISE EXCEPTION 'Jerry task execution owner identity does not match its immutable owner account.';
  END IF;
  RETURN NEW;
END;
$;
DROP TRIGGER IF EXISTS jerry_task_execution_owner_valid ON jerry_task_executions;
CREATE TRIGGER jerry_task_execution_owner_valid
  BEFORE INSERT OR UPDATE ON jerry_task_executions
  FOR EACH ROW EXECUTE FUNCTION jerry_validate_task_execution_owner();


CREATE OR REPLACE FUNCTION jerry_validate_task_execution_approval()
RETURNS trigger LANGUAGE plpgsql AS $
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM jerry_security_approvals approval
    WHERE approval.id = NEW.approval_id
      AND approval.owner_uid = NEW.owner_uid
      AND approval.action = NEW.action
      AND approval.status = 'approved'
      AND approval.consumed_at IS NULL
      AND approval.reservation_id = NEW.approval_reservation_id
      AND approval.scope_hash = NEW.approval_scope_sha256
  ) THEN
    RAISE EXCEPTION 'Jerry task execution requires a fresh, owner-matched, exact-scope approval reservation.';
  END IF;
  RETURN NEW;
END;
$;
DROP TRIGGER IF EXISTS jerry_task_execution_approval_valid ON jerry_task_executions;
CREATE TRIGGER jerry_task_execution_approval_valid
  BEFORE INSERT ON jerry_task_executions
  FOR EACH ROW EXECUTE FUNCTION jerry_validate_task_execution_approval();

CREATE OR REPLACE FUNCTION jerry_guard_task_execution_scope()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.execution_id IS DISTINCT FROM OLD.execution_id
    OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
    OR NEW.task_id IS DISTINCT FROM OLD.task_id
    OR NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
    OR NEW.owner_uid IS DISTINCT FROM OLD.owner_uid
    OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
    OR NEW.action IS DISTINCT FROM OLD.action
    OR NEW.payload_sha256 IS DISTINCT FROM OLD.payload_sha256
    OR NEW.task_definition_sha256 IS DISTINCT FROM OLD.task_definition_sha256
    OR NEW.approval_id IS DISTINCT FROM OLD.approval_id
    OR NEW.approval_reservation_id IS DISTINCT FROM OLD.approval_reservation_id
    OR NEW.approval_scope_sha256 IS DISTINCT FROM OLD.approval_scope_sha256
    OR NEW.max_attempts IS DISTINCT FROM OLD.max_attempts THEN
    RAISE EXCEPTION 'Jerry task execution authorization scope is immutable.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS jerry_task_execution_scope_immutable ON jerry_task_executions;
CREATE TRIGGER jerry_task_execution_scope_immutable
  BEFORE UPDATE ON jerry_task_executions
  FOR EACH ROW EXECUTE FUNCTION jerry_guard_task_execution_scope();
),
  status text NOT NULL CHECK (status IN (
    'admitted','claimed','executing','succeeded','failed','cancelled',
    'interrupted','reconciliation_required'
  )),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts integer NOT NULL CHECK (max_attempts BETWEEN 1 AND 20),
  fencing_token bigint NOT NULL DEFAULT 0 CHECK (fencing_token >= 0),
  stop_epoch bigint NOT NULL CHECK (stop_epoch >= 1),
  lease_token_sha256 text CHECK (lease_token_sha256 IS NULL OR lease_token_sha256 ~ '^[a-f0-9]{64}$'),
  lease_expires_at timestamptz,
  external_reference text,
  result_json jsonb,
  failure_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  UNIQUE (tenant_id, idempotency_key),
  UNIQUE (approval_id),
  UNIQUE (approval_reservation_id),
  UNIQUE (execution_id, tenant_id),
  FOREIGN KEY (task_id, tenant_id)
    REFERENCES jerry_tasks(task_id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (owner_user_id, tenant_id)
    REFERENCES jerry_owner_tenants(owner_user_id, tenant_id) ON DELETE RESTRICT,
  FOREIGN KEY (approval_id)
    REFERENCES jerry_security_approvals(id) ON DELETE RESTRICT,
  CHECK ((lease_token_sha256 IS NULL) = (lease_expires_at IS NULL)),
  CHECK (
    (status IN ('succeeded','failed','cancelled') AND finished_at IS NOT NULL)
    OR (status NOT IN ('succeeded','failed','cancelled') AND finished_at IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS jerry_task_executions_tenant_status_created_idx
  ON jerry_task_executions(tenant_id, status, created_at);
CREATE INDEX IF NOT EXISTS jerry_task_executions_recovery_idx
  ON jerry_task_executions(status, lease_expires_at)
  WHERE status IN ('claimed','executing','interrupted','reconciliation_required');

-- Attempt records are immutable evidence, separate from the mutable current state.
CREATE TABLE IF NOT EXISTS jerry_task_execution_attempts (
  attempt_id uuid PRIMARY KEY,
  execution_id uuid NOT NULL,
  tenant_id uuid NOT NULL,
  attempt_number integer NOT NULL CHECK (attempt_number >= 1),
  fencing_token bigint NOT NULL CHECK (fencing_token >= 1),
  status text NOT NULL CHECK (status IN (
    'claimed','started','succeeded','failed','interrupted','reconciliation_required','cancelled'
  )),
  worker_id text NOT NULL CHECK (length(worker_id) BETWEEN 1 AND 256),
  stop_epoch bigint NOT NULL CHECK (stop_epoch >= 1),
  started_at timestamptz NOT NULL,
  finished_at timestamptz,
  external_reference text,
  outcome_json jsonb,
  failure_code text,
  UNIQUE (execution_id, attempt_number),
  FOREIGN KEY (execution_id, tenant_id)
    REFERENCES jerry_task_executions(execution_id, tenant_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS jerry_task_execution_attempts_history_idx
  ON jerry_task_execution_attempts(tenant_id, execution_id, attempt_number);

CREATE OR REPLACE FUNCTION jerry_reject_task_execution_attempt_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Jerry task execution attempts are append-only.';
END;
$$;
DROP TRIGGER IF EXISTS jerry_task_execution_attempts_immutable ON jerry_task_execution_attempts;
CREATE TRIGGER jerry_task_execution_attempts_immutable
  BEFORE UPDATE OR DELETE ON jerry_task_execution_attempts
  FOR EACH ROW EXECUTE FUNCTION jerry_reject_task_execution_attempt_mutation();


CREATE OR REPLACE FUNCTION jerry_validate_task_execution_owner()
RETURNS trigger LANGUAGE plpgsql AS $
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users
    WHERE id = NEW.owner_user_id AND uid = NEW.owner_uid
  ) THEN
    RAISE EXCEPTION 'Jerry task execution owner identity does not match its immutable owner account.';
  END IF;
  RETURN NEW;
END;
$;
DROP TRIGGER IF EXISTS jerry_task_execution_owner_valid ON jerry_task_executions;
CREATE TRIGGER jerry_task_execution_owner_valid
  BEFORE INSERT OR UPDATE ON jerry_task_executions
  FOR EACH ROW EXECUTE FUNCTION jerry_validate_task_execution_owner();

CREATE OR REPLACE FUNCTION jerry_guard_task_execution_scope()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.execution_id IS DISTINCT FROM OLD.execution_id
    OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
    OR NEW.task_id IS DISTINCT FROM OLD.task_id
    OR NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
    OR NEW.owner_uid IS DISTINCT FROM OLD.owner_uid
    OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
    OR NEW.action IS DISTINCT FROM OLD.action
    OR NEW.payload_sha256 IS DISTINCT FROM OLD.payload_sha256
    OR NEW.task_definition_sha256 IS DISTINCT FROM OLD.task_definition_sha256
    OR NEW.approval_id IS DISTINCT FROM OLD.approval_id
    OR NEW.approval_reservation_id IS DISTINCT FROM OLD.approval_reservation_id
    OR NEW.max_attempts IS DISTINCT FROM OLD.max_attempts THEN
    RAISE EXCEPTION 'Jerry task execution authorization scope is immutable.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS jerry_task_execution_scope_immutable ON jerry_task_executions;
CREATE TRIGGER jerry_task_execution_scope_immutable
  BEFORE UPDATE ON jerry_task_executions
  FOR EACH ROW EXECUTE FUNCTION jerry_guard_task_execution_scope();
