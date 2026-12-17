export interface ResearchSource {
  title: string;
  url: string;
  publishedDate: string | null;
  content: string;
  /** Search adapters that returned this URL; provenance only, never publisher independence. */
  retrievedByProviders?: string[];
}

export interface LiveResearchResult {
  query: string;
  sources: ResearchSource[];
}

export interface LiveResearchOptions {
  query: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxResults?: number;
  signal?: AbortSignal;
}

function normalizeSourceUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

function normalizeDate(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Retrieves bounded source material from Tavily. Returned pages are references, not verified facts. */
export async function searchLiveResearch(options: LiveResearchOptions): Promise<LiveResearchResult> {
  const query = options.query.trim();
  const apiKey = options.apiKey.trim();
  if (!query || query.length > 500) throw new Error('Research query must contain 1–500 characters.');
  if (!apiKey) throw new Error('Live research provider is not configured.');
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = Math.min(15_000, Math.max(1_000, options.timeoutMs ?? 10_000));
  const maxResults = Math.min(5, Math.max(1, Math.floor(options.maxResults ?? 5)));
  const controller = new AbortController();
  const abortFromParent = () => controller.abort(options.signal?.reason ?? new Error('Research request cancelled.'));
  if (options.signal?.aborted) abortFromParent();
  else options.signal?.addEventListener('abort', abortFromParent, { once: true });
  const timer = setTimeout(() => controller.abort(new Error('Research request timed out.')), timeoutMs);
  try {
    if (controller.signal.aborted) throw options.signal?.reason instanceof Error ? options.signal.reason : new Error('Research request cancelled.');
    const response = await fetchImpl('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        topic: 'general',
        search_depth: 'basic',
        max_results: maxResults,
        include_answer: false,
        include_raw_content: false,
      }),
      signal: controller.signal,
    });
    if (controller.signal.aborted) {
      throw options.signal?.reason instanceof Error ? options.signal.reason : new Error('Research request cancelled.');
    }
    if (!response.ok) throw new Error(`Live research provider returned HTTP ${response.status}.`);
    const payload: unknown = await response.json();
    if (controller.signal.aborted) {
      throw options.signal?.reason instanceof Error ? options.signal.reason : new Error('Research request cancelled.');
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error('Live research provider returned an invalid response.');
    }
    const raw = (payload as { results?: unknown }).results;
    if (!Array.isArray(raw)) throw new Error('Live research provider returned no source list.');
    const seen = new Set<string>();
    const sources: ResearchSource[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const record = item as Record<string, unknown>;
      const url = normalizeSourceUrl(record.url);
      if (!url || seen.has(url)) continue;
      const title = typeof record.title === 'string' ? record.title.trim().slice(0, 240) : '';
      const content = typeof record.content === 'string' ? record.content.trim().slice(0, 6000) : '';
      if (!title || !content) continue;
      seen.add(url);
      sources.push({ title, url, publishedDate: normalizeDate(record.published_date), content });
      if (sources.length >= maxResults) break;
    }
    return { query, sources };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abortFromParent);
  }
}



/** Adapts the existing bounded Tavily client to the common provider interface. */
export function createTavilyResearchProvider(input: {
  apiKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  id?: string;
}): ResearchSearchProvider {
  return {
    id: input.id ?? 'tavily',
    search: async ({ query, maxResults, signal }) => (await searchLiveResearch({
      query, apiKey: input.apiKey, fetchImpl: input.fetchImpl,
      timeoutMs: input.timeoutMs, maxResults: Math.min(5, maxResults), signal,
    })).sources,
  };
}

export interface ResearchSearchProvider {
  id: string;
  search: (input: { query: string; maxResults: number; signal?: AbortSignal }) => Promise<readonly ResearchSource[]>;
}

export interface MultiProviderResearchResult {
  query: string;
  sources: ResearchSource[];
  providersAttempted: string[];
  providersSucceeded: string[];
  providerFailures: Array<{ providerId: string; reason: 'provider_request_aborted' | 'provider_request_failed' | 'provider_returned_invalid_source_list' }>;
}

/**
 * Queries independent configured adapters concurrently, then merges results in
 * declared provider order for deterministic output. Partial outages are visible;
 * no provider is silently treated as successful. If every adapter fails, reject.
 */
