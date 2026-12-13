/**
 * Server-owned publisher identity metadata.
 *
 * Keep this registry empty until each entry is reviewed against authoritative
 * publisher ownership or syndication documentation. Never populate it from
 * model output, search snippets, or user-submitted annotations.
 */
export interface ResearchPublisherRegistryEntry {
  publisherId: string;
  primaryHost: string;
  aliases: readonly string[];
  /** Shared wire-service / syndication family; entries in one family are not independent. */
  syndicationGroupId?: string;
  verificationReference: string;
  verifiedAt: string;
}

export interface ResearchPublisherIdentity {
  publisherId: string;
  syndicationGroupId: string | null;
  registryVerified: true;
}

export const DEFAULT_RESEARCH_PUBLISHER_REGISTRY: readonly ResearchPublisherRegistryEntry[] = [];

function normalizeHost(value: string): string | null {
  try {
    const parsed = new URL(value.includes('://') ? value : `https://${value}`);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
    if (!host || host.length > 253 || !host.includes('.')) return null;
    return host;
  } catch {
    return null;
  }
}

function validateRegistry(registry: readonly ResearchPublisherRegistryEntry[]): Map<string, ResearchPublisherIdentity> {
  if (!Array.isArray(registry) || registry.length > 500) throw new Error('Publisher registry must contain at most 500 entries.');
  const hosts = new Map<string, ResearchPublisherIdentity>();
  const publisherIds = new Set<string>();
  for (const [index, entry] of registry.entries()) {
    let verificationUrl: URL | null = null;
    try { verificationUrl = new URL(entry?.verificationReference ?? ''); } catch { verificationUrl = null; }
    const verifiedAt = typeof entry?.verifiedAt === 'string' ? new Date(entry.verifiedAt) : null;
    if (!entry || typeof entry.publisherId !== 'string' || !/^[a-z0-9][a-z0-9._-]{1,99}$/i.test(entry.publisherId) ||
        typeof entry.primaryHost !== 'string' || !Array.isArray(entry.aliases) || entry.aliases.length > 50 ||
        !verificationUrl || verificationUrl.protocol !== 'https:' || verificationUrl.username || verificationUrl.password ||
        !verifiedAt || Number.isNaN(verifiedAt.getTime()) || verifiedAt.getTime() > Date.now() ||
        (entry.syndicationGroupId !== undefined && (typeof entry.syndicationGroupId !== 'string' || !/^[a-z0-9][a-z0-9._-]{1,99}$/i.test(entry.syndicationGroupId)))) {
      throw new Error(`Publisher registry entry ${index + 1} is malformed.`);
    }
    if (publisherIds.has(entry.publisherId)) throw new Error('Publisher registry contains a duplicate publisher ID.');
    publisherIds.add(entry.publisherId);
    const identity: ResearchPublisherIdentity = {
      publisherId: entry.publisherId,
      syndicationGroupId: entry.syndicationGroupId ?? null,
      registryVerified: true,
    };
    for (const rawHost of [entry.primaryHost, ...entry.aliases]) {
      const host = normalizeHost(rawHost);
      if (!host || hosts.has(host)) throw new Error('Publisher registry contains an invalid or duplicate host alias.');
      hosts.set(host, identity);
    }
  }
  return hosts;
}

/** Exact-host lookup only; unknown hosts remain explicitly unverified. */
export function resolveResearchPublisherIdentity(
  sourceUrl: string,
  registry: readonly ResearchPublisherRegistryEntry[] = DEFAULT_RESEARCH_PUBLISHER_REGISTRY,
): ResearchPublisherIdentity | null {
  const host = normalizeHost(sourceUrl);
  if (!host) return null;
  return validateRegistry(registry).get(host) ?? null;
}
