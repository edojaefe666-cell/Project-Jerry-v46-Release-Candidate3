import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQueuedTask, parseCreateTaskInput } from './taskCommandPolicy.ts';

const valid = {
  goalId: 'goal-1', title: 'Research market', description: 'Compare three markets.',
  category: 'research', idempotencyKey: 'task-create-001',
};

test('task brief parser accepts bounded non-financial task and forces server defaults', () => {
  const parsed = parseCreateTaskInput(valid);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const task = buildQueuedTask(parsed.value, 'task-1', new Date('2026-12-06T00:00:00.000Z'));
  assert.equal(task.status, 'queued');
  assert.equal(task.attempts, 0);
  assert.equal(task.backgroundEligible, false);
  assert.equal(task.realizedRevenueUsd, undefined);
  assert.match(task.lastCheckpoint, /no execution has occurred/);
});

test('financial category and positive revenue always require owner approval', () => {
  const financial = parseCreateTaskInput({
    ...valid, category: 'financial', requiresApproval: false,
  });
  assert.equal(financial.ok, true);
  if (financial.ok) assert.equal(financial.value.requiresApproval, true);
  const revenue = parseCreateTaskInput({ ...valid, expectedRevenueUsd: 25, requiresApproval: false });
  assert.equal(revenue.ok, true);
  if (revenue.ok) assert.equal(revenue.value.requiresApproval, true);
});

test('client cannot inject execution evidence, status or realized revenue', () => {
  const parsed = parseCreateTaskInput({
    ...valid, status: 'completed', attempts: 88, deliverableOutput: 'forged',
    realizedRevenueUsd: 9000, backgroundEligible: true,
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const task = buildQueuedTask(parsed.value, 'task-2');
  assert.equal(task.status, 'queued');
  assert.equal(task.attempts, 0);
  assert.equal(task.deliverableOutput, undefined);
  assert.equal(task.realizedRevenueUsd, undefined);
  assert.equal(task.backgroundEligible, false);
});

test('task parser rejects invalid category, malformed money and short idempotency key', () => {
  assert.equal(parseCreateTaskInput({ ...valid, category: 'admin' }).ok, false);
  assert.equal(parseCreateTaskInput({ ...valid, financialImpactUsd: -1 }).ok, false);
  assert.equal(parseCreateTaskInput({ ...valid, expectedRevenueUsd: Infinity }).ok, false);
  assert.equal(parseCreateTaskInput({ ...valid, idempotencyKey: 'short' }).ok, false);
});

test('only an explicitly requested zero-spend operations workspace audit becomes background eligible', () => {
  const parsed = parseCreateTaskInput({
    ...valid, category: 'operations', executionKind: 'workspace_audit',
  });
  assert.equal(parsed.ok,true);
  if(parsed.ok) {
    const task=buildQueuedTask(parsed.value,'task-audit');
    assert.equal(task.executionKind,'workspace_audit');
    assert.equal(task.title,'Workspace integrity audit');
    assert.match(task.description,/Read-only audit/);
    assert.equal(task.backgroundEligible,true);
    assert.equal(task.requiresApproval,false);
  }
  assert.equal(parseCreateTaskInput({
    ...valid,category:'operations',executionKind:'workspace_audit',financialImpactUsd:1,
  }).ok,false);
  assert.equal(parseCreateTaskInput({
    ...valid,category:'research',executionKind:'workspace_audit',
  }).ok,false);
  assert.equal(parseCreateTaskInput({
    ...valid,category:'operations',executionKind:'unknown_worker',
  }).ok,false);
});


test('sales follow-up draft task accepts only bounded zero-spend owner-review inputs', () => {
  const parsed = parseCreateTaskInput({
    ...valid,
    category: 'operations',
    executionKind: 'sales_follow_up_draft',
    salesFollowUpProspectId: 'prospect-123',
    salesFollowUpBusinessName: 'Example Business',
    salesFollowUpRecipientName: 'Alex',
    expectedRevenueUsd: 0,
    financialImpactUsd: 0,
    requiresApproval: false,
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const task = buildQueuedTask(parsed.value, 'task-sales-draft');
  assert.equal(task.executionKind, 'sales_follow_up_draft');
  assert.equal(task.backgroundEligible, true);
  assert.equal(task.requiresApproval, false);
  assert.equal(task.salesFollowUpProspectId, 'prospect-123');
  assert.equal(task.salesFollowUpBusinessName, 'Example Business');
  assert.equal(task.salesFollowUpRecipientName, 'Alex');
  assert.equal(task.realizedRevenueUsd, undefined);
});

test('sales follow-up draft task rejects missing or malformed prospect context and any spend/revenue', () => {
  const base = {
    ...valid, category: 'operations', executionKind: 'sales_follow_up_draft',
    salesFollowUpProspectId: 'prospect-123', salesFollowUpBusinessName: 'Example Business',
  };
  assert.equal(parseCreateTaskInput({ ...base, salesFollowUpProspectId: '' }).ok, false);
  assert.equal(parseCreateTaskInput({ ...base, salesFollowUpBusinessName: '  ' }).ok, false);
  assert.equal(parseCreateTaskInput({ ...base, salesFollowUpRecipientName: 'x'.repeat(101) }).ok, false);
  assert.equal(parseCreateTaskInput({ ...base, financialImpactUsd: 1 }).ok, false);
  assert.equal(parseCreateTaskInput({ ...base, expectedRevenueUsd: 1 }).ok, false);
  assert.equal(parseCreateTaskInput({ ...base, requiresApproval: true }).ok, false);
  assert.equal(parseCreateTaskInput({
    ...valid, category: 'research', salesFollowUpProspectId: 'prospect-123',
    salesFollowUpBusinessName: 'Example Business',
  }).ok, false);
});

test('sales follow-up fields cannot be smuggled into another executor', () => {
  assert.equal(parseCreateTaskInput({
    ...valid, salesFollowUpProspectId: 'prospect-123',
    salesFollowUpBusinessName: 'Example Business',
  }).ok, false);
});
