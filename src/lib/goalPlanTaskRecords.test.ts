import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCanonicalTasksFromExecutionDraft } from './goalPlanTaskRecords';
import type { UUID } from './orchestration/model';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as UUID;
const draft = () => ({
  id: uuid(1), title: 'Test goal', description: 'A proposed goal', projectType: 'general' as const,
  targetOutcome: 'Validated result', status: 'proposed' as const, createdAt: '2026-11-29T12:00:00.000Z',
  updatedAt: '2026-11-29T12:00:00.000Z', version: 1,
  tasks: [
    { id: uuid(2), title: 'Research market', description: 'Completion check: Evidence reviewed.\\nInstructions: Research only.', kind: 'research' as const, status: 'queued' as const, dependsOn: [], requiresApproval: false, attempts: 0, updatedAt: '2026-11-29T12:00:00.000Z' },
    { id: uuid(3), title: 'Email customers', description: 'Completion check: Draft approved.', kind: 'external_action' as const, status: 'awaiting_approval' as const, dependsOn: [uuid(2)], requiresApproval: true, approvalReason: 'Exact recipient and message required.', attempts: 0, updatedAt: '2026-11-29T12:00:00.000Z' },
  ],
});
const context = { tenantId: uuid(9), ownerActorId: uuid(8), now: '2026-11-29T12:00:00.000Z' };

test('maps proposed drafts into durable planned records without execution authority', () => {
  const tasks = buildCanonicalTasksFromExecutionDraft(draft(), context);
  assert.equal(tasks.length, 2);
  assert.equal(tasks[0].status, 'planned');
  assert.equal(tasks[1].status, 'waiting_for_approval');
  assert.deepEqual(tasks[1].dependencyTaskIds, [tasks[0].id]);
  assert.equal(tasks[0].authorizationId, null);
  assert.equal(tasks[0].resourceBudget.maxUsdMinor, null);
  assert.deepEqual(tasks[0].resourceBudget.allowedScopes, []);
  assert.equal(tasks[0].attemptCount, 0);
  assert.equal(tasks[0].metadata.source, 'goal_execution_draft');
});

test('rejects missing dependencies, cycles, invalid IDs and downgraded approval gates', () => {
  const missing = draft(); missing.tasks[1].dependsOn = [uuid(7)];
  assert.throws(() => buildCanonicalTasksFromExecutionDraft(missing, context), /outside this execution draft/);
  const cycle = draft(); cycle.tasks[0].dependsOn = [uuid(3)];
  assert.throws(() => buildCanonicalTasksFromExecutionDraft(cycle, context), /cycles/);
  const gate = draft(); gate.tasks[1].requiresApproval = false; gate.tasks[1].status = 'queued';
  assert.throws(() => buildCanonicalTasksFromExecutionDraft(gate, context), /mandatory approval gate/);
  const invalid = draft(); (invalid.tasks[0] as { id: string }).id = 'not-a-uuid';
  assert.throws(() => buildCanonicalTasksFromExecutionDraft(invalid, context), /unique canonical UUID/);
});

test('rejects drafts that are not proposed', () => {
  const value = draft(); (value as { status: string }).status = 'approved';
  assert.throws(() => buildCanonicalTasksFromExecutionDraft(value, context), /proposed execution draft/);
});

test('rejects malformed runtime task kinds and missing approval booleans', () => {
  const invalidKind = draft();
  (invalidKind.tasks[0] as { kind: string }).kind = 'arbitrary';
  assert.throws(() => buildCanonicalTasksFromExecutionDraft(invalidKind, context), /kind, approval flag and status/);
  const invalidGate = draft();
  (invalidGate.tasks[0] as { requiresApproval: boolean }).requiresApproval = undefined as unknown as boolean;
  assert.throws(() => buildCanonicalTasksFromExecutionDraft(invalidGate, context), /kind, approval flag and status/);
});
