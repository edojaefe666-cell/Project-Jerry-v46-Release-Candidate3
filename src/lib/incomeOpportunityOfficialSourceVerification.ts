import { createHash } from 'node:crypto';
import { fetchPrimarySource, type PinnedSourceTransport } from './primarySourceFetch.ts';
import { extractSponsorshipClaimCandidates } from './sponsorshipClaimEvidence.ts';

export interface IncomeOpportunityOfficialSourceCapture {
  status: 'allowlisted_source_and_listing_text_matched' | 'allowlisted_source_needs_review';
  requestedUrl: string;
  finalUrl: string;
  hostname: string;
  operatorNameMatch: boolean;
  listingTitleMatch: boolean;
  pageTitle: string | null;
  contentType: string;
  fetchedAt: string;
  contentSha256: string;
  redirects: number;
  trustBoundary: 'owner_configured_domain_allowlist_and_pinned_tls_capture';
  sourceTrust: 'unknown';
  claimVerification: 'not_performed';
  claims: ReturnType<typeof extractSponsorshipClaimCandidates>;
}

function normalizeDomain(value: string): string {
  const domain = value.trim().toLowerCase().replace(/^\.+|\.+$/g, '');
  if (!domain || domain.length > 253 || domain.includes('/') || domain.includes(':') || domain.includes('@')) {
    throw new Error('Official source allowlist contains an invalid domain.');
  }
  return domain;
}
function hostIsAllowed(host: string, domains: string[]): boolean {
  return domains.some(raw => {
    const domain = normalizeDomain(raw);
    return host === domain || host.endsWith('.' + domain);
  });
}
function pageText(body: string): string {
  return body.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&').replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}
function titleOf(body: string): string | null {
  const match = body.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return match?.[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300) || null;
}

/**
 * Captures a candidate listing using only an owner-configured domain allowlist
 * and the shared pinned HTTPS/SSRF-resistant transport. It never certifies claims,
 * operator identity, eligibility, compensation, payout, fees, or source trust.
 */
export async function captureIncomeOpportunityOfficialSource(input: {
  url: string;
  operatorName: string;
  listingTitle: string;
  approvedDomains: string[];
  transport?: PinnedSourceTransport;
  resolve?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
  now?: () => Date;
}): Promise<IncomeOpportunityOfficialSourceCapture> {
  if (!input.approvedDomains.length) throw new Error('No owner-approved official opportunity domains are configured.');
  const requested = new URL(input.url);
  if (requested.protocol !== 'https:' || requested.username || requested.password) {
    throw new Error('Official opportunity source must be HTTPS without embedded credentials.');
  }
  if (!hostIsAllowed(requested.hostname.toLowerCase(), input.approvedDomains)) {
    throw new Error('Source hostname is not in the owner-approved opportunity domain allowlist.');
  }
  if (!input.operatorName.trim() || !input.listingTitle.trim()) {
    throw new Error('Operator and listing names are required for source matching.');
  }
  const document = await fetchPrimarySource({
    url: input.url, transport: input.transport, resolve: input.resolve,
    validateRedirect: redirectUrl => {
      if (!hostIsAllowed(redirectUrl.hostname.toLowerCase(), input.approvedDomains)) {
        throw new Error('Redirect left the owner-approved opportunity domain allowlist.');
      }
    },
    timeoutMs: 8_000, maxBytes: 256_000, maxRedirects: 2,
  });
  const finalHost = new URL(document.finalUrl).hostname.toLowerCase();
  if (!hostIsAllowed(finalHost, input.approvedDomains)) {
    throw new Error('Redirect left the owner-approved opportunity domain allowlist.');
  }
  const text = pageText(document.body);
  const fetchedAt = input.now?.().toISOString() ?? document.fetchedAt;
  const operatorNameMatch = text.includes(input.operatorName.trim().toLowerCase());
  const listingTitleMatch = text.includes(input.listingTitle.trim().toLowerCase());
  const contentSha256 = createHash('sha256').update(document.body, 'utf8').digest('hex');
  return {
    status: operatorNameMatch && listingTitleMatch
      ? 'allowlisted_source_and_listing_text_matched' : 'allowlisted_source_needs_review',
    requestedUrl: requested.toString(),
    finalUrl: document.finalUrl,
    hostname: finalHost,
    operatorNameMatch,
    listingTitleMatch,
    pageTitle: titleOf(document.body),
    contentType: document.contentType,
    fetchedAt,
    contentSha256,
    redirects: document.redirects,
    trustBoundary: 'owner_configured_domain_allowlist_and_pinned_tls_capture',
    sourceTrust: 'unknown',
    claimVerification: 'not_performed',
    claims: extractSponsorshipClaimCandidates({
      sourceUrl: document.finalUrl, fetchedAt, sourceBody: document.body,
    }),
  };
}
