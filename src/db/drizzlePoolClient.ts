import { drizzle } from 'drizzle-orm/node-postgres';
import type { PoolClient } from 'pg';
import * as schema from './schema.ts';

/**
 * Creates a Drizzle query facade over a caller-owned pg PoolClient.
 *
 * The caller retains ownership of connection release and transaction lifecycle.
 * Do not call .transaction() on this facade inside a caller-owned transaction.
 */
export function drizzleForPoolClient(client: PoolClient) {
  return drizzle(client, { schema });
}
