import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { Pool } from 'pg';
import { validateBootstrapAdminTarget } from './bootstrap-target-guard.ts';

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required test environment variable: ${name}`);
  return value;
}

const host = requiredEnv('PGHOST');
const port = Number(process.env.PGPORT || 5432);
const adminUser = requiredEnv('PGUSER');
const adminPassword = requiredEnv('PGPASSWORD');
requiredEnv('PGDATABASE');
validateBootstrapAdminTarget();

const suffix = `${process.pid}_${Date.now()}`;
const database = `jerry_disposable_non_superuser_${suffix}`;
const migrationRole = `jerry_migrator_${suffix}`;
const runtimeRole = `jerry_app_${suffix}`;
const sharedAuditOwnerRole = 'jerry_security_audit_owner';
const auditOwnerRole = 'jerry_execution_control_audit_owner';
const migrationPassword = randomBytes(24).toString('hex');
const runtimePassword = randomBytes(24).toString('hex');
const quoteIdent = (value: string) => `"${value.replaceAll('"', '""')}"`;

const admin = new Pool({
  host, port, user: adminUser, password: adminPassword,
  database: process.env.PGDATABASE!, ssl: false, max: 2,
});

let createdRuntimeGroup = false;
let createdExecutionOwner = false;
let createdAuditOwner = false;
let createdSharedAuditOwner = false;
let createdMigrationRole = false;
let createdApplicationRole = false;
let createdDatabase = false;
let runtimeMembershipGranted = false;
let ownerMembershipGranted = false;
let auditOwnerMembershipGranted = false;
let sharedAuditOwnerMembershipGranted = false;
let primaryError: unknown;

function migrationUrl(): string {
  const url = new URL('postgresql://localhost/postgres');
  url.hostname = host;
  url.port = String(port);
  url.username = migrationRole;
  url.password = migrationPassword;
  url.pathname = `/${database}`;
  url.searchParams.set('sslmode', 'disable');
  return url.toString();
}

