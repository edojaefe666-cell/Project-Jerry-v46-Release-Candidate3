import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBrainSpecialistInstruction, selectBrainSpecialist, selectBrainSpecialistTeam } from './brainSpecialists';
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

test('selects business development and project delivery specialists', () => {
  assert.equal(selectBrainSpecialist('Find a business opportunity and go-to-market strategy', 'research').id, 'business_developer');
  assert.equal(selectBrainSpecialist('Review project progress and blocked tasks', 'planning').id, 'project_manager');
});

test('recognizes everyday financial commitment language without granting execution authority', () => {
  for (const message of [
    'Transfer money to this account',
    'Can Jerry buy this?',
    'Subscribe to the service',
    'Withdraw cash and pay the invoice',
    'Should I invest in this?',
    'Review my bank account balance',
  ]) {
    assert.equal(selectBrainSpecialist(message, 'chat').id, 'financial_analyst', message);
  }
});

test('routes business-building and new-income discovery to business development', () => {
  for (const message of [
    'Help me start a business',
    'Find a new revenue stream',
    'How can I get my first customers?',
    'Explore a side hustle',
    'Help me grow my business',
  ]) {
    assert.equal(selectBrainSpecialist(message, 'chat').id, 'business_developer', message);
  }
});

test('project delivery intent wins over broad business vocabulary', () => {
  assert.equal(selectBrainSpecialist('Review the business project backlog', 'chat').id, 'project_manager');
});

test('business development specialist prohibits unapproved commercial side effects', () => {
  const instruction = buildBrainSpecialistInstruction(selectBrainSpecialist('Explore a business idea and customer acquisition', 'planning'));
  assert.match(instruction, /Do not spend, subscribe, purchase, invest, borrow, sign contracts/i);
  assert.match(instruction, /Do not publish offers, contact customers, launch paid campaigns/i);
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


test('coordinates a bounded specialist team for cross-domain requests', () => {
  const team = selectBrainSpecialistTeam(
    'Find a business opportunity, research the market, build a business plan, check security and estimate revenue',
    'research',
  );
  assert.equal(team[0].id, 'security_analyst');
  assert.ok(team.some((member) => member.id === 'business_developer'));
  assert.ok(team.some((member) => member.id === 'researcher'));
  assert.ok(team.some((member) => member.id === 'strategist'));
  assert.ok(team.some((member) => member.id === 'security_analyst'));
  assert.ok(team.length <= 5);
  assert.equal(new Set(team.map((member) => member.id)).size, team.length);
});

test('specialist coordination preserves security precedence and financial boundaries', () => {
  const team = selectBrainSpecialistTeam('Audit security and emergency stop before any transfer or payment', 'chat');
  assert.equal(team[0].id, 'security_analyst');
  assert.ok(team.some((member) => member.id === 'financial_analyst'));
  assert.ok(team.length <= 4);
});
