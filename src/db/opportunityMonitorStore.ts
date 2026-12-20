import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createPool } from './index.ts';

const pool: Pool = createPool();

export interface OpportunityMonitorScheduleInput {
  ownerUid: string;
  enabled: boolean;
  interests: string[];
  availableCapitalUsd: number;
  intervalSeconds: number;
}
export interface ClaimedOpportunityMonitorRun {
  scheduleId: string;
  runId: string;
  leaseToken: string;
  ownerUid: string;
  interests: string[];
  availableCapitalUsd: number;
  intervalSeconds: number;
}
export interface OpportunityMonitorStatus {
  enabled: boolean;
  interests: string[];
  availableCapitalUsd: number;
  intervalSeconds: number;
  nextRunAt: string;
  lastRunAt: string | null;
  lastRunStatus: string | null;
  consecutiveFailures: number;
}
async function withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function configureOpportunityMonitor(input: OpportunityMonitorScheduleInput): Promise<void> {
  if (!input.ownerUid.trim()) throw new Error('Authenticated owner is required.');
  if (typeof input.enabled !== 'boolean') throw new Error('Monitor enabled must be a boolean.');
  if (!Array.isArray(input.interests) || input.interests.length < 1 || input.interests.length > 20 ||
      input.interests.some((v) => typeof v !== 'string' || !v.trim() || v.trim().length > 100)) {
    throw new Error('Provide 1–20 non-empty interests of at most 100 characters.');
  }
  if (!Number.isFinite(input.availableCapitalUsd) || input.availableCapitalUsd < 0 || input.availableCapitalUsd > 1_000_000_000) {
    throw new Error('Available capital must be a non-negative USD amount within the supported limit.');
  }
  if (!Number.isInteger(input.intervalSeconds) || input.intervalSeconds < 86_400 || input.intervalSeconds > 2_592_000) {
    throw new Error('Opportunity monitoring interval must be between 24 hours and 30 days.');
  }
  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO jerry_opportunity_monitor_schedules
        (id,user_id,enabled,interests_json,available_capital_usd,interval_seconds,next_run_at,lease_token,lease_until)
       VALUES($1,(SELECT id FROM users WHERE uid=$2),$3,$4::jsonb,$5,$6,
         CASE WHEN $3 THEN now() ELSE now()+make_interval(secs=>$6) END,NULL,NULL)
       ON CONFLICT(user_id) DO UPDATE SET
         enabled=EXCLUDED.enabled,
         interests_json=EXCLUDED.interests_json,
         available_capital_usd=EXCLUDED.available_capital_usd,
         interval_seconds=EXCLUDED.interval_seconds,
         next_run_at=CASE WHEN EXCLUDED.enabled THEN LEAST(jerry_opportunity_monitor_schedules.next_run_at,now()) ELSE now()+make_interval(secs=>EXCLUDED.interval_seconds) END,
         lease_token=CASE WHEN EXCLUDED.enabled THEN jerry_opportunity_monitor_schedules.lease_token ELSE NULL END,
         lease_until=CASE WHEN EXCLUDED.enabled THEN jerry_opportunity_monitor_schedules.lease_until ELSE NULL END,
         updated_at=now()`,
      [randomUUID(),input.ownerUid.trim(),input.enabled,JSON.stringify([...new Set(input.interests.map(v=>v.trim()))]),input.availableCapitalUsd,input.intervalSeconds],
    );
    if (!input.enabled) {
      await client.query(
        `UPDATE jerry_opportunity_monitor_runs
            SET status='cancelled',finished_at=now(),error_code='OWNER_PAUSED',
                error_summary='Owner paused scheduled opportunity monitoring.'
          WHERE user_id=(SELECT id FROM users WHERE uid=$1)
            AND status='running'`,
        [input.ownerUid.trim()],
      );
    }
  });
}

export async function getOpportunityMonitorStatus(ownerUid: string): Promise<OpportunityMonitorStatus | null> {
  const result = await pool.query(
    `SELECT s.enabled,s.interests_json,s.available_capital_usd::text,s.interval_seconds,
            s.next_run_at,s.last_run_at,s.last_run_status,s.consecutive_failures
       FROM jerry_opportunity_monitor_schedules s
       JOIN users u ON u.id=s.user_id WHERE u.uid=$1`,
    [ownerUid],
  );
  if (!result.rowCount) return null;
  const row = result.rows[0];
  return {
    enabled: row.enabled,
    interests: row.interests_json,
    availableCapitalUsd: Number(row.available_capital_usd),
    intervalSeconds: Number(row.interval_seconds),
    nextRunAt: new Date(row.next_run_at).toISOString(),
    lastRunAt: row.last_run_at ? new Date(row.last_run_at).toISOString() : null,
    lastRunStatus: row.last_run_status,
    consecutiveFailures: Number(row.consecutive_failures),
  };
}

/** Cross-instance claim using row locks and SKIP LOCKED; a crashed worker's lease expires. */
export async function claimDueOpportunityMonitorRun(leaseSeconds = 900): Promise<ClaimedOpportunityMonitorRun | null> {
  if (!Number.isInteger(leaseSeconds) || leaseSeconds < 60 || leaseSeconds > 3600) throw new Error('Monitor lease duration is invalid.');
  return withTransaction(async (client) => {
    const due = await client.query(
      `SELECT s.id::text,s.user_id,u.uid,s.interests_json,s.available_capital_usd::text,s.interval_seconds
         FROM jerry_opportunity_monitor_schedules s
         JOIN users u ON u.id=s.user_id
        WHERE s.enabled=true AND s.next_run_at<=now()
          AND (s.lease_until IS NULL OR s.lease_until<now())
        ORDER BY s.next_run_at ASC
        FOR UPDATE OF s SKIP LOCKED LIMIT 1`,
    );
    if (!due.rowCount) return null;
    const row = due.rows[0];
    await client.query(
      `UPDATE jerry_opportunity_monitor_runs
          SET status='failed',finished_at=now(),error_code='WORKER_LEASE_EXPIRED',
              error_summary='A prior worker lease expired before the run completed.'
        WHERE schedule_id=$1::uuid AND status='running'`,
      [row.id],
    );
    const runId = randomUUID();
    const leaseToken = randomUUID();
    await client.query(
      `UPDATE jerry_opportunity_monitor_schedules
          SET lease_token=$2,lease_until=now()+make_interval(secs=>$3),updated_at=now()
        WHERE id=$1::uuid`,
      [row.id,leaseToken,leaseSeconds],
    );
    await client.query(
      `INSERT INTO jerry_opportunity_monitor_runs(id,user_id,schedule_id,status)
       VALUES($1::uuid,$2,$3::uuid,'running')`,
      [runId,row.user_id,row.id],
    );
    return {
      scheduleId: row.id,runId,leaseToken,ownerUid: row.uid,
      interests: row.interests_json,
      availableCapitalUsd: Number(row.available_capital_usd),
      intervalSeconds: Number(row.interval_seconds),
    };
  });
}

export async function completeOpportunityMonitorRun(input: {
  claim: ClaimedOpportunityMonitorRun;
  result: unknown;
  sourceCount: number;
  opportunityCount: number;
}): Promise<boolean> {
  if (!Number.isInteger(input.sourceCount) || input.sourceCount < 0 ||
      !Number.isInteger(input.opportunityCount) || input.opportunityCount < 0) throw new Error('Monitor result counts are invalid.');
  return withTransaction(async (client) => {
    const locked = await client.query(
      `SELECT id FROM jerry_opportunity_monitor_schedules
        WHERE id=$1::uuid AND lease_token=$2::uuid AND enabled=true
        FOR UPDATE`,
      [input.claim.scheduleId,input.claim.leaseToken],
    );
    if (!locked.rowCount) return false;
    await client.query(
      `UPDATE jerry_opportunity_monitor_runs
          SET status='completed',finished_at=now(),result_json=$3::jsonb,
              source_count=$4,opportunity_count=$5
        WHERE id=$1::uuid AND user_id=(SELECT id FROM users WHERE uid=$2) AND status='running'`,
      [input.claim.runId,input.claim.ownerUid,JSON.stringify(input.result),input.sourceCount,input.opportunityCount],
    );
    await client.query(
      `UPDATE jerry_opportunity_monitor_schedules
          SET last_run_at=now(),last_run_status='completed',
              next_run_at=now()+make_interval(secs=>interval_seconds),
              consecutive_failures=0,lease_token=NULL,lease_until=NULL,updated_at=now()
        WHERE id=$1::uuid AND lease_token=$2::uuid`,
      [input.claim.scheduleId,input.claim.leaseToken],
    );
    return true;
  });
}

export async function failOpportunityMonitorRun(input: {
  claim: ClaimedOpportunityMonitorRun;
  code: string;
  summary: string;
}): Promise<boolean> {
  return withTransaction(async (client) => {
    const locked = await client.query(
      `SELECT id,consecutive_failures FROM jerry_opportunity_monitor_schedules
        WHERE id=$1::uuid AND lease_token=$2::uuid FOR UPDATE`,
      [input.claim.scheduleId,input.claim.leaseToken],
    );
    if (!locked.rowCount) return false;
    const failures = Number(locked.rows[0].consecutive_failures) + 1;
    const retrySeconds = Math.min(86_400, 300 * (2 ** Math.min(failures - 1, 9)));
    await client.query(
      `UPDATE jerry_opportunity_monitor_runs
          SET status='failed',finished_at=now(),error_code=$3,error_summary=$4
        WHERE id=$1::uuid AND user_id=(SELECT id FROM users WHERE uid=$2) AND status='running'`,
      [input.claim.runId,input.claim.ownerUid,input.code.slice(0,80),input.summary.slice(0,500)],
    );
    await client.query(
      `UPDATE jerry_opportunity_monitor_schedules
          SET last_run_at=now(),last_run_status='failed',next_run_at=now()+make_interval(secs=>$3),
              consecutive_failures=$4,lease_token=NULL,lease_until=NULL,updated_at=now()
        WHERE id=$1::uuid AND lease_token=$2::uuid`,
      [input.claim.scheduleId,input.claim.leaseToken,retrySeconds,failures],
    );
    return true;
  });
}

export async function listOpportunityMonitorRuns(ownerUid: string, limit = 10): Promise<Array<{
  id: string; status: string; startedAt: string; finishedAt: string | null;
  sourceCount: number; opportunityCount: number; errorCode: string | null;
  errorSummary: string | null; result: unknown;
}>> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error('Monitor history limit is invalid.');
  const result = await pool.query(
    `SELECT r.id::text,r.status,r.started_at,r.finished_at,r.source_count,
            r.opportunity_count,r.error_code,r.error_summary,r.result_json
       FROM jerry_opportunity_monitor_runs r
       JOIN users u ON u.id=r.user_id
      WHERE u.uid=$1
      ORDER BY r.started_at DESC LIMIT $2`,
    [ownerUid,limit],
  );
  return result.rows.map((row) => ({
    id: row.id,
    status: row.status,
    startedAt: new Date(row.started_at).toISOString(),
    finishedAt: row.finished_at ? new Date(row.finished_at).toISOString() : null,
    sourceCount: Number(row.source_count),
    opportunityCount: Number(row.opportunity_count),
    errorCode: row.error_code,
    errorSummary: row.error_summary,
    result: row.result_json,
  }));
}
