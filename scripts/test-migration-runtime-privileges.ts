import assert from 'node:assert/strict';
import { Pool } from 'pg';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

if (process.env.CI !== 'true' || process.env.NODE_ENV !== 'test') {
  throw new Error('Migration privilege verification is restricted to CI test mode.');
}
const host = required('PGHOST').toLowerCase();
const database = required('PGDATABASE');
const user = required('PGUSER');
const password = required('PGPASSWORD');
const port = Number(process.env.PGPORT || '5432');
if (!['127.0.0.1', 'localhost', '::1'].includes(host)
  || database !== 'jerry_test'
  || user !== 'jerry_test'
  || port !== 5432) {
  throw new Error('Migration privilege verification requires the disposable local jerry_test PostgreSQL service.');
}

const pool = new Pool({ host, port, user, password, database, ssl: false, max: 1 });
try {
  const privileges = await pool.query(`
    SELECT
      has_table_privilege('jerry_runtime', 'public.app_sql_migrations', 'SELECT') AS registry_select,
      has_table_privilege('jerry_runtime', 'public.app_sql_migrations', 'INSERT') AS registry_insert,
      has_table_privilege('jerry_runtime', 'public.jerry_execution_control', 'SELECT') AS control_select,
      has_table_privilege('jerry_runtime', 'public.jerry_execution_control', 'UPDATE') AS control_update,
      has_table_privilege('jerry_runtime', 'public.jerry_execution_control_audit', 'INSERT') AS control_audit_insert,
      has_table_privilege('jerry_runtime', 'public.jerry_emergency_stop_requests', 'INSERT') AS stop_receipt_insert,
      has_schema_privilege('jerry_runtime', 'public', 'CREATE') AS runtime_schema_create,
      has_function_privilege('jerry_runtime', 'public.jerry_update_execution_control(boolean,text,text,boolean,boolean,bigint)', 'EXECUTE') AS transition_execute,
      has_function_privilege('jerry_runtime', 'public.audit_jerry_execution_control_transition()', 'EXECUTE') AS audit_trigger_execute
  `);
  const p = privileges.rows[0];
  assert.equal(p.registry_select, true, 'The runtime role must be able to read readiness migration evidence.');
  assert.equal(p.registry_insert, false, 'The runtime role must not write the migration registry.');
  assert.equal(p.control_select, true, 'The runtime role must be able to read shared STOP state.');
  assert.equal(p.control_update, false, 'The runtime role must not directly update shared STOP state.');
  assert.equal(p.control_audit_insert, false, 'The runtime role must not directly write the immutable STOP audit.');
  assert.equal(p.stop_receipt_insert, true, 'The runtime role may append owner-bound STOP request receipts.');
  assert.equal(p.runtime_schema_create, false, 'The runtime role must not create objects in public.');
  assert.equal(p.transition_execute, true, 'The runtime role must use the restricted transition function.');
  assert.equal(p.audit_trigger_execute, false, 'The runtime role must not invoke the audit trigger function directly.');

  const roles = await pool.query(`
    SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
      FROM pg_catalog.pg_roles
     WHERE rolname IN (
       'jerry_runtime',
       'jerry_execution_control_owner',
       'jerry_security_audit_owner',
       'jerry_execution_control_audit_owner'
     )
     ORDER BY rolname
  `);
  assert.equal(roles.rowCount, 4, 'All four restricted roles must exist.');
  for (const role of roles.rows) {
    assert.equal(role.rolcanlogin, false, `${role.rolname} must be NOLOGIN.`);
    for (const flag of ['rolsuper', 'rolcreatedb', 'rolcreaterole', 'rolreplication', 'rolbypassrls']) {
      assert.equal(role[flag], false, `${role.rolname} must not have ${flag}.`);
    }
  }

  const owners = await pool.query(`
    SELECT p.proname, r.rolname AS owner
      FROM pg_catalog.pg_proc p
      JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
      JOIN pg_catalog.pg_roles r ON r.oid = p.proowner
     WHERE n.nspname = 'public'
       AND p.proname IN (
         'jerry_lock_execution_control',
         'jerry_update_execution_control',
         'jerry_acquire_execution_lease',
         'audit_jerry_execution_control_transition'
       )
  `);
  const ownerByFunction = new Map(owners.rows.map(row => [row.proname, row.owner]));
  for (const name of ['jerry_lock_execution_control', 'jerry_update_execution_control', 'jerry_acquire_execution_lease']) {
    assert.equal(ownerByFunction.get(name), 'jerry_execution_control_owner', `${name} must have the restricted execution-control owner.`);
  }
  assert.equal(ownerByFunction.get('audit_jerry_execution_control_transition'), 'jerry_execution_control_audit_owner',
    'The audit trigger function must have its separate least-privilege owner.');

  process.stdout.write('PASS: migration registry, shared STOP, audit, and NOLOGIN role privileges are correctly isolated.\\n');
} finally {
  await pool.end();
}
