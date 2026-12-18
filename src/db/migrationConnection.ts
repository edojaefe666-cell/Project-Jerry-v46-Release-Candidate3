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

  let hostname: string;
  try {
    hostname = new URL(directUrl).hostname.toLowerCase();
  } catch {
    throw new Error('MIGRATION_DATABASE_URL must be a valid URL.');
  }

  const protocol = new URL(directUrl).protocol;
  if (protocol !== 'postgres:' && protocol !== 'postgresql:') {
    throw new Error('MIGRATION_DATABASE_URL must use the PostgreSQL protocol.');
  }

  if (hostname.includes('-pooler')) {
    throw new Error('MIGRATION_DATABASE_URL must use a direct database endpoint, not a pooled endpoint.');
  }

  return directUrl;
}

export function isSqlMigrationFilename(name: string): boolean {
  return /^\d{4}_.+\.sql$/.test(name);
}
