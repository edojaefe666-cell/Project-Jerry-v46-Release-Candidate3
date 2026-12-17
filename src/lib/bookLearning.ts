import type { MemoryEntry } from './types.ts';

export interface BookSource {
  id: string;
  title: string;
  author?: string;
  fileName?: string;
  language?: string;
  edition?: string;
}

export interface BookTextChunk {
  id: string;
  bookId: string;
  index: number;
  startOffset: number;
  endOffset: number;
  text: string;
}

export interface BookLessonCandidate {
  title: string;
  lesson: string;
  explanation?: string;
  application?: string;
  tags?: string[];
  chapter?: string;
  pageStart?: number;
  pageEnd?: number;
}

export interface BookLessonMatch {
  candidate: BookLessonCandidate;
  matchedMemoryId: string;
  similarity: number;
  disposition: 'duplicate' | 'merge_into_existing';
}

export interface BookLessonDeduplication {
  newLessons: BookLessonCandidate[];
  matches: BookLessonMatch[];
}

/** Split extracted book text into bounded, overlapping chunks without silently dropping the tail. */
export function splitBookTextIntoChunks(
  bookId: string,
  sourceText: string,
  maximumCharacters = 12_000,
  overlapCharacters = 600,
): BookTextChunk[] {
  if (!bookId.trim()) throw new Error('A book id is required.');
  const text = sourceText.replace(/\r\n?/g, '\n').trim();
  if (!text) throw new Error('Book text is empty.');
  if (!Number.isSafeInteger(maximumCharacters) || maximumCharacters < 1_000 || maximumCharacters > 24_000) {
    throw new Error('Book chunk size must be between 1,000 and 24,000 characters.');
  }
  if (!Number.isSafeInteger(overlapCharacters) || overlapCharacters < 0 || overlapCharacters >= maximumCharacters / 2) {
    throw new Error('Book chunk overlap must be non-negative and less than half the chunk size.');
  }

  const chunks: BookTextChunk[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + maximumCharacters);
    if (end < text.length) {
      const paragraphBreak = text.lastIndexOf('\n\n', end);
      const sentenceBreak = text.lastIndexOf('. ', end);
      const boundary = Math.max(paragraphBreak, sentenceBreak);
      if (boundary > start + Math.floor(maximumCharacters * 0.55)) end = boundary + (boundary === paragraphBreak ? 2 : 1);
    }
    const chunkText = text.slice(start, end).trim();
    if (chunkText) chunks.push({
      id: `${bookId}:chunk:${chunks.length + 1}`,
      bookId,
      index: chunks.length,
      startOffset: start,
      endOffset: end,
      text: chunkText,
    });
    if (end >= text.length) break;
    start = Math.max(start + 1, end - overlapCharacters);
  }
  if (chunks.length === 0 || chunks[chunks.length - 1].endOffset < text.length) {
    throw new Error('Book chunking did not cover the complete source text.');
  }
  return chunks;
}

const STOP_WORDS = new Set([
  'a','an','and','are','as','at','be','by','for','from','in','into','is','it','of','on','or','that','the','their','this','to','was','with',
]);

function lessonTokens(value: string): Set<string> {
  return new Set(value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/)
    .filter(token => token.length > 1 && !STOP_WORDS.has(token)));
}

function similarity(left: string, right: string): number {
  const a = lessonTokens(left);
  const b = lessonTokens(right);
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
}

function lessonText(candidate: BookLessonCandidate): string {
  return [candidate.title, candidate.lesson, candidate.explanation, candidate.application].filter(Boolean).join(' ');
}

/**
 * Prevents a new book from duplicating Jerry's previous lessons. Strong matches
 * are skipped; near-matches are routed to an existing lesson for enrichment review.
 * Existing memory is never overwritten by this pure function.
 */
