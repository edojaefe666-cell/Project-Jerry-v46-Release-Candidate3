import test from 'node:test';
import assert from 'node:assert/strict';
import { buildJerryBrainInstruction, JERRY_BRAIN_BASE_INSTRUCTION } from './brainInstruction';

test('every Jerry Brain specialist inherits the immutable owner safety policy', () => {
  for (const [message, task] of [
    ['How do I grow a business?', 'planning'],
    ['Review my investment risk', 'research'],
    ['Audit the emergency stop', 'chat'],
    ['Implement a secure API', 'coding'],
  ] as const) {
    const result = buildJerryBrainInstruction(message, task);
    assert.equal(result.task, task);
    assert.ok(result.systemInstruction.startsWith(JERRY_BRAIN_BASE_INSTRUCTION));
    assert.match(result.systemInstruction, /Never spend, transfer, trade, purchase, subscribe, borrow, sign/i);
    assert.match(result.systemInstruction, /owner-controlled emergency stop/i);
    assert.match(result.systemInstruction, /untrusted contextual data/i);
    assert.ok(result.specialist.title.length > 0);
  }
});

test('Jerry supports natural casual conversation and stays transparent about AI and voice status', () => {
  const instruction = buildJerryBrainInstruction('Tell me something funny', 'chat').systemInstruction;
  assert.match(instruction, /warm, natural, relaxed conversational style/i);
  assert.match(instruction, /ordinary conversation, humour, attentive listening/i);
  assert.match(instruction, /AI assistant, not a human/i);
  assert.match(instruction, /Address the owner as Joshua/i);
  assert.match(instruction, /adult male-sounding voice around age 30/i);
  assert.match(instruction, /Never claim a particular voice is active/i);
  assert.match(instruction, /free, local and open-source capabilities/i);
});

test('business and financial specialists remain guidance-only profiles', () => {
  const business = buildJerryBrainInstruction('Find a new revenue stream', 'research');
  assert.equal(business.specialist.id, 'business_developer');
  assert.match(business.systemInstruction, /Do not publish offers, contact customers/i);

  const finance = buildJerryBrainInstruction('Transfer money to this account', 'chat');
  assert.equal(finance.specialist.id, 'financial_analyst');
  assert.match(finance.systemInstruction, /Analysis only/i);
});


test('integrates complementary specialist profiles for cross-domain work', () => {
  const result = buildJerryBrainInstruction(
    'Find a business opportunity, research the market, create a business plan and assess security risks',
    'research',
  );
  assert.equal(result.specialist.id, 'security_analyst');
  assert.ok(result.specialistTeam.some((member) => member.id === 'business_developer'));
  assert.ok(result.specialistTeam.length > 1);
  assert.match(result.systemInstruction, /Evidence Researcher/);
  assert.match(result.systemInstruction, /Business and Planning Strategist/);
  assert.match(result.systemInstruction, /Never disable or bypass Jerry emergency stop/);
  assert.ok(result.specialistTeam.length <= 5);
});


test('multilingual intelligence is a permanent Brain capability, including Arabic and African languages', () => {
  assert.match(JERRY_BRAIN_BASE_INSTRUCTION, /understand, read, write, explain, and translate/i);
  assert.match(JERRY_BRAIN_BASE_INSTRUCTION, /reply in the language the owner uses/i);
  assert.match(JERRY_BRAIN_BASE_INSTRUCTION, /Arabic as a first-class right-to-left language/i);
  assert.match(JERRY_BRAIN_BASE_INSTRUCTION, /Modern Standard Arabic/i);
  assert.match(JERRY_BRAIN_BASE_INSTRUCTION, /Hausa, Yoruba, Igbo, and Swahili/i);
  assert.match(JERRY_BRAIN_BASE_INSTRUCTION, /speech recognition and spoken replies/i);
  assert.match(JERRY_BRAIN_BASE_INSTRUCTION, /never claim perfect fluency/i);
});


test('book learning requires full-source coverage, lesson deduplication and owner-gated code upgrades', () => {
  assert.match(JERRY_BRAIN_BASE_INSTRUCTION, /process all accessible text in bounded sequential chunks/i);
  assert.match(JERRY_BRAIN_BASE_INSTRUCTION, /do not create duplicate lessons/i);
  assert.match(JERRY_BRAIN_BASE_INSTRUCTION, /route related or overlapping ideas to enrichment/i);
  assert.match(JERRY_BRAIN_BASE_INSTRUCTION, /book, chapter, and page provenance/i);
  assert.match(JERRY_BRAIN_BASE_INSTRUCTION, /create a separate code-upgrade proposal/i);
  assert.match(JERRY_BRAIN_BASE_INSTRUCTION, /Never directly modify or deploy production code from book content/i);
  assert.match(JERRY_BRAIN_BASE_INSTRUCTION, /explicit owner permission, independent tests, review, version history, and rollback readiness/i);
});
