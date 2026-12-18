import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ALLOWED_DATABASE = /^jerry_(?:test|ci|disposable|bootstrap|tenant_test)(?:_|$)/i;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

function assertLoopbackHost(hostname) {
  const normalized = String(hostname ?? '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!LOOPBACK_HOSTS.has(normalized)) {
    throw new Error('Refusing forced schema push: database host must be loopback.');
  }
}

function databaseTargetFromEnvironment(env) {
  const connectionString = env.MIGRATION_DATABASE_URL || env.DATABASE_URL;
  if (connectionString) {
    let parsed;
    try {
      parsed = new URL(connectionString);
    } catch {
      throw new Error('Database URL is invalid; refusing forced schema push.');
    }
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
      throw new Error('Database URL must use PostgreSQL; refusing forced schema push.');
    }
    const queryKeys = [...parsed.searchParams.keys()];
    const sslModes = parsed.searchParams.getAll('sslmode');
    const hasOnlySafeSslMode = queryKeys.length === 1
      && queryKeys[0].toLowerCase() === 'sslmode'
      && sslModes.length === 1
      && sslModes[0].toLowerCase() === 'disable';
    if (queryKeys.length > 0 && !hasOnlySafeSslMode) {
      throw new Error('Database URL query parameters are not permitted except sslmode=disable; refusing forced schema push.');
    }
    assertLoopbackHost(parsed.hostname);
    const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    if (!databaseName) throw new Error('Database URL does not identify a database.');
    return databaseName;
  }

  assertLoopbackHost(env.SQL_HOST || env.PGHOST);
  return (env.SQL_DB_NAME || env.PGDATABASE || '').trim();
}

export function validateDrizzlePushEnvironment(env = process.env) {
  if (env.NODE_ENV !== 'test') {
    throw new Error('Forced Drizzle schema push is permitted only when NODE_ENV=test.');
  }
  if (env.JERRY_ALLOW_DRIZZLE_PUSH !== '1') {
    throw new Error('Set JERRY_ALLOW_DRIZZLE_PUSH=1 explicitly for a disposable test database.');
  }
  const databaseName = databaseTargetFromEnvironment(env);
  if (!ALLOWED_DATABASE.test(databaseName)) {
    throw new Error('Refusing forced schema push: database name is not on the disposable-test allowlist.');
  }
  return { databaseName };
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath && fileURLToPath(import.meta.url) === invokedPath) {
  try {
    const { databaseName } = validateDrizzlePushEnvironment();
    process.stdout.write('Disposable database schema-push gate passed for ' + databaseName + '.\n');
  } catch (error) {
    process.stderr.write('DRIZZLE PUSH BLOCKED: ' + (error instanceof Error ? error.message : 'Unknown validation error') + '\n');
    process.exitCode = 1;
  }
}