export async function searchAcrossResearchProviders(input: {
  query: string;
  providers: readonly ResearchSearchProvider[];
  maxResults?: number;
  signal?: AbortSignal;
  /** Called immediately before each individual provider adapter is invoked. */
  beforeProviderRequest?: (providerId: string) => Promise<void>;
}): Promise<MultiProviderResearchResult> {
  const query = input.query.trim();
  if (!query || query.length > 500) throw new Error('Research query must contain 1–500 characters.');
  if (!Array.isArray(input.providers) || input.providers.length < 1 || input.providers.length > 8) {
    throw new Error('Configure 1–8 research search providers.');
  }
  // Downstream review and memory contracts currently accept at most five source records.
  if (input.maxResults !== undefined && (!Number.isInteger(input.maxResults) || input.maxResults < 1)) {
    throw new Error('Research result limit must be a positive integer.');
  }
  const maxResults = Math.min(5, input.maxResults ?? 5);
  const ids = new Set<string>();
  for (const provider of input.providers) {
    if (!provider || typeof provider.id !== 'string' || !/^[a-z0-9][a-z0-9._-]{1,79}$/i.test(provider.id) ||
        typeof provider.search !== 'function' || ids.has(provider.id)) {
      throw new Error('Research provider registry contains an invalid or duplicate adapter.');
    }
    ids.add(provider.id);
  }
  if (input.signal?.aborted) throw input.signal.reason instanceof Error ? input.signal.reason : new Error('Research cancelled.');
  const settled = await Promise.allSettled(input.providers.map(async provider => {
    if (input.signal?.aborted) throw input.signal.reason instanceof Error ? input.signal.reason : new Error('Research cancelled.');
    await input.beforeProviderRequest?.(provider.id);
    if (input.signal?.aborted) throw input.signal.reason instanceof Error ? input.signal.reason : new Error('Research cancelled.');
    return provider.search({ query, maxResults: Math.min(5, maxResults), signal: input.signal });
  }));
  if (input.signal?.aborted) throw input.signal.reason instanceof Error ? input.signal.reason : new Error('Research cancelled.');
  const sources: ResearchSource[] = [];
  const sourceIndexByUrl = new Map<string, number>();
  const succeeded: string[] = [];
  const failures: Array<{ providerId: string; reason: 'provider_request_aborted' | 'provider_request_failed' | 'provider_returned_invalid_source_list' }> = [];
  settled.forEach((result, index) => {
    const provider = input.providers[index];
    if (result.status === 'rejected') {
      failures.push({
        providerId: provider.id,
        reason: result.reason instanceof Error && result.reason.name === 'AbortError' ? 'provider_request_aborted' : 'provider_request_failed',
      });
      return;
    }
    if (!Array.isArray(result.value)) {
      failures.push({ providerId: provider.id, reason: 'provider_returned_invalid_source_list' });
      return;
    }
    succeeded.push(provider.id);
    for (const source of result.value) {
      if (!source || typeof source.url !== 'string' || typeof source.title !== 'string' ||
          typeof source.content !== 'string' || !source.title.trim() || !source.content.trim()) continue;
      const normalized = normalizeSourceUrl(source.url);
      if (!normalized) continue;
      const existingIndex = sourceIndexByUrl.get(normalized);
      if (existingIndex !== undefined) {
        const existing = sources[existingIndex];
        existing.retrievedByProviders = [...new Set([...(existing.retrievedByProviders ?? []), provider.id])].sort();
        continue;
      }
      sourceIndexByUrl.set(normalized, sources.length);
      sources.push({
        ...source, url: normalized, title: source.title.trim().slice(0, 240),
        content: source.content.trim().slice(0, 6000), retrievedByProviders: [provider.id],
      });
      if (sources.length >= maxResults) break;
    }
  });
  if (!succeeded.length) throw new Error('All configured research providers failed; no source set was produced.');
  return {
    query, sources: sources.slice(0, maxResults),
    providersAttempted: input.providers.map(provider => provider.id),
    providersSucceeded: succeeded,
    providerFailures: failures,
  };
}


