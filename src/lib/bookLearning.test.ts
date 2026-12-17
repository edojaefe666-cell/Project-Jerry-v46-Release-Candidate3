import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBookCodeUpgradeFingerprint,
  createBookCodeUpgradeProposals,
  createBookLessonMemoryEntry,
  enrichBookLessonMemoryEntry,
  learnFromBookText,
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
    { title: 'Use feedback regularly to adjust practice', lesson: 'Regular feedback improves performance and helps adjust practice to measure progress.' },
  ], [
    { id: 'memory-feedback', title: 'Use feedback', content: 'Regular feedback improves performance and helps adjust practice.' },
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
  lessonIds: ['Use evidence before deciding'],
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
  const fingerprint = createBookCodeUpgradeFingerprint(suggestion);
  const result = createBookCodeUpgradeProposals(book, [
    suggestion,
    { ...suggestion, title: '' },
  ], [fingerprint]);
  assert.equal(proposal.applied, false);
  assert.equal(result.length, 0);
});


test('studies every book chunk before returning lessons and upgrade proposals', async () => {
  const sourceText = ('A full book section with principles, examples, and practical methods.\n\n').repeat(500);
  const calls: string[] = [];
  const result = await learnFromBookText({
    book,
    sourceText,
    existingLessons: [],
    analyzeChunk: async chunk => {
      calls.push(chunk.id);
      return {
        lessons: [{ title: 'Use evidence before deciding', lesson: 'Test assumptions against evidence before making a decision.' }],
        upgradeSuggestions: [suggestion],
      };
    },
    createId: (kind, index) => `${kind}-${index + 1}`,
    createdAt: '2026-11-29T12:00:00.000Z',
  });
  assert.equal(result.sourceCoverage, 'complete');
  assert.equal(result.processedChunkIds.length, result.totalChunks);
  assert.deepEqual(calls, result.processedChunkIds);
  assert.equal(result.newLessonEntries.length, 1);
  assert.equal(result.codeUpgradeProposals.length, 1);
  assert.deepEqual(result.codeUpgradeProposals[0].lessonIds, ['lesson-1']);
  assert.equal(result.codeUpgradeProposals[0].applied, false);
});

test('does not claim complete book coverage when any chunk analysis fails', async () => {
  const sourceText = ('A section of the book with enough material to split into chunks.\n\n').repeat(500);
  let calls = 0;
  await assert.rejects(() => learnFromBookText({
    book,
    sourceText,
    existingLessons: [],
    analyzeChunk: async () => {
      calls += 1;
      if (calls === 2) throw new Error('provider unavailable');
      return { lessons: [], upgradeSuggestions: [] };
    },
    createId: (kind, index) => `${kind}-${index}`,
    createdAt: '2026-11-29T12:00:00.000Z',
  }), /provider unavailable/);
  assert.equal(calls, 2);
});

test('enriches a related existing lesson with source provenance without duplicating the lesson', () => {
  const existing = {
    id: 'memory-lesson-1', category: 'lesson' as const, area: 'knowledge_experience' as const,
    title: 'Evidence-led decisions', content: 'Test assumptions before committing to a decision.',
    outcome: 'insight' as const, tags: ['owner-taught'], createdAt: '2026-11-01T00:00:00.000Z',
  };
  const enriched = enrichBookLessonMemoryEntry(existing, book, {
    title: 'Check evidence before acting',
    lesson: 'Compare assumptions with reliable evidence before taking action.',
    explanation: 'The author recommends testing claims instead of relying on intuition.',
    application: 'Add a verification step to important Jerry plans.',
    chapter: 'Decision Quality', pageStart: 42, pageEnd: 43,
  });
  assert.equal(enriched.id, existing.id);
  assert.match(enriched.content, /Related perspective from The Practice of Learning/);
  assert.match(enriched.content, /Pages: 42–43/);
  assert.ok(enriched.tags.some(tag => tag.startsWith('book-lesson-source:')));
  const repeated = enrichBookLessonMemoryEntry(enriched, book, {
    title: 'Check evidence before acting',
    lesson: 'Compare assumptions with reliable evidence before taking action.',
    explanation: 'The author recommends testing claims instead of relying on intuition.',
    application: 'Add a verification step to important Jerry plans.',
    chapter: 'Decision Quality', pageStart: 42, pageEnd: 43,
  });
  assert.equal(repeated.content, enriched.content);
});