async function verify(): Promise<void> {
  const roleState = await admin.query(
    `SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolcanlogin
       FROM pg_catalog.pg_roles
      WHERE rolname = ANY($1::text[])`,
    [[migrationRole, runtimeRole, 'jerry_runtime', 'jerry_execution_control_owner', sharedAuditOwnerRole, auditOwnerRole]],
  );
  const roles = new Map(roleState.rows.map((row) => [row.rolname, row]));
  assert.equal(roles.get(migrationRole)?.rolsuper, false, 'Migration principal must not be superuser');
  assert.equal(roles.get(migrationRole)?.rolcreatedb, false, 'Migration principal must not create databases');
  assert.equal(roles.get(migrationRole)?.rolcreaterole, false, 'Migration principal must not create roles');
  assert.equal(roles.get(runtimeRole)?.rolsuper, false, 'Application login must not be superuser');
  assert.equal(roles.get(runtimeRole)?.rolcreatedb, false, 'Application login must not create databases');
  assert.equal(roles.get(runtimeRole)?.rolcreaterole, false, 'Application login must not create roles');
  assert.equal(roles.get(runtimeRole)?.rolcanlogin, true);
  assert.equal(roles.get('jerry_runtime')?.rolcanlogin, false);
  assert.equal(roles.get('jerry_execution_control_owner')?.rolcanlogin, false);
  assert.equal(roles.get(auditOwnerRole)?.rolcanlogin, false);
  assert.equal(roles.get(sharedAuditOwnerRole)?.rolcanlogin, false);

  const memberships = await admin.query(
    `SELECT parent.rolname AS parent_role, member.rolname AS member_role
       FROM pg_catalog.pg_auth_members m
       JOIN pg_catalog.pg_roles parent ON parent.oid = m.roleid
       JOIN pg_catalog.pg_roles member ON member.oid = m.member
      WHERE parent.rolname IN ('jerry_runtime', 'jerry_execution_control_owner', 'jerry_security_audit_owner', 'jerry_execution_control_audit_owner')`,
  );
  assert.deepEqual(
    memberships.rows.map((row) => [row.parent_role, row.member_role]).sort(),
    [['jerry_execution_control_owner', migrationRole], ['jerry_security_audit_owner', migrationRole], ['jerry_execution_control_audit_owner', migrationRole], ['jerry_runtime', runtimeRole]].sort(),
    'Only the migration principal may join the two protected audit/owner roles and only the app login may join runtime',
    'Only the migration principal may join the protected-function owner role and only the app login may join runtime',
  );

  const inspection = new Pool({ host, port, user: adminUser, password: adminPassword, database, ssl: false, max: 1 });
  try {
  const protectedFunctions = await inspection.query(
    `SELECT p.proname, pg_catalog.pg_get_userbyid(p.proowner) AS owner
       FROM pg_catalog.pg_proc p
       JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname IN ('jerry_lock_execution_control', 'jerry_update_execution_control', 'jerry_acquire_execution_lease')
      ORDER BY p.proname`,
  );
  assert.equal(protectedFunctions.rowCount, 3, 'All protected execution-control functions must exist');
  assert.ok(protectedFunctions.rows.every((row) => row.owner === 'jerry_execution_control_owner'),
    'Migration 0025 must transfer all three SECURITY DEFINER functions to the restricted owner role');

  const auditTriggerOwner = await inspection.query(
    `SELECT pg_catalog.pg_get_userbyid(p.proowner) AS owner
       FROM pg_catalog.pg_proc p
       JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = 'audit_jerry_execution_control_transition'`,
  );
  assert.equal(auditTriggerOwner.rowCount, 1);
  assert.equal(auditTriggerOwner.rows[0].owner, auditOwnerRole,
    'Forward migration 0029 must transfer the audit trigger function to its dedicated audit-only owner role');

  const auditOwnerPrivileges = await inspection.query(`
    SELECT
      has_schema_privilege('jerry_execution_control_audit_owner', 'public', 'USAGE') AS can_use_public,
      has_schema_privilege('jerry_execution_control_audit_owner', 'public', 'CREATE') AS can_create_public_objects,
      has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit', 'INSERT') AS can_insert_audit,
      has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit', 'SELECT') AS can_read_audit,
      has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit', 'UPDATE') AS can_update_audit,
      has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit', 'DELETE') AS can_delete_audit,
      has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit', 'TRUNCATE') AS can_truncate_audit,
      has_sequence_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit_id_seq', 'USAGE') AS can_use_audit_sequence,
      has_sequence_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit_id_seq', 'SELECT') AS can_read_audit_sequence,
      has_sequence_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control_audit_id_seq', 'UPDATE') AS can_update_audit_sequence,
      has_function_privilege('jerry_runtime', 'public.audit_jerry_execution_control_transition()', 'EXECUTE') AS runtime_can_call_audit_trigger,
      has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control', 'INSERT') AS audit_owner_can_insert_control,
      has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control', 'SELECT') AS audit_owner_can_read_control,
      has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control', 'UPDATE') AS audit_owner_can_update_control,
      has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control', 'DELETE') AS audit_owner_can_delete_control,
      has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control', 'TRUNCATE') AS audit_owner_can_truncate_control,
      has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control', 'REFERENCES') AS audit_owner_can_reference_control,
      has_table_privilege('jerry_execution_control_audit_owner', 'public.jerry_execution_control', 'TRIGGER') AS audit_owner_can_trigger_control,
      has_table_privilege('jerry_execution_control_owner', 'public.jerry_execution_control_audit', 'INSERT') AS execution_owner_can_insert_audit
  `);
  assert.deepEqual(auditOwnerPrivileges.rows[0], {
    can_use_public: true,
    can_create_public_objects: false,
    can_insert_audit: true,
    can_read_audit: false,
    can_update_audit: false,
    can_delete_audit: false,
    can_truncate_audit: false,
    can_use_audit_sequence: true,
    can_read_audit_sequence: false,
    can_update_audit_sequence: false,
    runtime_can_call_audit_trigger: false,
    audit_owner_can_insert_control: false,
    audit_owner_can_read_control: false,
    audit_owner_can_update_control: false,
    audit_owner_can_delete_control: false,
    audit_owner_can_truncate_control: false,
    audit_owner_can_reference_control: false,
    audit_owner_can_trigger_control: false,
    execution_owner_can_insert_audit: false,
  }, 'Audit trigger owner must have append-only privileges, and runtime must not execute it directly');

  const appPool = new Pool({
    host, port, user: runtimeRole, password: runtimePassword,
    database, ssl: false, max: 1,
  });
  try {
    const client = await appPool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE jerry_runtime');
      await client.query('SAVEPOINT direct_control_write_denied');
      await assert.rejects(
        client.query('UPDATE public.jerry_execution_control SET stopped = true WHERE id = 1'),
        /permission denied/i,
      );
      await client.query('ROLLBACK TO SAVEPOINT direct_control_write_denied');

      await client.query('SAVEPOINT direct_audit_write_denied');
      await assert.rejects(
        client.query("INSERT INTO public.jerry_execution_control_audit(epoch, stopped, actor_uid, reason) VALUES (999999, false, 'runtime', 'unauthorized direct insert')"),
        /permission denied/i,
      );
      await client.query('ROLLBACK TO SAVEPOINT direct_audit_write_denied');

      const control = await client.query('SELECT * FROM public.jerry_lock_execution_control()');
      assert.equal(control.rows[0]?.stopped, true, 'Runtime must observe the initial fail-closed STOP');
      const transition = await client.query(
        'SELECT * FROM public.jerry_update_execution_control($1, $2, $3, $4, $5, $6)',
        [false, 'non-superuser-bootstrap-test', 'non-superuser migration verification', false, true, 1],
      );
      assert.equal(transition.rows[0]?.stopped, false);
      assert.equal(Number(transition.rows[0]?.epoch), 2);
      await client.query('COMMIT');
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await appPool.end();
  }
  const audit = await inspection.query(
    "SELECT actor_uid, reason FROM public.jerry_execution_control_audit WHERE epoch = 2",
  );
  assert.equal(audit.rowCount, 1, 'The controlled transition must create its database audit record');
  assert.equal(audit.rows[0].actor_uid, 'non-superuser-bootstrap-test');
  assert.equal(audit.rows[0].reason, 'non-superuser migration verification');
  } finally {
    await inspection.end();
  }
}

