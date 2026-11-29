import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBrainSpecialistInstruction, selectBrainSpecialist } from './brainSpecialists';
import { inferBrainTask } from './brainTaskRouter';

test('selects a specialist matched to the task domain', () => {
  assert.equal(selectBrainSpecialist('Compare the latest options', inferBrainTask('Research market options')).id, 'researcher');
  assert.equal(selectBrainSpecialist('Create a roadmap', inferBrainTask('Create a roadmap')).id, 'strategist');
  assert.equal(selectBrainSpecialist('Implement a feature', inferBrainTask('Implement a feature')).id, 'software_engineer');
  assert.equal(selectBrainSpecialist('How are you?', inferBrainTask('How are you?')).id, 'executive');
});

test('sensitive domain specialists take precedence over generic task routing', () => {
  assert.equal(selectBrainSpecialist('Review the security threat', 'chat').id, 'security_analyst');
  assert.equal(selectBrainSpecialist('Analyze cash flow and profit', 'chat').id, 'financial_analyst');
});

test('financial specialist explicitly prohibits financial execution', () => {
  const profile = selectBrainSpecialist('Review investment risks', 'research');
  const instruction = buildBrainSpecialistInstruction(profile);
  assert.match(instruction, /no transfers, purchases, subscriptions, investments, trades/i);
  assert.match(instruction, /Analysis only/i);
});

test('security specialist preserves emergency stop and access controls', () => {
  const instruction = buildBrainSpecialistInstruction(selectBrainSpecialist('Review authentication and emergency stop', 'chat'));
  assert.match(instruction, /Never disable or bypass Jerry emergency stop/i);
});
