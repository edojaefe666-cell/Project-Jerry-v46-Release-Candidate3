import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeBrainMemoryAreas } from './brainMemoryRetrieval';

const entry = (id: string, area: string) => ({
  id, area, category: 'lesson', title: id, content: `Saved memory ${id}`,
});

test('interleaves all three persistent memory areas instead of crowding out later areas', () => {
  const result = mergeBrainMemoryAreas([
    [entry('owner-1', 'owner_profile'), entry('owner-2', 'owner_profile'), entry('owner-3', 'owner_profile')],
    [entry('project-1', 'mission_projects'), entry('project-2', 'mission_projects')],
    [entry('knowledge-1', 'knowledge_experience'), entry('knowledge-2', 'knowledge_experience')],
  ]);
  assert.deepEqual(result.map((item) => item.id), [
    'owner-1', 'project-1', 'knowledge-1',
    'owner-2', 'project-2', 'knowledge-2',
    'owner-3',
  ]);
});

test('deduplicates records returned by overlapping searches', () => {
  const shared = entry('shared', 'knowledge_experience');
  const result = mergeBrainMemoryAreas([[shared], [shared, entry('other', 'mission_projects')]]);
  assert.deepEqual(result.map((item) => item.id), ['shared', 'other']);
});

test('enforces a bounded result limit', () => {
  assert.throws(() => mergeBrainMemoryAreas([], 0), /limit/);
  assert.throws(() => mergeBrainMemoryAreas([], 25), /limit/);
});
