import test from 'node:test';
import assert from 'node:assert/strict';
import { inferBrainTask } from './brainTaskRouter';
import { resolveModelRoute } from './modelRouter';

const configuration = {
  google: { apiKey: 'google-test' },
  openai: { apiKey: 'openai-test' },
  anthropic: { apiKey: 'anthropic-test' },
};

test('routes implementation and debugging requests to coding models', () => {
  assert.equal(inferBrainTask('Implement the Android app feature'), 'coding');
  assert.equal(inferBrainTask('Debug this TypeScript error'), 'coding');
});

test('routes digital growth engine work to planning models', () => {
  for (const message of [
    'Build an SEO and social media growth engine',
    'Improve Google ranking with organic traffic',
    'Create a content marketing calendar',
  ]) assert.equal(inferBrainTask(message), 'planning', message);
});

test('routes goal and execution roadmaps to planning models', () => {
  assert.equal(inferBrainTask('Create a roadmap with milestones'), 'planning');
  assert.equal(inferBrainTask('Plan the next steps for this goal'), 'planning');
});

test('routes business opportunity discovery to research-capable models', () => {
  assert.equal(inferBrainTask('Find a business opportunity'), 'research');
  assert.equal(inferBrainTask('Compare customer segments for a new revenue stream'), 'research');
  assert.equal(inferBrainTask('Evaluate a startup idea and market demand'), 'research');
});

test('routes business formation and project delivery to planning models', () => {
  assert.equal(inferBrainTask('Help me start a business'), 'planning');
  assert.equal(inferBrainTask('Review project progress and blocked tasks'), 'planning');
  assert.equal(inferBrainTask('Track the project backlog'), 'planning');
});

test('routes evidence and market investigation to research models', () => {
  assert.equal(inferBrainTask('Research market demand and competitors'), 'research');
  assert.equal(inferBrainTask('Compare the latest providers and find evidence'), 'research');
});

test('routes security and financial analysis to evidence-focused models', () => {
  assert.equal(inferBrainTask('Perform a security audit and threat model'), 'research');
  assert.equal(inferBrainTask('Review authentication and authorization vulnerabilities'), 'research');
  assert.equal(inferBrainTask('Analyze cash flow and profitability'), 'research');
  assert.equal(inferBrainTask('Prepare an investment risk analysis'), 'research');
});

test('preserves implementation routing when a sensitive domain is involved', () => {
  assert.equal(inferBrainTask('Implement a financial risk dashboard'), 'coding');
  assert.equal(inferBrainTask('Fix the authentication security bug'), 'coding');
});

test('keeps ordinary conversation on the general chat route', () => {
  assert.equal(inferBrainTask('Good morning Jerry, how are you?'), 'chat');
  assert.equal(inferBrainTask('   '), 'chat');
});

test('intent classification changes provider suitability without granting authority', () => {
  const coding = resolveModelRoute(inferBrainTask('Implement a Kotlin feature'), configuration);
  const planning = resolveModelRoute(inferBrainTask('Create a project roadmap'), configuration);
  assert.equal(coding[0].provider, 'anthropic');
  assert.equal(planning[0].provider, 'google');
});
