import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { OpportunityAlert } from '../lib/types.ts';

const optedIn = process.env.JERRY_OPPORTUNITY_TASK_TEST_DATABASE === '1';
const dbName = process.env.SQL_DB_NAME ?? '';

test('opportunity task persistence is owner-scoped, idempotent and collision-safe', {
  skip: !optedIn ? 'Set JERRY_OPPORTUNITY_TASK_TEST_DATABASE=1 for a disposable PostgreSQL database.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(dbName),
    'Opportunity task integration requires a disposable test database.');

  const { getOrCreateUser } = await import('./users.ts');
  const { createPool } = await import('./index.ts');
  const { buildOpportunityTaskPlan } = await import('../lib/opportunityTaskAdapter.ts');
  const { persistOpportunityTaskPlan, listOpportunityTasks } = await import('./opportunityTaskStore.ts');
  const pool = createPool();
  const suffix = randomUUID();
  const ownerA = 'opportunity-task-owner-a-' + suffix;
  const ownerB = 'opportunity-task-owner-b-' + suffix;
  const userA = await getOrCreateUser(ownerA, ownerA + '@example.invalid');
  await getOrCreateUser(ownerB, ownerB + '@example.invalid');

  const alert: OpportunityAlert = {
    id: 'opportunity-' + suffix,
    interestTopic: 'software services',
    title: 'Test paid service opportunity',
    kind: 'Business',
    summary: 'Test-only opportunity',
    profitabilityAnalysis: 'Unknown',
    riskAnalysis: 'Not verified',
    estimatedCapitalUsd: 0,
    opportunityType: 'paid_work' as const,
    countryAvailability: ['US', 'NG'],
    upfrontCostUsd: 0,
    eligibilityEvidence: 'not_verified' as const,
    eligibilityStatus: 'not_verified' as const,
    executionReadiness: 'research_only' as const,
    verifiedSources: [],
    sourceReferences: [{ title: 'Unverified test source', uri: 'https://example.invalid/test', publishedDate: null }],
    nextAction: 'Verify source',
    status: 'new' as const,
    createdAt: new Date().toISOString(),
  };
  const plan = buildOpportunityTaskPlan({ ownerUid: ownerA, alert });
  const first = await persistOpportunityTaskPlan(ownerA, plan);
  assert.equal(first.created, 3);
  assert.equal(first.deduplicated, 0);
  assert.equal(new Set(first.taskIds).size, 3);

  const retry = await persistOpportunityTaskPlan(ownerA, plan);
  assert.equal(retry.created, 0);
  assert.equal(retry.deduplicated, 3);
  assert.deepEqual(retry.taskIds, first.taskIds);

  const ownerAList = await listOpportunityTasks(ownerA, 10);
  const ownerBList = await listOpportunityTasks(ownerB, 10);
  assert.equal(ownerAList.length, 3);
  assert.equal(ownerBList.length, 0);
  assert.ok(ownerAList.every(task => task.status === 'ready' || task.status === 'blocked'));

  const events = await pool.query(
    'SELECT event_type,count(*)::int AS count FROM jerry_opportunity_task_events WHERE user_id=$1 GROUP BY event_type',
    [userA.id],
  );
  assert.deepEqual(
    Object.fromEntries(events.rows.map(row => [row.event_type, row.count])),
    { planned: 3, deduplicated: 3 },
  );

  const conflictingPlan = plan.map((item, index) => index === 0 ? { ...item, title: 'Conflicting payload' } : item);
  await assert.rejects(
    persistOpportunityTaskPlan(ownerA, conflictingPlan),
    /Idempotency key collision/,
  );
  const afterConflict = await listOpportunityTasks(ownerA, 10);
  assert.equal(afterConflict.length, 3, 'A conflicting retry must not overwrite or duplicate a task.');

  await assert.rejects(
    persistOpportunityTaskPlan(ownerB, plan),
    /does not match authenticated owner/,
  );
});
