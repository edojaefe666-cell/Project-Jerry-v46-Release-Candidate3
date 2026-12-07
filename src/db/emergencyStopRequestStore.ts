import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createPool } from './index.ts';

export interface EmergencyStopRequestControl {
  stopped: boolean;
  epoch: number;
  reason: string;
  updatedBy: string;
  updatedAt: string;
}

const pool: Pool = createPool();

function mapControl(row: Record<string, unknown> | undefined): EmergencyStopRequestControl {
  if (!row || typeof row.stopped !== 'boolean') {
    throw new Error('Shared Jerry execution-control row is missing or invalid.');
  }
  const epoch = Number(row.epoch);
  if (!Number.isSafeInteger(epoch) || epoch < 1) {
    throw new Error('Shared Jerry execution-control epoch is invalid.');
  }
  return {
    stopped: row.stopped,
    epoch,
    reason: String(row.reason ?? ''),
    updatedBy: String(row.updated_by ?? ''),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

export async function applyEmergencyStopRequest(input: {
  requestId: string;
  action: 'stop' | 'resume';
  actorUid: string;
  reason: string;
  expectedEpoch?: number;
  beforeResumeCommit?: () => void;
}, connect: () => Promise<PoolClient> = () => pool.connect()): Promise<{
  control: EmergencyStopRequestControl;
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
      const control = mapControl(current.rows[0] as Record<string, unknown> | undefined);
      await client.query('COMMIT');
      return { control, replayed: true };
    }

    const locked = await client.query(
      'SELECT stopped, epoch, reason, updated_by, updated_at FROM jerry_execution_control WHERE id=1 FOR UPDATE',
    );
    const current = mapControl(locked.rows[0] as Record<string, unknown> | undefined);
    // Every distinct STOP advances the fencing epoch, even if the latch was
    // already stopped. This invalidates any older in-flight RESUME attempt.
    if (input.action === 'resume' && !current.stopped) {
      throw new Error('RESUME rejected because shared execution is already running; a fresh STOP is required.');
    }
    if (input.action === 'resume' && current.epoch !== input.expectedEpoch) {
      throw new Error('RESUME rejected because its confirmed STOP epoch is stale; reconfirm the latest STOP.');
    }
    if (input.action === 'resume') input.beforeResumeCommit?.();
    const stopped = input.action === 'stop';
    const updated = await client.query(
      `UPDATE jerry_execution_control
       SET stopped=$1, epoch=epoch+1, reason=$2, updated_by=$3, updated_at=now()
       WHERE id=1
       RETURNING stopped, epoch, reason, updated_by, updated_at`,
      [stopped, reason, actorUid],
    );
    const control = mapControl(updated.rows[0] as Record<string, unknown> | undefined);
    await client.query(
      'INSERT INTO jerry_execution_control_audit(epoch, stopped, actor_uid, reason) VALUES($1,$2,$3,$4)',
      [control.epoch, control.stopped, actorUid, reason],
    );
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
