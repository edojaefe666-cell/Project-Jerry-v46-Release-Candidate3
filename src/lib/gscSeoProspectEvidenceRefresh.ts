import { createHash } from 'node:crypto';
import { validateGscSeoCrawlTarget } from './gscSeoAuditEngine.ts';
import {
  crawlGscSeoPageWithOwnerAuthorization,
  type GscSeoAuthorizedCrawlInput
} from './gscSeoCrawlAuthorization.ts';
import type { PostgresGscProspectRepository, GscProspectRecord } from '../db/gscProspectRepository.ts';

export interface GscSeoProspectEvidenceRefreshResult {
  prospect: GscProspectRecord;
  requestedUrl: string;
  retrievedUrl: string;
  observedAt: string;
  httpStatus: 200;
  bytesReceived: number;
  contentSha256: string;
  extractedSummary: string;
  redirectsFollowed: number;
}

/** Extracts a small, deterministic evidence summary; it never executes page scripts or interprets page instructions. */
export function summarizeGscSeoHtml(html: string): string {
  if (typeof html !== 'string' || html.length > 1_048_576) {
    throw new Error('Retrieved HTML is missing or exceeds the evidence extraction limit.');
  }
  const withoutActiveContent = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<(?:br|hr)\b[^>]*>/gi, ' ')
    .replace(/<[^>]{0,2048}>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d{1,6});/g, (_match, digits: string) => {
      const code = Number(digits);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code) : ' ';
    })
    .replace(/&#x([0-9a-f]{1,6});/gi, (_match, digits: string) => {
      const code = Number.parseInt(digits, 16);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
  if (withoutActiveContent.length < 12) {
    throw new Error('Retrieved page did not contain enough readable text for prospect evidence.');
  }
  return withoutActiveContent.slice(0, 1800);
}

/**
 * Owner-authorized public-page refresh for an existing researched prospect.
 * Approval is consumed by the authorization wrapper; persistence remains owner-scoped,
 * stage-preserving and audited by the existing prospect repository.
 */
export async function refreshGscProspectFromApprovedPublicPage(
  input: Omit<GscSeoAuthorizedCrawlInput, 'url'> & {
    url: string;
    prospectId: string;
    repository: PostgresGscProspectRepository;
  }
): Promise<GscSeoProspectEvidenceRefreshResult> {
  const requestedUrl = validateGscSeoCrawlTarget(input.url).href;
  const existing = await input.repository.get(input.prospectId);
  if (!existing) throw new Error('Only an existing researched prospect in the configured owner account can be refreshed.');
  if (existing.suppressed) throw new Error('Suppressed prospects cannot be refreshed.');
  if (existing.sourceType !== 'public_web' || existing.sourceReference !== requestedUrl) {
    throw new Error('The prospect source must exactly match the owner-approved public URL.');
  }

  const crawl = await crawlGscSeoPageWithOwnerAuthorization({ ...input, url: requestedUrl });
  const summary = summarizeGscSeoHtml(crawl.html);
  const contentSha256 = createHash('sha256').update(crawl.html, 'utf8').digest('hex');
  const observedAt = new Date(input.now?.() ?? Date.now()).toISOString();
  const evidenceSummary = `Verified HTTP 200 public-page retrieval; ${crawl.bytesReceived} bytes; SHA-256 ${contentSha256}. Extracted page text: ${summary}`;
  const persistenceStop = await input.emergencyStop.acquire(input.configuredOwnerUid);
  try {
    if (!persistenceStop || persistenceStop.engaged || persistenceStop.signal.aborted) {
      throw new Error('Jerry emergency stop was activated before evidence persistence.');
    }
    const prospect = await input.repository.refreshResearchEvidence(input.prospectId, {
      sourceType: 'public_web',
      sourceReference: requestedUrl,
      sourceObservedAt: observedAt,
      evidenceSummary,
      confidenceScore: existing.confidenceScore
    });
    return {
      prospect,
      requestedUrl,
      retrievedUrl: crawl.url,
      observedAt,
      httpStatus: 200,
      bytesReceived: crawl.bytesReceived,
      contentSha256,
      extractedSummary: summary,
      redirectsFollowed: crawl.redirectsFollowed
    };
  } finally {
    await persistenceStop?.release?.();
  };
}
