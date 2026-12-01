import type { GscResearchSource, GscSourceKind } from './gscResearchSourceRegistry.ts';

export interface GscConnectorDefinition {
  id: string;
  publisher: string;
  kind: GscResearchSourceKind;
  allowedHosts: readonly string[];
  /** Provider-specific retrieval is injected; this module never performs network I/O. */
  retrieve: (request: GscConnectorRequest) => Promise<readonly GscConnectorDocument[]>;
}

export interface GscConnectorRequest {
  query: string;
  countryCodes: readonly string[];
  limit: number;
  since: string;
}

export interface GscConnectorDocument {
  id: string;
  url: string;
  title: string;
  summary: string;
  accessedAt: string;
  publishedAt?: string;
  countryCodes: readonly string[];
}

export interface GscNormalizedResearchItem {
  id: string;
  providerId: string;
  title: string;
  summary: string;
  url: string;
  countryCodes: readonly string[];
  source: GscResearchSource;
}

export interface GscConnectorFailure {
  providerId: string;
  reason: 'provider_error' | 'invalid_document' | 'host_not_allowed';
}

export interface GscConnectorScan {
  items: readonly GscNormalizedResearchItem[];
  failures: readonly GscConnectorFailure[];
  generatedAt: string;
}

const HOST_LABEL = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const ISO_COUNTRY = /^[A-Z]{2}$/;

function normalizeHost(value: string): string {
  return value.trim().toLowerCase().replace(/\.$/, '');
}

function validTimestamp(value: string): boolean {
  return Number.isFinite(Date.parse(value));
}

function validDocument(doc: GscConnectorDocument, now: number): boolean {
  return Boolean(doc && doc.id?.trim() && doc.title?.trim() && doc.summary?.trim() &&
    validTimestamp(doc.accessedAt) && Date.parse(doc.accessedAt) <= now &&
    (!doc.publishedAt || (validTimestamp(doc.publishedAt) &&
      Date.parse(doc.publishedAt) <= Date.parse(doc.accessedAt))) &&
    Array.isArray(doc.countryCodes) && doc.countryCodes.every(code => ISO_COUNTRY.test(code)));
}

function normalizeDocument(
  provider: GscConnectorDefinition,
  doc: GscConnectorDocument,
  now: number
): GscNormalizedResearchItem | GscConnectorFailure {
  if (!doc || typeof doc !== 'object') return { providerId: provider.id, reason: 'invalid_document' };
  let url: URL;
  try {
    url = new URL(doc.url);
  } catch {
    return { providerId: provider.id, reason: 'invalid_document' };
  }
  if (url.protocol !== 'https:' || url.username || url.password ||
      !HOST_LABEL.test(normalizeHost(url.hostname))) {
    return { providerId: provider.id, reason: 'invalid_document' };
  }
  const host = normalizeHost(url.hostname);
  const allowed = provider.allowedHosts.some(entry => {
    const candidate = normalizeHost(entry);
    return HOST_LABEL.test(candidate) && (host === candidate || host.endsWith('.' + candidate));
  });
  if (!allowed) return { providerId: provider.id, reason: 'host_not_allowed' };
  if (!validDocument(doc, now)) return { providerId: provider.id, reason: 'invalid_document' };

  const source: GscResearchSource = {
    id: `${provider.id}:${doc.id}`,
    url: url.toString(),
    publisher: provider.publisher,
    kind: provider.kind,
    accessedAt: doc.accessedAt,
    ...(doc.publishedAt ? { publishedAt: doc.publishedAt } : {}),
    review: 'unreviewed'
  };
  return {
    id: source.id,
    providerId: provider.id,
    title: doc.title.trim(),
    summary: doc.summary.trim(),
    url: source.url,
    countryCodes: [...new Set(doc.countryCodes)],
    source
  };
}

/**
 * Calls registered provider adapters concurrently and isolates provider failures.
 * Retrieval implementations must enforce their own timeout, rate limit and terms of use.
 * Results remain unreviewed provenance records and never authorize a campaign.
 */
export async function scanGscResearchConnectors(
  providers: readonly GscConnectorDefinition[],
  request: GscConnectorRequest,
  now = Date.now()
): Promise<GscConnectorScan> {
  if (!Number.isFinite(now)) throw new Error('A valid scan timestamp is required.');
  if (!request.query.trim() || !validTimestamp(request.since) ||
      Date.parse(request.since) > now ||
      !Number.isInteger(request.limit) || request.limit < 1 || request.limit > 100 ||
      request.countryCodes.some(code => !ISO_COUNTRY.test(code))) {
    throw new Error('Invalid global research request.');
  }
  const ids = new Set<string>();
  for (const provider of providers) {
    if (!provider.id?.trim() || ids.has(provider.id) || !provider.publisher?.trim() ||
        !Array.isArray(provider.allowedHosts) || provider.allowedHosts.length === 0 ||
        !provider.allowedHosts.every(host => HOST_LABEL.test(normalizeHost(host)))) {
      throw new Error('Connector definitions must have unique IDs, publishers and valid host allowlists.');
    }
    ids.add(provider.id);
  }

  const settled = await Promise.allSettled(providers.map(provider =>
    provider.retrieve(request).then(documents => ({ provider, documents }))
  ));
  const items: GscNormalizedResearchItem[] = [];
  const failures: GscConnectorFailure[] = [];
  settled.forEach((result, index) => {
    const provider = providers[index];
    if (result.status === 'rejected') {
      failures.push({ providerId: provider.id, reason: 'provider_error' });
      return;
    }
    for (const doc of result.value.documents.slice(0, request.limit)) {
      const normalized = normalizeDocument(provider, doc, now);
      if ('reason' in normalized) failures.push(normalized);
      else items.push(normalized);
    }
  });
  return { items, failures, generatedAt: new Date(now).toISOString() };
}
