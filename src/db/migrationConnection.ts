import { assertSafePostgresConnectionUrl } from './runtimeDatabaseUrl.ts';

export type MigrationEnvironment = {
  NODE_ENV?: string;
  MIGRATION_DATABASE_URL?: string;
};

export function resolveMigrationDatabaseUrl(
  env: MigrationEnvironment = process.env,
): string | undefined {
  const directUrl = env.MIGRATION_DATABASE_URL?.trim();

  if (env.NODE_ENV === 'production' && !directUrl) {
    throw new Error('MIGRATION_DATABASE_URL must be set for production migrations.');
  }

  if (!directUrl) return undefined;

  assertSafePostgresConnectionUrl(directUrl, 'MIGRATION_DATABASE_URL');

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(directUrl);
  } catch {
    throw new Error('MIGRATION_DATABASE_URL must be a valid URL.');
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  const protocol = parsedUrl.protocol;
  if (protocol !== 'postgres:' && protocol !== 'postgresql:') {
    throw new Error('MIGRATION_DATABASE_URL must use the PostgreSQL protocol.');
  }

  if (hostname.includes('-pooler')) {
    throw new Error('MIGRATION_DATABASE_URL must use a direct database endpoint, not a pooled endpoint.');
  }

  // SSL and endpoint override parameters are rejected by the shared URL guard.


  return directUrl;
}

export function isSqlMigrationFilename(name: string): boolean {
  return /^\d{4}_.+\.sql$/.test(name);
}