export interface ConfiguredResearchProviderKeys {
  tavilyApiKey?: string;
  braveApiKey?: string;
  serperApiKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Brave Search API adapter. Search snippets are extracts, not independently verified facts. */
export function createBraveResearchProvider(input: {
  apiKey: string; fetchImpl?: typeof fetch; timeoutMs?: number; id?: string;
}): ResearchSearchProvider {
  return {
    id: input.id ?? 'brave',
    search: async ({ query, maxResults, signal }) => {
      const apiKey = input.apiKey.trim();
      if (!apiKey) throw new Error('Brave API key is not configured.');
      const url = new URL('https://api.search.brave.com/res/v1/web/search');
      url.searchParams.set('q', query);
      url.searchParams.set('count', String(Math.min(5, maxResults)));
      url.searchParams.set('country', 'NG');
      url.searchParams.set('search_lang', 'en');
      const payload = await fetchResearchJson({
        url: url.toString(), headers: { Accept: 'application/json', 'X-Subscription-Token': apiKey },
        fetchImpl: input.fetchImpl, timeoutMs: input.timeoutMs, signal,
      });
      const web = payload && typeof payload === 'object' ? (payload as Record<string, unknown>).web : null;
      const raw = web && typeof web === 'object' ? (web as Record<string, unknown>).results : null;
      if (!Array.isArray(raw)) throw new Error('Brave returned an invalid search result list.');
      return normalizeSearchProviderResults(raw, {
        url: 'url', title: 'title', content: 'description', publishedDate: 'page_age',
      }, maxResults);
    },
  };
}

/** Serper Google Search API adapter. Returned snippets remain unverified source extracts. */
export function createSerperResearchProvider(input: {
  apiKey: string; fetchImpl?: typeof fetch; timeoutMs?: number; id?: string;
}): ResearchSearchProvider {
  return {
    id: input.id ?? 'serper',
    search: async ({ query, maxResults, signal }) => {
      const apiKey = input.apiKey.trim();
      if (!apiKey) throw new Error('Serper API key is not configured.');
      const payload = await fetchResearchJson({
        url: 'https://google.serper.dev/search',
        method: 'POST',
        headers: { 'content-type': 'application/json', 'X-API-KEY': apiKey },
        body: JSON.stringify({ q: query, gl: 'ng', hl: 'en', num: Math.min(5, maxResults) }),
        fetchImpl: input.fetchImpl, timeoutMs: input.timeoutMs, signal,
      });
      const raw = payload && typeof payload === 'object' ? (payload as Record<string, unknown>).organic : null;
      if (!Array.isArray(raw)) throw new Error('Serper returned an invalid organic result list.');
      return normalizeSearchProviderResults(raw, {
        url: 'link', title: 'title', content: 'snippet', publishedDate: 'date',
      }, maxResults);
    },
  };
}

async function fetchResearchJson(input: {
  url: string; method?: 'GET' | 'POST'; headers: Record<string, string>;
  body?: string; fetchImpl?: typeof fetch; timeoutMs?: number; signal?: AbortSignal;
}): Promise<unknown> {
  const controller = new AbortController();
  const abort = () => controller.abort(input.signal?.reason ?? new Error('Research request cancelled.'));
  if (input.signal?.aborted) abort();
  else input.signal?.addEventListener('abort', abort, { once: true });
  const timeout = Math.min(15_000, Math.max(1_000, input.timeoutMs ?? 10_000));
  const timer = setTimeout(() => controller.abort(new Error('Research provider timed out.')), timeout);
  try {
    if (controller.signal.aborted) throw input.signal?.reason instanceof Error ? input.signal.reason : new Error('Research request cancelled.');
    const response = await (input.fetchImpl ?? fetch)(input.url, {
      method: input.method ?? 'GET', headers: input.headers, body: input.body, signal: controller.signal,
    });
    if (!response.ok) throw new Error('Research provider returned an unsuccessful HTTP response.');
    const payload: unknown = await response.json();
    if (controller.signal.aborted) throw input.signal?.reason instanceof Error ? input.signal.reason : new Error('Research request cancelled.');
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Research provider returned invalid JSON data.');
    return payload;
  } finally {
    clearTimeout(timer);
    input.signal?.removeEventListener('abort', abort);
  }
}

function normalizeSearchProviderResults(
  raw: unknown[],
  fields: { url: string; title: string; content: string; publishedDate: string },
  maxResults: number,
): ResearchSource[] {
  const seen = new Set<string>();
  const sources: ResearchSource[] = [];
  for (const value of raw) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const item = value as Record<string, unknown>;
    const url = normalizeSourceUrl(item[fields.url]);
    const rawTitle = item[fields.title];
    const rawContent = item[fields.content];
    const title = typeof rawTitle === 'string' ? rawTitle.trim().slice(0, 240) : '';
    const content = typeof rawContent === 'string' ? rawContent.trim().slice(0, 6000) : '';
    if (!url || !title || !content || seen.has(url)) continue;
    seen.add(url);
    sources.push({ title, url, content, publishedDate: normalizeDate(item[fields.publishedDate]) });
    if (sources.length >= Math.min(5, maxResults)) break;
  }
  return sources;
}

/** Builds only adapters whose server-side secrets are configured; no keys are embedded in source. */
export function createConfiguredResearchProviders(input: ConfiguredResearchProviderKeys): ResearchSearchProvider[] {
  const providers: ResearchSearchProvider[] = [];
  if (input.tavilyApiKey?.trim()) providers.push(createTavilyResearchProvider({
    apiKey: input.tavilyApiKey, fetchImpl: input.fetchImpl, timeoutMs: input.timeoutMs,
  }));
  if (input.braveApiKey?.trim()) providers.push(createBraveResearchProvider({
    apiKey: input.braveApiKey, fetchImpl: input.fetchImpl, timeoutMs: input.timeoutMs,
  }));
  if (input.serperApiKey?.trim()) providers.push(createSerperResearchProvider({
    apiKey: input.serperApiKey, fetchImpl: input.fetchImpl, timeoutMs: input.timeoutMs,
  }));
  return providers;
}


