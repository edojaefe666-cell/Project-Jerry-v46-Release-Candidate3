import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertDependencyGraphAcyclic,
  evaluateDependencies,
} from './orchestrator.ts';
import { summarizeTaskPortfolio } from './taskPortfolio.ts';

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

test('task portfolio summarizes blockers, review readiness, deadline pressure and critical path', () => {
  const now = new Date('2026-12-03T12:00:00.000Z');
  const make = (id, status, deps = [], verificationId = null, metadata = {}, priority = 3) => ({
    id, title: id.toUpperCase(), status, dependencyTaskIds: deps, verificationId, metadata, priority,
  });
  const tasks = [
    make('a', 'completed', [], 'verification-a'),
    make('b', 'completed', ['a'], 'verification-b'),
    make('c', 'planned', ['b'], null, { dueAt: '2026-12-04T12:00:00.000Z' }, 1),
    make('d', 'discovered', ['missing'], null, { targetAt: '2026-12-02T12:00:00.000Z' }),
    make('e', 'evaluated'),
  ];
  const summary = summarizeTaskPortfolio(tasks, now);
  assert.equal(summary.total, 5);
  assert.equal(summary.completed, 2);
  assert.equal(summary.blocked, 1);
  assert.equal(summary.readyForReview, 2);
  assert.equal(summary.overdue, 1);
  assert.equal(summary.dueSoon, 1);
  assert.equal(summary.criticalPathLength, 3);
  assert.deepEqual(summary.criticalPathTaskIds, ['a', 'b', 'c']);
  assert.equal(summary.insights.find(item => item.taskId === 'd')?.blockerTitles[0], 'Missing task missing');
  assert.equal(summary.insights.find(item => item.taskId === 'e')?.readyForReview, true);
});

test('task portfolio handles an empty task register', () => {
  const summary = summarizeTaskPortfolio([], new Date('2026-12-03T12:00:00.000Z'));
  assert.equal(summary.total, 0);
  assert.equal(summary.criticalPathLength, 0);
  assert.deepEqual(summary.criticalPathTaskIds, []);
});
