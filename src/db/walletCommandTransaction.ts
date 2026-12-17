import type { PoolClient } from 'pg';
import { createPool } from './index.ts';
import { acquireSharedExecutionLeaseInTransaction } from './executionControl.ts';

export interface WalletCommandTransactionContext {
  /** The exact PoolClient holding BEGIN, the STOP row lock and every caller write. */
  client: PoolClient;
  /** Internal users.id resolved inside the same transaction. */
  userId: number;
  /** STOP epoch admitted by the shared execution-control row. */
  stopEpoch: number;
}

export interface WalletCommandTransactionOptions {
  /** Test seam; production callers use the shared application pool. */
  connect?: () => Promise<PoolClient>;
}

/**
 * Owns the transaction boundary for a single authenticated wallet mutation.
 *
 * Lock order is deliberately STOP lease -> per-owner advisory lock -> owner
 * resolution -> caller work. The callback must use context.client for every
 * protected read/write and must not commit, roll back, release, or acquire a
 * second connection. Network/provider calls must happen before this function;
 * facts obtained before BEGIN must be revalidated by the callback.
 */
export async function withWalletCommandTransaction<T>(
  input: { uid: string; email: string },
  work: (context: WalletCommandTransactionContext) => Promise<T>,
  options: WalletCommandTransactionOptions = {},
): Promise<T> {
  const uid = typeof input.uid === 'string' ? input.uid.trim() : '';
  const email = typeof input.email === 'string' ? input.email.trim() : '';
  if (!uid || uid.length > 256) throw new Error('A valid authenticated owner UID is required.');
  if (!email || email.length > 320) throw new Error('A valid owner email is required.');

  const connect = options.connect ?? (() => createPool().connect());
  const client = await connect();
  try {
    await client.query('BEGIN');

    // This shared row lock remains held until this exact transaction commits.
    const lease = await acquireSharedExecutionLeaseInTransaction(client);

    // Serialize all wallet commands for this owner after STOP admission.
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [uid]);

    const owner = await client.query<{ id: number | string }>(
      `INSERT INTO users(uid, email) VALUES($1, $2)
       ON CONFLICT(uid) DO UPDATE SET email = EXCLUDED.email
       RETURNING id`,
      [uid, email],
    );
    const userId = Number(owner.rows[0]?.id);
    if (!Number.isSafeInteger(userId) || userId < 1) {
      throw new Error('Wallet owner could not be resolved inside the protected transaction.');
    }

    const result = await work({ client, userId, stopEpoch: lease.epoch });
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Preserve the original failure; the connection is still released below.
    }
    throw error;
  } finally {
    client.release();
  }
}