export function deduplicateBookLessons(
  candidates: readonly BookLessonCandidate[],
  existing: readonly Pick<MemoryEntry, 'id' | 'title' | 'content'>[],
  duplicateThreshold = 0.78,
  mergeThreshold = 0.62,
): BookLessonDeduplication {
  if (!(duplicateThreshold > mergeThreshold && duplicateThreshold <= 1 && mergeThreshold >= 0)) {
    throw new Error('Lesson similarity thresholds are invalid.');
  }
  const newLessons: BookLessonCandidate[] = [];
  const matches: BookLessonMatch[] = [];
  const seen = new Set<string>();

  for (const candidate of candidates) {
    if (!candidate.title?.trim() || !candidate.lesson?.trim()) continue;
    const text = lessonText(candidate);
    const fingerprint = [...lessonTokens(text)].sort().join('|');
    if (!fingerprint || seen.has(fingerprint)) continue;
    seen.add(fingerprint);

    let best: { id: string; score: number } | undefined;
    for (const memory of existing) {
      const score = similarity(text, `${memory.title} ${memory.content}`);
      if (!best || score > best.score) best = { id: memory.id, score };
    }
    for (const prior of newLessons) {
      const score = similarity(text, lessonText(prior));
      if (score >= mergeThreshold && (!best || score > best.score)) {
        best = { id: `new:${newLessons.indexOf(prior)}`, score };
      }
    }
    if (best && best.score >= mergeThreshold) {
      matches.push({
        candidate,
        matchedMemoryId: best.id,
        similarity: Number(best.score.toFixed(4)),
        disposition: best.score >= duplicateThreshold ? 'duplicate' : 'merge_into_existing',
      });
    } else {
      newLessons.push(candidate);
    }
  }
  return { newLessons, matches };
}

export function createBookLessonMemoryEntry(
  id: string,
  book: BookSource,
  lesson: BookLessonCandidate,
  createdAt: string,
): MemoryEntry {
  if (!id.trim() || !book.id.trim() || !book.title.trim()) throw new Error('Book lesson identity and source are required.');
  if (!lesson.title.trim() || !lesson.lesson.trim()) throw new Error('A book lesson requires a title and lesson.');
  const source = [
    `book-id:${book.id}`,
    `book:${book.title.slice(0, 60)}`,
    book.author ? `author:${book.author.slice(0, 50)}` : '',
    lesson.chapter ? `chapter:${lesson.chapter.slice(0, 50)}` : '',
    lesson.pageStart ? `page-start:${lesson.pageStart}` : '',
    lesson.pageEnd ? `page-end:${lesson.pageEnd}` : '',
  ].filter(Boolean);
  return {
    id,
    category: 'lesson',
    area: 'knowledge_experience',
    title: lesson.title.trim().slice(0, 240),
    content: [
      lesson.lesson.trim(),
      lesson.explanation?.trim() ? `Explanation: ${lesson.explanation.trim()}` : '',
      lesson.application?.trim() ? `Application: ${lesson.application.trim()}` : '',
      `Source: ${book.title}${book.author ? ` by ${book.author}` : ''}.`,
    ].filter(Boolean).join('\n\n').slice(0, 20_000),
    outcome: 'insight',
    tags: ['book-learning', 'owner-recommended-book', ...(lesson.tags ?? []).filter(tag => typeof tag === 'string').slice(0, 20), ...source].slice(0, 30),
    createdAt,
  };
}

/** Enrich an existing shared lesson with a related book perspective and traceable provenance. */
export function enrichBookLessonMemoryEntry(
  existing: MemoryEntry,
  book: BookSource,
  lesson: BookLessonCandidate,
): MemoryEntry {
  if (existing.area !== 'knowledge_experience' || existing.category !== 'lesson') {
    throw new Error('Only an existing knowledge lesson may be enriched by book learning.');
  }
  const sourceKey = `book-lesson-source:${book.id}:${createBookCodeUpgradeFingerprint({
    title: lesson.title, rationale: lesson.lesson, lessonIds: [], affectedAreas: [],
    proposedChange: lesson.application ?? '', verificationPlan: [], risks: [], rollbackPlan: '',
  }).slice(0, 24)}`;
  if (existing.tags.includes(sourceKey)) return existing;
  const source = [
    `Related perspective from ${book.title}${book.author ? ` by ${book.author}` : ''}: ${lesson.lesson.trim()}`,
    lesson.explanation?.trim() ? `Explanation: ${lesson.explanation.trim()}` : '',
    lesson.application?.trim() ? `Application: ${lesson.application.trim()}` : '',
    lesson.chapter ? `Chapter: ${lesson.chapter}` : '',
    lesson.pageStart ? `Pages: ${lesson.pageStart}${lesson.pageEnd && lesson.pageEnd !== lesson.pageStart ? `–${lesson.pageEnd}` : ''}` : '',
  ].filter(Boolean).join('\n');
  if (existing.content.length + source.length + 2 > 20_000) {
    throw new Error('Existing lesson is too large to safely append book provenance; no existing knowledge was overwritten.');
  }
  return {
    ...existing,
    content: `${existing.content}\n\n${source}`,
    tags: [...new Set([...existing.tags.slice(0, 27), 'book-learning', `book-id:${book.id}`, sourceKey])].slice(0, 30),
  };
}

