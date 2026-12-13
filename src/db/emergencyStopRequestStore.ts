import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createPool } from './index.ts';
import { readSharedExecutionControl, transitionSharedExecutionControl, type SharedExecutionControl } from './executionControl.ts';

const pool: Pool = createPool();

export async function applyEmergencyStopRequest(input: {
  requestId: string;
  action: 'stop' | 'resume';
  actorUid: string;
  reason: string;
  expectedEpoch?: number;
  beforeResumeCommit?: () => void;
}, connect: () => Promise<PoolClient> = () => pool.connect()): Promise<{
  control: SharedExecutionControl;
  replayed: boolean;
}> {
  const requestId = input.requestId.trim();
  const actorUid = input.actorUid.trim();
  const reason = input.reason.trim();
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(requestId) || !actorUid ||
      reason.length < 5 || reason.length > 1000 ||
      (input.action !== 'stop' && input.action !== 'resume') ||
      (input.action === 'resume' && (!Number.isSafeInteger(input.expectedEpoch) || (input.expectedEpoch ?? 0) < 1))) {
    throw new Error('Invalid emergency-stop request identity or payload.');
  }
  const fingerprint = createHash('sha256')
    .update(JSON.stringify({ action: input.action, reason, expectedEpoch: input.action === 'resume' ? input.expectedEpoch : null }))
    .digest('hex');
  const client = await connect();
  try {
    await client.query('BEGIN');
    // Serialize the same owner/request pair before looking for an existing receipt.
    await client.query(
      'SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',
      [actorUid, requestId],
    );
    const prior = await client.query(
      'SELECT payload_sha256 FROM jerry_emergency_stop_requests WHERE owner_uid=$1 AND request_id=$2',
      [actorUid, requestId],
    );
    if (prior.rows.length) {
      if (String(prior.rows[0].payload_sha256) !== fingerprint) {
        throw new Error('Emergency-stop request ID was already used with a different payload.');
      }
      const current = await client.query(
        'SELECT stopped, epoch, reason, updated_by, updated_at FROM jerry_execution_control WHERE id=1',
      );
      const control = await readSharedExecutionControl(client);
      await client.query('COMMIT');
      return { control, replayed: true };
    }

    // Use the same authoritative row-lock and transition implementation as
    // updateSharedExecutionControl. The AFTER UPDATE trigger is the sole
    // writer of the immutable audit record.
    const control = await transitionSharedExecutionControl(client, {
      stopped: input.action === 'stop',
      actorUid,
      reason,
      advanceEpochWhenUnchanged: input.action === 'stop',
      requireStoppedForResume: input.action === 'resume',
      expectedEpoch: input.expectedEpoch,
      beforeResumeCommit: input.beforeResumeCommit,
    });
    await client.query(
      'INSERT INTO jerry_emergency_stop_requests(owner_uid, request_id, action, payload_sha256, resulting_epoch) VALUES($1,$2,$3,$4,$5)',
      [actorUid, requestId, input.action, fingerprint, control.epoch],
    );
    await client.query('COMMIT');
    return { control, replayed: false };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
    throw error;
  } finally {
    client.release();
  }
}
