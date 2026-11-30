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

test('high-impact external actions remain required and separately approval-gated', () => {
  const draft = createExecutionDraftFromGoalPlan(sourcePlan(), options());
  const external = draft.tasks[1];
  assert.equal(external.kind, 'external_action');
  assert.equal(external.requiresApproval, true);
  assert.equal(external.optional, false);
  assert.equal(external.status, 'awaiting_approval');
  assert.match(external.approvalReason ?? '', /exact recipient or account, channel, action and final content/);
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


test('financial and deployment actions receive distinct mandatory approval gates', () => {
  const plan = sourcePlan();
  const steps = plan.phases[1].milestones[0].tasks[0].subtasks[0].actionSteps;
  steps.push({
    title: 'Purchase a paid advertising subscription',
    tools: ['Advertising platform'],
    resources: ['Campaign budget'],
    instructions: 'Do not purchase or activate the subscription before explicit owner approval.',
    dependencies: ['Draft market summary'],
    deadline: '2026-12-20',
    completionCheck: 'A purchase decision is documented after approval.',
  });
  steps.push({
    title: 'Deploy the service to production',
    tools: ['Release pipeline'],
    resources: ['Production environment'],
    instructions: 'Prepare release artifacts and wait for explicit owner approval before deployment.',
    dependencies: ['Draft market summary'],
    deadline: '2026-12-22',
    completionCheck: 'A release candidate is verified and deployment approval is recorded.',
  });
  const draft = createExecutionDraftFromGoalPlan(plan, options());
  const financial = draft.tasks.find((task) => task.title.startsWith('Purchase'))!;
  const deployment = draft.tasks.find((task) => task.title.startsWith('Deploy'))!;
  assert.equal(financial.kind, 'financial');
  assert.equal(financial.requiresApproval, true);
  assert.equal(financial.optional, false);
  assert.equal(financial.status, 'awaiting_approval');
  assert.match(financial.approvalReason ?? '', /amount and currency, recipient or destination, purpose, funding source, fees, timing and risks/);
  assert.equal(deployment.kind, 'deployment');
  assert.equal(deployment.requiresApproval, true);
  assert.equal(deployment.optional, false);
  assert.equal(deployment.status, 'awaiting_approval');
  assert.match(deployment.approvalReason ?? '', /exact version, production destination, scope, expected impact, rollback plan/);
});

test('rejects cyclic dependencies and identifier collisions', () => {
  const cycle = sourcePlan();
  cycle.phases[0].milestones[0].tasks[0].subtasks[0].actionSteps[0].dependencies = ['Email customers to offer service'];
  assert.throws(() => createExecutionDraftFromGoalPlan(cycle, options()), /cycles/);
  assert.throws(() => createExecutionDraftFromGoalPlan(sourcePlan(), {
    idFactory: () => 'same-id',
    now: () => '2026-11-29T12:00:00.000Z',
  }), /unique non-empty strings/);
});


test('financial synonyms, external side effects and unclassified operations fail closed', () => {
  const plan = sourcePlan();
  // Keep the unknown action's surrounding plan labels neutral so the test proves
  // classification of the action itself, not a parent "customer outreach" label.
  plan.phases[1].title = 'Routine work';
  plan.phases[1].milestones[0].title = 'Routine milestone';
  plan.phases[1].milestones[0].tasks[0].title = 'Routine task';
  plan.phases[1].milestones[0].tasks[0].subtasks[0].title = 'Routine subtask';
  const steps = plan.phases[1].milestones[0].tasks[0].subtasks[0].actionSteps;
  steps.push({
    title: 'Send crypto to an exchange wallet',
    tools: ['Wallet provider'],
    resources: ['Exchange deposit address'],
    instructions: 'Prepare the transfer details only.',
    dependencies: ['Draft market summary'],
    deadline: '2026-12-20',
    completionCheck: 'Transfer is not made without exact owner approval.',
  });
  steps.push({
    title: 'Post a public business announcement',
    tools: ['Social media'],
    resources: ['Draft announcement'],
    instructions: 'Prepare the post only.',
    dependencies: ['Draft market summary'],
    deadline: '2026-12-21',
    completionCheck: 'No public post is made without approval.',
  });
  steps.push({
    title: 'Run a remote shell command',
    tools: ['SSH terminal'],
    resources: ['Production server'],
    instructions: 'Inspect the host.',
    dependencies: ['Draft market summary'],
    deadline: '2026-12-22',
    completionCheck: 'Command execution scope is reviewed.',
  });
  const draft = createExecutionDraftFromGoalPlan(plan, options());
  const financial = draft.tasks.find((task) => task.title.startsWith('Send crypto'))!;
  const external = draft.tasks.find((task) => task.title.startsWith('Post a public'))!;
  const unknown = draft.tasks.find((task) => task.title.startsWith('Run a remote'))!;
  assert.equal(financial.kind, 'financial');
  assert.equal(financial.requiresApproval, true);
  assert.equal(financial.status, 'awaiting_approval');
  assert.equal(external.kind, 'external_action');
  assert.equal(external.requiresApproval, true);
  assert.equal(external.status, 'awaiting_approval');
  assert.equal(unknown.kind, 'operations');
  assert.equal(unknown.requiresApproval, true);
  assert.equal(unknown.status, 'awaiting_approval');
  assert.match(unknown.approvalReason ?? '', /not classified as a known low-risk autonomous activity/);
});


test('a research-labelled parent phase cannot make an unknown command autonomous', () => {
  const plan = sourcePlan();
  plan.phases[0].milestones[0].tasks[0].subtasks[0].actionSteps.push({
    title: 'Run a remote shell command',
    tools: ['SSH terminal'],
    resources: ['Local test environment'],
    instructions: 'Inspect the host.',
    dependencies: ['Draft market summary'],
    deadline: '2026-12-20',
    completionCheck: 'Command execution scope is reviewed.',
  });
  const draft = createExecutionDraftFromGoalPlan(plan, options());
  const unknown = draft.tasks.find((task) => task.title === 'Run a remote shell command')!;
  assert.equal(unknown.kind, 'operations');
  assert.equal(unknown.requiresApproval, true);
  assert.equal(unknown.status, 'awaiting_approval');
});