export interface BookCodeUpgradeSuggestion {
  title: string;
  rationale: string;
  lessonIds: string[];
  affectedAreas: string[];
  proposedChange: string;
  verificationPlan: string[];
  risks: string[];
  rollbackPlan: string;
}

export interface BookCodeUpgradeProposal extends BookCodeUpgradeSuggestion {
  id: string;
  sourceBookId: string;
  status: 'pending_owner_approval';
  requiresOwnerApproval: true;
  applied: false;
}

/** Turn book-derived improvement ideas into reviewable proposals, never live code changes. */
export function createBookCodeUpgradeFingerprint(suggestion: BookCodeUpgradeSuggestion): string {
  return [...lessonTokens([
    suggestion.title, suggestion.rationale, suggestion.proposedChange, ...suggestion.affectedAreas,
  ].join(' '))].sort().join('|');
}

export function createBookCodeUpgradeProposals(
  book: BookSource,
  suggestions: readonly BookCodeUpgradeSuggestion[],
  existingProposalFingerprints: readonly string[] = [],
): BookCodeUpgradeProposal[] {
  const seen = new Set(existingProposalFingerprints);
  const proposals: BookCodeUpgradeProposal[] = [];
  for (const [index, suggestion] of suggestions.entries()) {
    if (!suggestion.title.trim() || !suggestion.rationale.trim() || !suggestion.proposedChange.trim() ||
        !suggestion.rollbackPlan.trim() || suggestion.lessonIds.length === 0 ||
        suggestion.verificationPlan.length === 0 || suggestion.affectedAreas.length === 0) continue;
    const key = createBookCodeUpgradeFingerprint(suggestion);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    proposals.push({
      ...suggestion,
      id: `book-upgrade:${book.id}:${index + 1}`,
      sourceBookId: book.id,
      status: 'pending_owner_approval',
      requiresOwnerApproval: true,
      applied: false,
    });
  }
  return proposals;
}


export interface BookChunkAnalysis {
  lessons: BookLessonCandidate[];
  upgradeSuggestions: BookCodeUpgradeSuggestion[];
}

export interface BookLearningResult {
  book: BookSource;
  totalChunks: number;
  processedChunkIds: string[];
  sourceCoverage: 'complete';
  newLessonEntries: MemoryEntry[];
  matchedLessons: BookLessonMatch[];
  codeUpgradeProposals: BookCodeUpgradeProposal[];
}

