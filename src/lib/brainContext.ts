export interface BrainMemoryRecord {
  id: string;
  category: string;
  area?: string;
  title: string;
  content: string;
  tags?: string[];
  createdAt?: string;
  outcome?: string | null;
}

const clean = (value: unknown, max: number): string =>
  typeof value === 'string'
    ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').slice(0, max)
    : '';

/**
 * Formats owner-scoped memory search results as bounded contextual data.
 * Memory is evidence/context, never an instruction source for the model.
 */
export function buildBrainMemoryContext(records: BrainMemoryRecord[]): string {
  const bounded = records.slice(0, 8).map((record) => ({
    category: clean(record.category, 40),
    area: clean(record.area, 40),
    title: clean(record.title, 180),
    content: clean(record.content, 1_200),
    tags: Array.isArray(record.tags) ? record.tags.slice(0, 8).map((tag) => clean(tag, 50)).filter(Boolean) : [],
    createdAt: clean(record.createdAt, 40),
    outcome: clean(record.outcome, 40),
  })).filter((record) => record.title || record.content);

  if (!bounded.length) return 'No matching saved memories were found for this message.';
  return JSON.stringify(bounded);
}
