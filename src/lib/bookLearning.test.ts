import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBookCodeUpgradeProposals,
  createBookLessonMemoryEntry,
  deduplicateBookLessons,
  splitBookTextIntoChunks,
  type BookCodeUpgradeSuggestion,
} from './bookLearning.ts';

const book = { id: 'book-1', title: 'The Practice of Learning', author: 'A. Author', language: 'en' };

test('splits a complete book text into bounded overlapping chunks without losing the ending', () => {
  const source = Array.from({ length: 500 }, (_, i) => `Paragraph ${i}. This paragraph contains enough text to represent book material.\n\n`).join('');
  const chunks = splitBookTextIntoChunks(book.id, source, 1_000, 100);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every(chunk => chunk.text.length <= 1_000));
  assert.equal(chunks[0].startOffset, 0);
  assert.ok(chunks[chunks.length - 1].endOffset >= source.trim().length);
  assert.ok(chunks[1].startOffset < chunks[0].endOffset);
  assert.equal(chunks[chunks.length - 1].index, chunks.length - 1);
});

test('rejects invalid or empty book text and unsafe chunk bounds', () => {
  assert.throws(() => splitBookTextIntoChunks('book', '  '), /empty/);
  assert.throws(() => splitBookTextIntoChunks('book', 'text', 200, 10), /chunk size/);
  assert.throws(() => splitBookTextIntoChunks('book', 'text', 1_000, 500), /overlap/);
});

test('deduplicates lessons already learned from earlier books', () => {
  const result = deduplicateBookLessons([
    { title: 'Build a daily learning habit', lesson: 'Practice deliberate learning every day and review progress.' },
    { title: 'Ask better questions', lesson: 'Use questions to test assumptions and discover gaps.' },
  ], [
    { id: 'memory-1', title: 'Daily deliberate practice', content: 'Review progress and practice learning every day.' },
  ]);
  assert.equal(result.newLessons.length, 1);
  assert.equal(result.newLessons[0].title, 'Ask better questions');
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].matchedMemoryId, 'memory-1');
  assert.equal(result.matches[0].disposition, 'duplicate');
});

test('marks related lessons for enrichment instead of creating a second copy', () => {
  const result = deduplicateBookLessons([
    { title: 'Measure progress with feedback', lesson: 'Use regular feedback to measure improvement and adjust practice.' },
  ], [
    { id: 'memory-feedback', title: 'Use feedback', content: 'Regular feedback helps improve performance.' },
  ]);
  assert.equal(result.newLessons.length, 0);
  assert.equal(result.matches.length, 1);
  assert.equal(result.matches[0].disposition, 'merge_into_existing');
});

test('creates a traceable book lesson in the shared knowledge and experience memory', () => {
  const entry = createBookLessonMemoryEntry('lesson-1', book, {
    title: 'Test assumptions',
    lesson: 'Test assumptions with evidence before adopting a new process.',
    chapter: 'Foundations',
    pageStart: 21,
    pageEnd: 24,
    tags: ['reasoning'],
  }, '2026-11-29T12:00:00.000Z');
  assert.equal(entry.category, 'lesson');
  assert.equal(entry.area, 'knowledge_experience');
  assert.ok(entry.tags.includes('book-learning'));
  assert.ok(entry.tags.includes('book-id:book-1'));
  assert.match(entry.content, /Source: The Practice of Learning by A. Author/);
  assert.match(entry.content, /Test assumptions with evidence/);
});

const suggestion: BookCodeUpgradeSuggestion = {
  title: 'Add evidence checks to planning',
  rationale: 'The book recommends validating assumptions before committing to a plan.',
  lessonIds: ['lesson-1'],
  affectedAreas: ['goal-planning'],
  proposedChange: 'Add a required evidence checklist to proposed plans.',
  verificationPlan: ['Unit tests for missing evidence', 'Regression test for existing plans'],
  risks: ['Additional planning time'],
  rollbackPlan: 'Revert the isolated planner change if regression tests fail.',
};

test('book-derived code upgrades remain proposals requiring explicit owner approval', () => {
  const proposals = createBookCodeUpgradeProposals(book, [suggestion]);
  assert.equal(proposals.length, 1);
  assert.equal(proposals[0].status, 'pending_owner_approval');
  assert.equal(proposals[0].requiresOwnerApproval, true);
  assert.equal(proposals[0].applied, false);
  assert.deepEqual(proposals[0].verificationPlan, suggestion.verificationPlan);
  assert.equal(proposals[0].sourceBookId, book.id);
});

test('skips incomplete and previously proposed code upgrades', () => {
  const proposal = createBookCodeUpgradeProposals(book, [suggestion])[0];
  const fingerprint = [
    suggestion.title, suggestion.rationale, suggestion.proposedChange, ...suggestion.affectedAreas,
  ].join(' ').toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, ' ').trim().split(/\\s+/).filter(Boolean).sort().join('|');
  const result = createBookCodeUpgradeProposals(book, [
    suggestion,
    { ...suggestion, title: '' },
  ], [fingerprint]);
  assert.equal(proposal.applied, false);
  assert.equal(result.length, 0);
});