/** Finalize a book after every extracted chunk has a validated analysis record. */
export function finalizeBookLearning(options: {
  book: BookSource;
  analyses: readonly BookChunkAnalysis[];
  processedChunkIds: readonly string[];
  totalChunks: number;
  existingLessons: readonly Pick<MemoryEntry, 'id' | 'title' | 'content'>[];
  existingUpgradeFingerprints?: readonly string[];
  createId: (kind: 'lesson' | 'upgrade', index: number) => string;
  createdAt: string;
}): BookLearningResult {
  if (!Number.isSafeInteger(options.totalChunks) || options.totalChunks < 1 ||
      options.analyses.length !== options.totalChunks || options.processedChunkIds.length !== options.totalChunks ||
      new Set(options.processedChunkIds).size !== options.totalChunks) {
    throw new Error('Book learning cannot be finalized until every unique source chunk has a validated analysis record.');
  }
  const allLessons = options.analyses.flatMap(analysis => analysis.lessons);
  const allSuggestions = options.analyses.flatMap(analysis => analysis.upgradeSuggestions);
  const deduplicated = deduplicateBookLessons(allLessons, options.existingLessons);
  const newLessonEntries = deduplicated.newLessons.map((lesson, index) => createBookLessonMemoryEntry(
    options.createId('lesson', index), options.book, lesson, options.createdAt,
  ));
  const lessonMemoryIdByTitle = new Map<string, string>();
  for (const candidate of allLessons) {
    const key = candidate.title.trim().toLocaleLowerCase();
    if (lessonMemoryIdByTitle.has(key)) continue;
    const newIndex = deduplicated.newLessons.findIndex(item =>
      item.title.trim().toLocaleLowerCase() === key && item.lesson === candidate.lesson);
    if (newIndex >= 0) {
      lessonMemoryIdByTitle.set(key, newLessonEntries[newIndex].id);
      continue;
    }
    const match = deduplicated.matches.find(item =>
      item.candidate.title.trim().toLocaleLowerCase() === key && item.candidate.lesson === candidate.lesson);
    if (!match) continue;
    const matchedId = match.matchedMemoryId.startsWith('new:')
      ? newLessonEntries[Number(match.matchedMemoryId.slice(4))]?.id
      : match.matchedMemoryId;
    if (matchedId) lessonMemoryIdByTitle.set(key, matchedId);
  }
  const linkedSuggestions = allSuggestions.flatMap(suggestion => {
    const linkedIds = suggestion.lessonIds.map(title => lessonMemoryIdByTitle.get(title.trim().toLocaleLowerCase()));
    if (!linkedIds.length || linkedIds.some(id => !id)) return [];
    return [{ ...suggestion, lessonIds: [...new Set(linkedIds as string[])] }];
  });
  const codeUpgradeProposals = createBookCodeUpgradeProposals(
    options.book, linkedSuggestions, options.existingUpgradeFingerprints ?? [],
  ).map((proposal, index) => ({ ...proposal, id: options.createId('upgrade', index) }));
  return {
    book: options.book, totalChunks: options.totalChunks,
    processedChunkIds: [...options.processedChunkIds], sourceCoverage: 'complete',
    newLessonEntries, matchedLessons: deduplicated.matches, codeUpgradeProposals,
  };
}

/**
 * Sequentially studies every extracted chunk, then finalizes against shared knowledge.
 * This convenience API is also used by unit tests; production may persist each
 * chunk result first and call finalizeBookLearning after a resumable job completes.
 */
export async function learnFromBookText(options: {
  book: BookSource;
  sourceText: string;
  existingLessons: readonly Pick<MemoryEntry, 'id' | 'title' | 'content'>[];
  existingUpgradeFingerprints?: readonly string[];
  analyzeChunk: (chunk: BookTextChunk, book: BookSource) => Promise<BookChunkAnalysis>;
  createId: (kind: 'lesson' | 'upgrade', index: number) => string;
  createdAt: string;
}): Promise<BookLearningResult> {
  const chunks = splitBookTextIntoChunks(options.book.id, options.sourceText);
  const analyses: BookChunkAnalysis[] = [];
  const processedChunkIds: string[] = [];
  for (const chunk of chunks) {
    const analysis = await options.analyzeChunk(chunk, options.book);
    if (!analysis || !Array.isArray(analysis.lessons) || !Array.isArray(analysis.upgradeSuggestions)) {
      throw new Error(`Book analysis returned an invalid result for chunk ${chunk.index + 1}.`);
    }
    analyses.push(analysis);
    processedChunkIds.push(chunk.id);
  }
  return finalizeBookLearning({
    book: options.book, analyses, processedChunkIds, totalChunks: chunks.length,
    existingLessons: options.existingLessons, existingUpgradeFingerprints: options.existingUpgradeFingerprints,
    createId: options.createId, createdAt: options.createdAt,
  });
}
