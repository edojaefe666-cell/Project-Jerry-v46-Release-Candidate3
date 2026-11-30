import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EngineeringControlPlane } from './engineeringControlPlane.ts';
import { approveGoal, decomposeGoal } from './goalExecutionControlPlane.ts';
import { materializeApprovedGoal } from './goalEngineeringBridge.ts';

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jerry-goal-bridge-'));
  const store = new EngineeringControlPlane(path.join(dir, 'db.sqlite'), path.join(dir, 'workspaces'));
  const project = store.createProject({ name: 'Goal bridge test', kind: 'new', description: 'Test goal-to-engineering persistence.' });
  const goal = decomposeGoal({
    title: 'Build a secure customer portal',
    description: 'Create a secure portal with account management, dashboards, support workflows and automated tests.',
    projectType: 'new',
  });
  return { dir, store, project, goal };
}

test('requires explicit goal authorization before creating engineering work', () => {
  const { dir, store, project, goal } = fixture();
  assert.throws(() => materializeApprovedGoal(store, project.id, goal), /explicitly approved/);
  assert.equal(store.listWorkItems(project.id).length, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('materializes an approved goal into persistent work with dependency and approval gates', () => {
  const { dir, store, project, goal } = fixture();
  const approved = approveGoal(goal);
  const result = materializeApprovedGoal(store, project.id, approved);
  assert.equal(result.createdCount, approved.tasks.length);
  assert.equal(store.listWorkItems(project.id).length, approved.tasks.length);
  const byGoalTask = new Map(result.items.map(item => [item.goalTaskId, item]));
  const first = approved.tasks[0];
  const second = approved.tasks[1];
  assert.deepEqual(
    store.listWorkDependencies(byGoalTask.get(second.id)!.workItem.id),
    [byGoalTask.get(first.id)!.workItem.id],
  );
  const financial = approved.tasks.find(task => task.kind === 'financial')!;
  assert.equal(byGoalTask.get(financial.id)!.workItem.status, 'awaiting_approval');
  assert.equal(byGoalTask.get(financial.id)!.workItem.approvalRequired, true);
  assert.ok(result.items.every(item => item.workItem.status === 'queued' || item.workItem.status === 'awaiting_approval'));
  assert.ok(result.items.every(item => item.workItem.status !== 'running'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rejects cyclic goal dependencies before creating any engineering work', () => {
  const { dir, store, project, goal } = fixture();
  const approved = approveGoal(goal);
  approved.tasks[0].dependsOn = [approved.tasks[1].id];
  approved.tasks[1].dependsOn = [approved.tasks[0].id];
  assert.throws(() => materializeApprovedGoal(store, project.id, approved), /contain a cycle/);
  assert.equal(store.listWorkItems(project.id).length, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});