try {
  const adminCapabilities = await admin.query(
    'SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_catalog.pg_roles WHERE rolname = current_user',
  );
  assert.equal(adminCapabilities.rowCount, 1);
  assert.ok(
    adminCapabilities.rows[0].rolsuper || (adminCapabilities.rows[0].rolcreatedb && adminCapabilities.rows[0].rolcreaterole),
    'Bootstrap administrator must be able to create and clean up disposable roles and databases',
  );

  const existing = await admin.query(
    `SELECT rolname FROM pg_catalog.pg_roles
      WHERE rolname IN ('jerry_runtime', 'jerry_execution_control_owner', 'jerry_security_audit_owner', 'jerry_execution_control_audit_owner')`,
  );
  if (!existing.rows.some((row) => row.rolname === 'jerry_runtime')) {
    await admin.query('CREATE ROLE jerry_runtime NOLOGIN');
    createdRuntimeGroup = true;
  }
  if (!existing.rows.some((row) => row.rolname === 'jerry_execution_control_owner')) {
    await admin.query('CREATE ROLE jerry_execution_control_owner NOLOGIN');
    createdExecutionOwner = true;
  }
  if (!existing.rows.some((row) => row.rolname === sharedAuditOwnerRole)) {
    await admin.query(`CREATE ROLE ${quoteIdent(sharedAuditOwnerRole)} NOLOGIN`);
    createdSharedAuditOwner = true;
  }
  if (!existing.rows.some((row) => row.rolname === auditOwnerRole)) {
    await admin.query(`CREATE ROLE ${quoteIdent(auditOwnerRole)} NOLOGIN`);
    createdAuditOwner = true;
  }

  const preexistingMembers = await admin.query(
    `SELECT parent.rolname, member.rolname AS member
       FROM pg_catalog.pg_auth_members m
       JOIN pg_catalog.pg_roles parent ON parent.oid = m.roleid
       JOIN pg_catalog.pg_roles member ON member.oid = m.member
      WHERE parent.rolname IN ('jerry_runtime', 'jerry_execution_control_owner', 'jerry_execution_control_audit_owner')`,
  );
  assert.equal(preexistingMembers.rowCount, 0,
    'Dedicated CI PostgreSQL must start without pre-existing members of Jerry protected roles');

  await admin.query(`CREATE ROLE ${quoteIdent(migrationRole)} LOGIN PASSWORD '${migrationPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT`);
  createdMigrationRole = true;
  await admin.query(`CREATE ROLE ${quoteIdent(runtimeRole)} LOGIN PASSWORD '${runtimePassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS INHERIT`);
  createdApplicationRole = true;
    await admin.query(`GRANT jerry_runtime TO ${quoteIdent(runtimeRole)}`);
  runtimeMembershipGranted = true;
  await admin.query(`CREATE DATABASE ${quoteIdent(database)} OWNER ${quoteIdent(migrationRole)}`);
  createdDatabase = true;
  const bootstrapDatabase = new Pool({ host, port, user: adminUser, password: adminPassword, database, ssl: false, max: 1 });
  try {
    await bootstrapDatabase.query(`GRANT USAGE, CREATE ON SCHEMA public TO ${quoteIdent(sharedAuditOwnerRole)}`);
  } finally { await bootstrapDatabase.end(); }
  await admin.query(`GRANT ${quoteIdent(sharedAuditOwnerRole)} TO ${quoteIdent(migrationRole)}`);
  sharedAuditOwnerMembershipGranted = true;

  const runMigrations = () => spawnSync(
    process.execPath,
    ['--import', 'tsx', 'scripts/apply-sql-migrations.ts'],
    {
      cwd: process.cwd(),
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_ENV: 'test',
        JERRY_TEST_DATABASE_SSL: 'disable',
        MIGRATION_DATABASE_URL: migrationUrl(),
      },
    },
  );

  // Negative prerequisite test: the migration principal deliberately lacks
  // membership in the protected function-owner role. Migration 0025 must
  // fail atomically; earlier successful migrations remain recorded.
  const rejected = runMigrations();
  assert.notEqual(rejected.status, 0, 'Migration 0025 must reject a principal without owner-role membership');
  assert.match(
    `${rejected.stdout}\\n${rejected.stderr}`,
    /Migration principal must be a member of jerry_execution_control_owner/i,
    'Failure must identify the exact missing prerequisite',
  );

  const inspection = new Pool({ host, port, user: adminUser, password: adminPassword, database, ssl: false, max: 1 });
  try {
    const ledger = await inspection.query(
      'SELECT migration_name FROM public.app_sql_migrations WHERE migration_name IN ($1, $2)',
      ['0025_execution_control_runtime_privileges.sql', '0028_execution_control_audit_function_owner.sql'],
    );
    assert.equal(ledger.rowCount, 0, 'Rejected migration 0025 and dependent migration 0028 must not be recorded');

    const auditFunction = await inspection.query(
      `SELECT pg_catalog.pg_get_userbyid(p.proowner) AS owner
         FROM pg_catalog.pg_proc p
         JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = 'audit_jerry_execution_control_transition'`,
    );
    assert.equal(auditFunction.rowCount, 1);
    assert.equal(auditFunction.rows[0].owner, migrationRole,
      'Failed migration 0025 must not partially transfer the 0024 audit trigger function');

    const controlTable = await inspection.query(
      `SELECT pg_catalog.pg_get_userbyid(c.relowner) AS owner
         FROM pg_catalog.pg_class c
        WHERE c.oid = 'public.jerry_execution_control'::regclass`,
    );
    assert.equal(controlTable.rows[0].owner, migrationRole,
      'Failed migration 0025 must preserve the protected table owner');
  } finally {
    await inspection.end();
  }

  // Satisfy migration 0025 but deliberately omit the separate audit-owner
  // membership. Migration 0028 applies; migration 0029 must fail atomically.
  await admin.query(`GRANT jerry_execution_control_owner TO ${quoteIdent(migrationRole)}`);
  ownerMembershipGranted = true;
  const missingAuditOwner = runMigrations();
  assert.notEqual(missingAuditOwner.status, 0, 'Migration 0029 must reject a principal without audit-owner membership');
  assert.match(`${missingAuditOwner.stdout}\\n${missingAuditOwner.stderr}`,
    /Migration principal must be able to SET ROLE jerry_execution_control_audit_owner/i);

  const partialInspection = new Pool({ host, port, user: adminUser, password: adminPassword, database, ssl: false, max: 1 });
  try {
    const ledger = await partialInspection.query(
      'SELECT migration_name FROM public.app_sql_migrations WHERE migration_name IN ($1, $2, $3)',
      ['0025_execution_control_runtime_privileges.sql', '0028_execution_control_audit_function_owner.sql', '0029_execution_control_audit_owner_isolation.sql'],
    );
    assert.deepEqual(ledger.rows.map((row) => row.migration_name).sort(),
      ['0025_execution_control_runtime_privileges.sql', '0028_execution_control_audit_function_owner.sql'].sort());
    const owner = await partialInspection.query(
      `SELECT pg_catalog.pg_get_userbyid(p.proowner) AS owner FROM pg_catalog.pg_proc p
        JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = 'audit_jerry_execution_control_transition'`,
    );
    assert.equal(owner.rows[0].owner, 'jerry_execution_control_owner',
      'Rejected migration 0029 must roll back the audit function ownership transfer');
  } finally { await partialInspection.end(); }

  await admin.query(`GRANT ${quoteIdent(auditOwnerRole)} TO ${quoteIdent(migrationRole)}`);
  auditOwnerMembershipGranted = true;

  // Use an administrator connection to the disposable database itself.
  // The shared admin pool remains connected to PGDATABASE, not this database.
  const adversarialAdmin = new Pool({ host, port, user: adminUser, password: adminPassword, database, ssl: false, max: 1 });
  try {
    // PUBLIC INSERT is inherited by the audit-owner role. Migration 0029 must
    // reject it before recording the migration or changing function ownership.
    await adversarialAdmin.query('GRANT INSERT ON TABLE public.jerry_execution_control_audit TO PUBLIC');
    const inheritedPublicGrant = runMigrations();
    assert.notEqual(inheritedPublicGrant.status, 0,
      'Migration 0029 must reject an inherited PUBLIC INSERT grant on the audit table');
    assert.match(`${inheritedPublicGrant.stdout}\\n${inheritedPublicGrant.stderr}`,
      /Audit-owner role has unexpected effective privileges before migration 0029/i);

    const inheritedGrantInspection = new Pool({ host, port, user: adminUser, password: adminPassword, database, ssl: false, max: 1 });
    try {
      const ledger = await inheritedGrantInspection.query(
        'SELECT migration_name FROM public.app_sql_migrations WHERE migration_name = $1',
        ['0029_execution_control_audit_owner_isolation.sql'],
      );
      assert.equal(ledger.rowCount, 0,
        'Rejected inherited PUBLIC privilege must leave migration 0029 unrecorded');
      const owner = await inheritedGrantInspection.query(
        `SELECT pg_catalog.pg_get_userbyid(p.proowner) AS owner
           FROM pg_catalog.pg_proc p
           JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public' AND p.proname = 'audit_jerry_execution_control_transition'`,
      );
      assert.equal(owner.rows[0].owner, 'jerry_execution_control_owner',
        'Rejected migration 0029 must preserve the pre-migration audit function owner');
    } finally { await inheritedGrantInspection.end(); }
  } finally {
    try { await adversarialAdmin.query('REVOKE INSERT ON TABLE public.jerry_execution_control_audit FROM PUBLIC'); }
    finally { await adversarialAdmin.end(); }
  }
  const migration = runMigrations();
  if (migration.status !== 0) {
    throw new Error(`Non-superuser migration retry failed.\\n${migration.stdout}\\n${migration.stderr}`);
  }
  await verify();
  process.stdout.write('PASS: missing execution-owner and audit-owner memberships were rejected; migration 0029 applied after its prerequisite was granted. Role separation verified.\\n');
} catch (error) {
  primaryError = error;
  throw error;
} finally {
  const cleanupErrors: unknown[] = [];
  if (createdDatabase) {
    try { await admin.query(`DROP DATABASE IF EXISTS ${quoteIdent(database)}`); }
    catch (error) { cleanupErrors.push(error); }
  }
  if (runtimeMembershipGranted) {
    try { await admin.query(`REVOKE jerry_runtime FROM ${quoteIdent(runtimeRole)}`); }
    catch (error) { cleanupErrors.push(error); }
  }
  if (ownerMembershipGranted) {
    try { await admin.query(`REVOKE jerry_execution_control_owner FROM ${quoteIdent(migrationRole)}`); }
    catch (error) { cleanupErrors.push(error); }
  }
  if (sharedAuditOwnerMembershipGranted) {
    try { await admin.query(`REVOKE ${quoteIdent(sharedAuditOwnerRole)} FROM ${quoteIdent(migrationRole)}`); }
    catch (error) { cleanupErrors.push(error); }
  }
  if (auditOwnerMembershipGranted) {
    try { await admin.query(`REVOKE ${quoteIdent(auditOwnerRole)} FROM ${quoteIdent(migrationRole)}`); }
    catch (error) { cleanupErrors.push(error); }
  }
  if (createdApplicationRole) {
    try { await admin.query(`DROP ROLE IF EXISTS ${quoteIdent(runtimeRole)}`); }
    catch (error) { cleanupErrors.push(error); }
  }
  if (createdMigrationRole) {
    try { await admin.query(`DROP ROLE IF EXISTS ${quoteIdent(migrationRole)}`); }
    catch (error) { cleanupErrors.push(error); }
  }
  if (createdRuntimeGroup) {
    try { await admin.query('DROP ROLE IF EXISTS jerry_runtime'); }
    catch (error) { cleanupErrors.push(error); }
  }
  if (createdExecutionOwner) {
    try { await admin.query('DROP ROLE IF EXISTS jerry_execution_control_owner'); }
    catch (error) { cleanupErrors.push(error); }
  }
  if (createdSharedAuditOwner) {
    try { await admin.query(`DROP ROLE IF EXISTS ${quoteIdent(sharedAuditOwnerRole)}`); }
    catch (error) { cleanupErrors.push(error); }
  }
  if (createdAuditOwner) {
    try { await admin.query(`DROP ROLE IF EXISTS ${quoteIdent(auditOwnerRole)}`); }
    catch (error) { cleanupErrors.push(error); }
  }
  try { await admin.end(); } catch (error) { cleanupErrors.push(error); }
  if (cleanupErrors.length) {
    throw new AggregateError(primaryError ? [primaryError, ...cleanupErrors] : cleanupErrors,
      'Non-superuser migration harness cleanup failed.');
  }
}
