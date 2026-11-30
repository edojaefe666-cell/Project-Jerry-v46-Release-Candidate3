import test from 'node:test';
import assert from 'node:assert/strict';
import { validateGeneratedGoalPlan } from './goalPlanValidation';

const validPlan = (): Record<string, any> => ({
  title: 'Launch a local service',
  strategy: 'Validate demand before expanding delivery capacity.',
  category: 'Revenue',
  phases: [
    { title: 'Validate demand', milestones: [{ title: 'Interview customers', targetDate: '2026-12-15', tasks: [
      { title: 'Prepare interviews', subtasks: [{ title: 'Create questions', actionSteps: [
        { title: 'Draft interview script', tools: ['Text editor'], resources: ['Customer notes'],
          instructions: 'Write five neutral questions and review them for bias.',
          dependencies: [], deadline: '2026-12-05', completionCheck: 'A reviewed script with five questions exists.' },
      ] }] },
    ] }] },
    { title: 'Pilot delivery', milestones: [{ title: 'Run a small pilot', tasks: [
      { title: 'Prepare pilot', subtasks: [{ title: 'Define pilot steps', actionSteps: [
        { title: 'Write pilot checklist', tools: [], resources: [], instructions: 'Document the pilot workflow and handoff.',
          dependencies: ['Draft interview script'], deadline: '2026-12-10', completionCheck: 'Checklist is reviewed and saved.' },
      ] }] },
    ] }] },
  ],
});

test('accepts a complete eight-level goal plan and normalizes optional fields', () => {
  const result = validateGeneratedGoalPlan(validPlan());
  assert.equal(result.title, 'Launch a local service');
  assert.equal(result.phases.length, 2);
  assert.equal(result.phases[0].milestones[0].tasks[0].subtasks[0].actionSteps[0].completionCheck,
    'A reviewed script with five questions exists.');
  assert.equal(result.marketDemandSummary, 'Not independently researched; validate demand before committing resources.');
});

test('rejects missing phases, milestones, tasks, subtasks and action steps', () => {
  const plan = validPlan();
  assert.throws(() => validateGeneratedGoalPlan({ ...plan, phases: [plan.phases[0]] }), /phases/);
  const noMilestone = validPlan(); noMilestone.phases[0].milestones = [];
  assert.throws(() => validateGeneratedGoalPlan(noMilestone), /milestones/);
  const noTask = validPlan(); noTask.phases[0].milestones[0].tasks = [];
  assert.throws(() => validateGeneratedGoalPlan(noTask), /tasks/);
  const noSubtask = validPlan(); noSubtask.phases[0].milestones[0].tasks[0].subtasks = [];
  assert.throws(() => validateGeneratedGoalPlan(noSubtask), /subtasks/);
  const noStep = validPlan(); noStep.phases[0].milestones[0].tasks[0].subtasks[0].actionSteps = [];
  assert.throws(() => validateGeneratedGoalPlan(noStep), /action steps/);
});

test('rejects missing execution instructions and completion criteria', () => {
  const plan = validPlan();
  delete plan.phases[0].milestones[0].tasks[0].subtasks[0].actionSteps[0].completionCheck;
  assert.throws(() => validateGeneratedGoalPlan(plan), /completion check/);
});

test('rejects malformed dates and unknown categories', () => {
  const badDate = validPlan();
  badDate.phases[0].milestones[0].tasks[0].subtasks[0].actionSteps[0].deadline = '2026-02-30';
  assert.throws(() => validateGeneratedGoalPlan(badDate), /real YYYY-MM-DD date/);
  const badCategory = validPlan(); badCategory.category = 'Crypto';
  assert.throws(() => validateGeneratedGoalPlan(badCategory), /category/);
});

test('rejects oversized goal trees and strings rather than truncating them', () => {
  const oversized = validPlan();
  oversized.phases[0].milestones[0].tasks[0].subtasks[0].actionSteps[0].instructions = 'x'.repeat(4001);
  assert.throws(() => validateGeneratedGoalPlan(oversized), /instructions/);
  const tooMany = validPlan();
  tooMany.phases = Array.from({ length: 9 }, (_, i) => ({ ...tooMany.phases[0], title: `Phase ${i + 1}` }));
  assert.throws(() => validateGeneratedGoalPlan(tooMany), /phases/);
});

test('enforces aggregate tree limits even when each individual list is within bounds', () => {
  const plan = validPlan();
  const milestone = plan.phases[0].milestones[0];
  plan.phases = Array.from({ length: 5 }, (_, index) => ({
    title: `Phase ${index + 1}`,
    milestones: Array.from({ length: 20 }, (_, milestoneIndex) => ({
      ...milestone,
      title: `Milestone ${index + 1}-${milestoneIndex + 1}`,
    })),
  }));
  assert.throws(() => validateGeneratedGoalPlan(plan), /maximum supported planning size/);
});
