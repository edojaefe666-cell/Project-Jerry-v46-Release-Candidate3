import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { resolveRuntimeDatabaseUrl } from './runtimeDatabaseUrl.ts';
export { createMigrationPool } from './migrationPool.ts';

declare global {
  var _postgresPool: Pool | undefined;
}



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

export const pool = createPool();

export const db = drizzle(pool, { schema });
