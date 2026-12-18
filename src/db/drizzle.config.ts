import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';
import { resolveMigrationDatabaseUrl } from './migrationConnection.ts';
import { resolveRuntimeDatabaseUrl } from './runtimeDatabaseUrl.ts';

dotenv.config();

const migrationDatabaseUrl = resolveMigrationDatabaseUrl();
// Runtime DATABASE_URL remains a local/test fallback only; production requires the direct URL above.
const databaseUrl = migrationDatabaseUrl || resolveRuntimeDatabaseUrl();
const sqlHost = process.env.SQL_HOST;
const sqlDbName = process.env.SQL_DB_NAME;
const user = process.env.SQL_ADMIN_USER;
const password = process.env.SQL_ADMIN_PASSWORD;

if (!databaseUrl) {
  if (!sqlHost) throw new Error('MIGRATION_DATABASE_URL, DATABASE_URL, or SQL_HOST must be set in environment variables.');
  if (!sqlDbName) throw new Error('SQL_DB_NAME must be set in environment variables.');
  if (!user) throw new Error('SQL_ADMIN_USER must be set in environment variables.');
  if (!password) throw new Error('SQL_ADMIN_PASSWORD must be set in environment variables.');
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: databaseUrl
    ? {
        url: databaseUrl,
        ssl: { rejectUnauthorized: true },
      }
    : {
        host: sqlHost!,
        user: user!,
        password: password!,
        database: sqlDbName!,
        ssl: false,
      },
  verbose: true,
});