export interface ResearchProviderConnectivityResult {
  checkedAt: string;
  providers: Array<{
    providerId: string;
    status: 'reachable' | 'failed' | 'cancelled';
    sourceCount: number;
    failureCode?: 'provider_request_failed' | 'provider_returned_invalid_source_list';
  }>;
}

/**
 * Owner-triggered, read-only connectivity probe. It never returns source text,
 * credentials, or upstream error messages. A reachable response proves only
 * that the adapter returned a valid list, not source quality or truth.
 */
export async function checkResearchProviderConnectivity(input: {
  providers: readonly ResearchSearchProvider[];
  signal?: AbortSignal;
  checkedAt?: Date;
  timeoutMs?: number;
}): Promise<ResearchProviderConnectivityResult> {
  if (!Array.isArray(input.providers) || input.providers.length < 1 || input.providers.length > 8) {
    throw new Error('Configure 1–8 research providers before checking connectivity.');
  }
  const ids = new Set<string>();
  for (const provider of input.providers) {
    if (!provider || typeof provider.id !== 'string' || !/^[a-z0-9][a-z0-9._-]{1,79}$/i.test(provider.id) ||
        ids.has(provider.id) || typeof provider.search !== 'function') {
      throw new Error('Research provider configuration is invalid or duplicated.');
    }
    ids.add(provider.id);
  }
  const checkedAt = input.checkedAt ?? new Date();
  if (!(checkedAt instanceof Date) || Number.isNaN(checkedAt.getTime())) {
    throw new Error('Connectivity check timestamp must be a valid date.');
  }
  const timeoutMs = Math.min(15_000, Math.max(100, input.timeoutMs ?? 10_000));
  const query = 'Jerry research provider connectivity check';
  const providers = await Promise.all(input.providers.map(async provider => {
    if (input.signal?.aborted) return {
      providerId: provider.id, status: 'cancelled' as const, sourceCount: 0,
    };
    const controller = new AbortController();
    const abortFromParent = () => controller.abort(input.signal?.reason ?? new Error('Connectivity check cancelled.'));
    input.signal?.addEventListener('abort', abortFromParent, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let removeAbortListener = () => {};
    try {
      if (input.signal?.aborted) abortFromParent();
      const request = provider.search({ query, maxResults: 1, signal: controller.signal });
      const aborted = new Promise<never>((_, reject) => {
        const onAbort = () => reject(controller.signal.reason instanceof Error ? controller.signal.reason : new Error('Connectivity check cancelled.'));
        if (controller.signal.aborted) onAbort();
        else {
          controller.signal.addEventListener('abort', onAbort, { once: true });
          removeAbortListener = () => controller.signal.removeEventListener('abort', onAbort);
        }
      });
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort(new Error('Connectivity check timed out.'));
          reject(new Error('Connectivity check timed out.'));
        }, timeoutMs);
      });
      const sources = await Promise.race([request, timeout, aborted]);
      if (input.signal?.aborted) {
        return { providerId: provider.id, status: 'cancelled' as const, sourceCount: 0 };
      }
      if (!Array.isArray(sources) || sources.length > 1 || sources.some(source =>
        !source || typeof source !== 'object' ||
        typeof source.url !== 'string' || normalizeSourceUrl(source.url) === null ||
        typeof source.title !== 'string' || !source.title.trim() || source.title.length > 240 ||
        typeof source.content !== 'string' || !source.content.trim() || source.content.length > 6_000 ||
        !(source.publishedDate === null || (typeof source.publishedDate === 'string' &&
          !Number.isNaN(new Date(source.publishedDate).getTime()))))) {
        return {
          providerId: provider.id, status: 'failed' as const, sourceCount: 0,
          failureCode: 'provider_returned_invalid_source_list' as const,
        };
      }
      return { providerId: provider.id, status: 'reachable' as const, sourceCount: sources.length };
    } catch {
      return {
        providerId: provider.id,
        status: input.signal?.aborted ? 'cancelled' as const : 'failed' as const,
        sourceCount: 0,
        ...(!input.signal?.aborted ? { failureCode: 'provider_request_failed' as const } : {}),
      };
    } finally {
      if (timer) clearTimeout(timer);
      removeAbortListener();
      input.signal?.removeEventListener('abort', abortFromParent);
    }
  }));
  return { checkedAt: checkedAt.toISOString(), providers };
}
