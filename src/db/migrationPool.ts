import { Pool } from 'pg';

/**
 * Creates an isolated pool for the SQL migration runner.
 * This module deliberately has no runtime database-pool singleton or import-time connection.
 */
export const createMigrationPool = () => {
  const migrationDatabaseUrl = process.env.MIGRATION_DATABASE_URL?.trim();

  if (process.env.NODE_ENV === 'production' && !migrationDatabaseUrl) {
    throw new Error('MIGRATION_DATABASE_URL must be set for production migrations.');
  }

  const isolatedTestDatabase = process.env.NODE_ENV === 'test'
    && process.env.JERRY_TEST_DATABASE_SSL === 'disable';

  if (migrationDatabaseUrl) {
    return new Pool({
      connectionString: migrationDatabaseUrl,
      ssl: isolatedTestDatabase ? false : { rejectUnauthorized: true },
      max: 3,
      connectionTimeoutMillis: 15000,
    });
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    return new Pool({
      connectionString: databaseUrl,
      ssl: { rejectUnauthorized: true },
      max: 3,
      connectionTimeoutMillis: 15000,
    });
  }

  return new Pool({
    host: process.env.SQL_HOST,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    max: 3,
    connectionTimeoutMillis: 15000,
  });
};
