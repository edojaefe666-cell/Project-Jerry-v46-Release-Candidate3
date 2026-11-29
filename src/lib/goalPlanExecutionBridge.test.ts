import test from 'node:test';
import assert from 'node:assert/strict';
import { validateGeneratedGoalPlan } from './goalPlanValidation';
import { createExecutionDraftFromGoalPlan } from './goalPlanExecutionBridge';

const sourcePlan = () => validateGeneratedGoalPlan({
  title: 'Validate a local service',
  strategy: 'Research customer demand and validate the service with a no-cost pilot.',
  category: 'Revenue',
  phases: [
    { title: 'Research', milestones: [{ title: 'Understand demand', tasks: [
      { title: 'Market research', subtasks: [{ title: 'Gather evidence', actionSteps: [
        { title: 'Draft market summary', tools: ['Spreadsheet'], resources: ['Public sources'], instructions: 'Compare publicly available customer needs and alternatives.', dependencies: [], deadline: '2026-12-10', completionCheck: 'A source-linked market summary is reviewed.' },
      ] }] },
    ] }] },
    { title: 'Owner review', milestones: [{ title: 'Prepare customer validation', tasks: [
      { title: 'Customer outreach', subtasks: [{ title: 'Prepare message', actionSteps: [
        { title: 'Email customers to offer service', tools: ['Email'], resources: ['Approved customer list'], instructions: 'Prepare a draft email and wait for explicit owner approval before sending.', dependencies: ['Draft market summary'], deadline: '2026-12-15', completionCheck: 'A draft is reviewed; no email is sent without separate approval.' },
      ] }] },
    ] }] },
  ],
});

const options = () => {
  let next = 0;
  return { idFactory: () => `test-id-${++next}`, now: () => '2026-11-29T12:00:00.000Z' };
};

test('creates a proposed execution draft without authorizing or dispatching work', () => {
  const draft = createExecutionDraftFromGoalPlan(sourcePlan(), options());
  assert.equal(draft.status, 'proposed');
  assert.equal(draft.version, 1);
  assert.equal(draft.tasks.length, 2);
  assert.equal(draft.tasks[0].status, 'queued');
  assert.equal(draft.tasks[0].kind, 'research');
  assert.equal(draft.tasks[0].attempts, 0);
});

test('maps exact plan dependencies and preserves deadline and acceptance evidence', () => {
  const draft = createExecutionDraftFromGoalPlan(sourcePlan(), options());
  assert.deepEqual(draft.tasks[1].dependsOn, [draft.tasks[0].id]);
  assert.match(draft.tasks[0].description, /Deadline: 2026-12-10/);
  assert.match(draft.tasks[0].description, /Completion check: A source-linked market summary is reviewed/);
});

test('high-impact external actions remain optional and separately approval-gated', () => {
  const draft = createExecutionDraftFromGoalPlan(sourcePlan(), options());
  const external = draft.tasks[1];
  assert.equal(external.kind, 'external_action');
  assert.equal(external.requiresApproval, true);
  assert.equal(external.optional, true);
  assert.equal(external.status, 'awaiting_approval');
  assert.match(external.approvalReason ?? '', /separate explicit owner approval/);
});

test('rejects ambiguous duplicate step titles and unresolved dependency references', () => {
  const duplicate = sourcePlan();
  duplicate.phases[1].milestones[0].tasks[0].subtasks[0].actionSteps[0].title = 'Draft market summary';
  assert.throws(() => createExecutionDraftFromGoalPlan(duplicate, options()), /titles must be unique/);

  const unresolved = sourcePlan();
  unresolved.phases[1].milestones[0].tasks[0].subtasks[0].actionSteps[0].dependencies = ['Missing prerequisite'];
  assert.throws(() => createExecutionDraftFromGoalPlan(unresolved, options()), /does not match an action-step title/);
});

test('never silently produces an empty or oversized execution draft', () => {
  const incomplete = sourcePlan();
  incomplete.phases[1].milestones[0].tasks[0].subtasks[0].actionSteps = [];
  assert.throws(() => createExecutionDraftFromGoalPlan(incomplete, options()), /action steps/);
});
