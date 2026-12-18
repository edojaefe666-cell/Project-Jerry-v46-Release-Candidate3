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

  // node-postgres connection-string SSL options can override the Pool's ssl
  // object. Reject modes that permit or require plaintext so migrations cannot
  // silently downgrade TLS despite ssl.rejectUnauthorized being configured.
  const sslModes = parsedUrl.searchParams.getAll('sslmode').map((mode) => mode.toLowerCase());
  const allowedSslModes = new Set(['require', 'verify-ca', 'verify-full']);
  if (sslModes.some((mode) => !allowedSslModes.has(mode))) {
    throw new Error('MIGRATION_DATABASE_URL sslmode must require TLS with certificate verification.');
  }

  return directUrl;
}

export function isSqlMigrationFilename(name: string): boolean {
  return /^\\d{4}_.+\\.sql$/.test(name);
}
