import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { getOrCreateUser } from './users.ts';
import type { UUID } from '../lib/orchestration/model.ts';

/**
 * Resolve the authenticated Firebase owner to a persistent Jerry tenant.
 * The mapping is created once and is never accepted from client input.
 */
export async function getTaskTenantForOwner(uid: string, email: string): Promise<UUID> {
  if (typeof uid !== 'string' || !uid.trim() || typeof email !== 'string' || !email.trim()) {
    throw new Error('Authenticated owner identity is required to resolve Jerry tenant scope.');
  }

  const owner = await getOrCreateUser(uid, email);
  const pool = createPool();
  const proposedTenantId = randomUUID();
  const inserted = await pool.query<{ tenant_id: string }>(
    `INSERT INTO jerry_owner_tenants (owner_user_id, tenant_id)
     VALUES ($1, $2)
     ON CONFLICT (owner_user_id) DO NOTHING
     RETURNING tenant_id`,
    [owner.id, proposedTenantId],
  );
  if (inserted.rows[0]?.tenant_id) return inserted.rows[0].tenant_id as UUID;

  const existing = await pool.query<{ tenant_id: string }>(
    'SELECT tenant_id FROM jerry_owner_tenants WHERE owner_user_id = $1',
    [owner.id],
  );
  const tenantId = existing.rows[0]?.tenant_id;
  if (!tenantId) throw new Error('Jerry owner tenant mapping could not be resolved.');
  return tenantId as UUID;
}
