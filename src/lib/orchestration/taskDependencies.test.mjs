import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertDependencyGraphAcyclic,
  evaluateDependencies,
} from './orchestrator.ts';

const task = (id, status = 'discovered', dependencyTaskIds = [], verificationId = null) => ({
  id, status, dependencyTaskIds, verificationId,
});

test('dependency graph accepts a valid multi-step DAG', () => {
  assert.doesNotThrow(() => assertDependencyGraphAcyclic(
    ['a', 'b', 'c', 'd'],
    [
      { taskId: 'b', dependsOnTaskId: 'a', type: 'finish_to_start' },
      { taskId: 'c', dependsOnTaskId: 'a', type: 'finish_to_start' },
      { taskId: 'd', dependsOnTaskId: 'b', type: 'finish_to_start' },
      { taskId: 'd', dependsOnTaskId: 'c', type: 'finish_to_start' },
    ],
  ));
});

test('dependency graph rejects self-dependencies and indirect cycles', () => {
  assert.throws(
    () => assertDependencyGraphAcyclic(['a'], [
      { taskId: 'a', dependsOnTaskId: 'a', type: 'finish_to_start' },
    ]),
    { code: 'DEPENDENCY_CYCLE' },
  );
  assert.throws(
    () => assertDependencyGraphAcyclic(['a', 'b', 'c'], [
      { taskId: 'b', dependsOnTaskId: 'a', type: 'finish_to_start' },
      { taskId: 'c', dependsOnTaskId: 'b', type: 'finish_to_start' },
      { taskId: 'a', dependsOnTaskId: 'c', type: 'finish_to_start' },
    ]),
    { code: 'DEPENDENCY_CYCLE' },
  );
});

test('dependency graph rejects references outside the supplied tenant task set', () => {
  assert.throws(
    () => assertDependencyGraphAcyclic(['task-a'], [
      { taskId: 'task-a', dependsOnTaskId: 'foreign-or-missing-task', type: 'finish_to_start' },
    ]),
    { code: 'DEPENDENCY_NOT_FOUND' },
  );
});

test('canonical prerequisites remain blocked until completed and independently verified', () => {
  const current = task('current', 'planned', ['prerequisite']);
  const pending = task('prerequisite', 'verified', [], 'verification-1');
  assert.deepEqual(
    evaluateDependencies(current, [], new Map([['current', current], ['prerequisite', pending]])),
    { satisfied: false, blockers: ['not_completed_and_verified:prerequisite'] },
  );
  const completed = task('prerequisite', 'completed', [], 'verification-1');
  assert.deepEqual(
    evaluateDependencies(current, [], new Map([['current', current], ['prerequisite', completed]])),
    { satisfied: true, blockers: [] },
  );
});

test('typed dependencies enforce their distinct start, finish, approval and evidence conditions', () => {
  const current = task('current', 'planned');
  const prerequisite = task('prerequisite', 'planned');
  const typed = [
    { taskId: 'current', dependsOnTaskId: 'prerequisite', type: 'start_to_start' },
    { taskId: 'current', dependsOnTaskId: 'prerequisite', type: 'finish_to_start' },
    { taskId: 'current', dependsOnTaskId: 'prerequisite', type: 'approval_required' },
    { taskId: 'current', dependsOnTaskId: 'prerequisite', type: 'evidence_required', requiredEvidenceIds: ['evidence-1'] },
  ];
  const result = evaluateDependencies(
    current, typed, new Map([['current', current], ['prerequisite', prerequisite]]),
  );
  assert.deepEqual(result.blockers.sort(), [
    'approval_required:prerequisite',
    'evidence_missing:prerequisite',
    'not_completed:prerequisite',
    'not_started:prerequisite',
  ]);
  assert.equal(result.satisfied, false);
});
