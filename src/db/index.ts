import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { resolveMigrationDatabaseUrl } from './migrationConnection.ts';
import { resolveRuntimeDatabaseUrl } from './runtimeDatabaseUrl.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createMigrationPool = () => {
  const migrationDatabaseUrl = resolveMigrationDatabaseUrl();

  if (!migrationDatabaseUrl) return createPool();

  return new Pool({
    connectionString: migrationDatabaseUrl,
    // Keep TLS certificate verification enabled for the direct Neon connection.
    ssl: { rejectUnauthorized: true },
    max: 3,
    connectionTimeoutMillis: 15000,
  });
};

export const createPool = () => {
  if (!global._postgresPool) {
    const databaseUrl = resolveRuntimeDatabaseUrl();
    global._postgresPool = new Pool({
      ...(databaseUrl
        ? {
            connectionString: databaseUrl,
            // Neon requires TLS. Keep certificate verification enabled.
            ssl: { rejectUnauthorized: true },
          }
        : {
            // Backwards-compatible local/test configuration.
            host: process.env.SQL_HOST,
            user: process.env.SQL_USER,
            password: process.env.SQL_PASSWORD,
            database: process.env.SQL_DB_NAME,
          }),
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
