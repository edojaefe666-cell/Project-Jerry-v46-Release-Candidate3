import type { BrainMemoryRecord } from './brainContext';

export const BRAIN_MEMORY_AREAS = [
  'owner_profile',
  'mission_projects',
  'knowledge_experience',
] as const;

export type BrainMemoryArea = typeof BRAIN_MEMORY_AREAS[number];

/**
 * Interleaves owner-scoped search results so one busy memory area cannot crowd
 * every other area out of Jerry Brain's bounded context window.
 */
export function mergeBrainMemoryAreas(
  groups: ReadonlyArray<ReadonlyArray<BrainMemoryRecord>>,
  limit = 8,
): BrainMemoryRecord[] {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 24) {
    throw new Error('Brain memory result limit must be between 1 and 24.');
  }
  const seen = new Set<string>();
  const merged: BrainMemoryRecord[] = [];
  const maxDepth = Math.max(0, ...groups.map((group) => group.length));
  for (let depth = 0; depth < maxDepth && merged.length < limit; depth += 1) {
    for (const group of groups) {
      const record = group[depth];
      if (!record || !record.id || seen.has(record.id)) continue;
      seen.add(record.id);
      merged.push(record);
      if (merged.length === limit) break;
    }
  }
  return merged;
}
