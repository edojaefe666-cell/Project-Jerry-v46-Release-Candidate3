import { Pool } from 'pg';
import { assertSafePostgresConnectionUrl, resolveRuntimeDatabaseUrl } from './runtimeDatabaseUrl.ts';

const ALLOWED_TEST_DATABASE = /^jerry_(?:test|ci|disposable|bootstrap|tenant_test)(?:_|$)/i;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

type MigrationEnvironment = Record<string, string | undefined>;

/**
 * Test-mode migrations may connect only to an explicitly local disposable database.
 * This guard applies to both URL-based and discrete PG* configuration.
 */
export function validateTestMigrationTarget(env: MigrationEnvironment = process.env): void {
  if (env.NODE_ENV !== 'test') return;

  const connectionString = env.MIGRATION_DATABASE_URL?.trim() || env.DATABASE_URL?.trim();
  let hostname: string | undefined;
  let databaseName: string;

  if (connectionString) {
    let parsed: URL;
    try {
      parsed = new URL(connectionString);
    } catch {
      throw new Error('Test migration database URL is invalid.');
    }
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
      throw new Error('Test migration database URL must use PostgreSQL.');
    }
    const queryKeys = [...parsed.searchParams.keys()];
    const sslModes = parsed.searchParams.getAll('sslmode');
    const hasOnlySafeSslMode = queryKeys.length === 1
      && queryKeys[0].toLowerCase() === 'sslmode'
      && sslModes.length === 1
      && sslModes[0].toLowerCase() === 'disable';
    if (queryKeys.length > 0 && !hasOnlySafeSslMode) {
      throw new Error('Test migration database URL query parameters are not permitted except sslmode=disable.');
    }
    hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  } else {
    hostname = (env.SQL_HOST || env.PGHOST || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
    databaseName = (env.SQL_DB_NAME || env.PGDATABASE || '').trim();
  }

  if (!LOOPBACK_HOSTS.has(hostname || '')) {
    throw new Error('Test migrations are restricted to a loopback database host.');
  }
  if (!ALLOWED_TEST_DATABASE.test(databaseName)) {
    throw new Error('Test migrations are restricted to an approved disposable database name.');
  }
}


/** Production migration URLs must preserve the application's TLS and endpoint policy. */
export function validateProductionMigrationUrl(
  value: string,
  variableName = 'MIGRATION_DATABASE_URL',
): string {
  const safeUrl = assertSafePostgresConnectionUrl(value, variableName);
  const hostname = new URL(safeUrl).hostname.toLowerCase();
  if (hostname.includes('-pooler')) {
    throw new Error(`${variableName} must use a direct database endpoint, not a pooled endpoint.`);
  }
  return safeUrl;
}

export function resolveMigrationDatabaseUrl(
  env: MigrationEnvironment = process.env,
): string | undefined {
  const directUrl = env.MIGRATION_DATABASE_URL?.trim();
  if (env.NODE_ENV === 'production' && !directUrl) {
    throw new Error('MIGRATION_DATABASE_URL must be set for production migrations.');
  }
  if (!directUrl) return undefined;

  // Test mode permits exactly the loopback/disposable target exception checked
  // above, including sslmode=disable for the local PostgreSQL service only.
  if (env.NODE_ENV === 'test') {
    validateTestMigrationTarget(env);
    return directUrl;
  }
  return validateProductionMigrationUrl(directUrl, 'MIGRATION_DATABASE_URL');
}

/**
 * Creates an isolated pool for the SQL migration runner.
 * This module deliberately has no runtime database-pool singleton or import-time connection.
 */
export const createMigrationPool = (env: MigrationEnvironment = process.env) => {
  validateTestMigrationTarget(env);
  const migrationDatabaseUrl = resolveMigrationDatabaseUrl(env);
  const isolatedTestDatabase = env.NODE_ENV === 'test';

  if (migrationDatabaseUrl) {
    return new Pool({
      connectionString: migrationDatabaseUrl,
      ssl: isolatedTestDatabase ? false : { rejectUnauthorized: true },
      max: 3,
      connectionTimeoutMillis: 15000,
    });
  }

  const databaseUrl = isolatedTestDatabase
    ? env.DATABASE_URL?.trim()
    : resolveRuntimeDatabaseUrl(env);
  if (databaseUrl) {
    const migrationFallbackUrl = isolatedTestDatabase
      ? databaseUrl
      : validateProductionMigrationUrl(databaseUrl, 'DATABASE_URL');
    return new Pool({
      connectionString: migrationFallbackUrl,
      ssl: isolatedTestDatabase ? false : { rejectUnauthorized: true },
      max: 3,
      connectionTimeoutMillis: 15000,
    });
  }

  return new Pool({
    host: env.SQL_HOST,
    user: env.SQL_USER,
    password: env.SQL_PASSWORD,
    database: env.SQL_DB_NAME,
    max: 3,
    connectionTimeoutMillis: 15000,
  });
};
