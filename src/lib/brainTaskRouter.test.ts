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

test('routes goal and execution roadmaps to planning models', () => {
  assert.equal(inferBrainTask('Create a roadmap with milestones'), 'planning');
  assert.equal(inferBrainTask('Plan the next steps for this goal'), 'planning');
});

test('routes evidence and market investigation to research models', () => {
  assert.equal(inferBrainTask('Research market demand and competitors'), 'research');
  assert.equal(inferBrainTask('Compare the latest providers and find evidence'), 'research');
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
