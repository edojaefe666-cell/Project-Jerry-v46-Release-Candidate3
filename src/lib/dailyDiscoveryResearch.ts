export interface DailyDiscoveryResearchSource {
  title: string;
  url: string;
  publishedDate: string | null;
  content: string;
}

/** Formats bounded research extracts as evidence; callers must mark them untrusted. */
export function buildDailyDiscoverySourceContext(sources: readonly DailyDiscoveryResearchSource[]): string {
  return sources.map((source, index) =>
    `[SOURCE ${index + 1}] ${source.title}\nURL: ${source.url}\nPublished: ${source.publishedDate ?? 'date not supplied'}\nExtract: ${source.content}`
  ).join('\n\n');
}

/** Keeps only exact source URLs returned by retrieval, with stable order and no duplicates. */
export function selectDailyDiscoverySourceUrls(
  candidate: unknown,
  sources: readonly DailyDiscoveryResearchSource[],
): string[] {
  if (!Array.isArray(candidate)) return [];
  const allowed = new Set(sources.map((source) => source.url));
  const seen = new Set<string>();
  const selected: string[] = [];
  for (const value of candidate) {
    if (typeof value !== 'string' || !allowed.has(value) || seen.has(value)) continue;
    seen.add(value);
    selected.push(value);
    if (selected.length === 3) break;
  }
  return selected;
}
