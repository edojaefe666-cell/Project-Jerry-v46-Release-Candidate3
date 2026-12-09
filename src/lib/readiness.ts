import type { RequestHandler } from 'express';
import { sql, type SQL } from 'drizzle-orm';

interface ReadinessDatabase {
  execute(query: SQL): Promise<{ rows: unknown[] }>;
}

interface ReadinessDependencies {
  db: ReadinessDatabase;
  readSharedExecutionControl: () => Promise<unknown>;
  env: NodeJS.ProcessEnv;
}

/**
 * Non-diagnostic readiness endpoint. All dependencies are injected so the
 * exact HTTP handler can be exercised with isolated test infrastructure.
 */
export function createReadinessHandler({
  db,
  readSharedExecutionControl,
  env,
}: ReadinessDependencies): RequestHandler {
  return async (_req, res) => {
    try {
      if (env.NODE_ENV === 'production' && !env.JERRY_OWNER_UID?.trim()) {
        res.status(503).json({ status: 'not_ready' });
        return;
      }

      await db.execute(sql`SELECT 1`);
      const migrationRegistry = await db.execute(sql`
        SELECT to_regclass('public.app_sql_migrations') AS migration_table
      `);
      const migrationTable = (migrationRegistry.rows[0] as { migration_table?: string | null } | undefined)?.migration_table;
      if (!migrationTable) {
        res.status(503).json({ status: 'not_ready' });
        return;
      }

      const latestMigration = await db.execute(sql`
        SELECT 1 FROM app_sql_migrations
        WHERE migration_name = '0022_device_request_nonces.sql'
        LIMIT 1
      `);
      if (latestMigration.rows.length !== 1) {
        res.status(503).json({ status: 'not_ready' });
        return;
      }

      await readSharedExecutionControl();
      res.status(200).json({ status: 'ready' });
    } catch {
      // Keep internal dependency failures out of unauthenticated responses.
      res.status(503).json({ status: 'not_ready' });
    }
  };
}
