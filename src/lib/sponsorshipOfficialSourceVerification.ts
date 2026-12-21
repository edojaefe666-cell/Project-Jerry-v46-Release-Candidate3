import { createHash } from 'node:crypto';
import { fetchPrimarySource, type PinnedSourceTransport } from './primarySourceFetch.ts';
import { extractSponsorshipClaimCandidates, type SponsorshipClaimEvidenceBundle } from './sponsorshipClaimEvidence.ts';

export interface SponsorshipOfficialSourceEvidence {
  status: 'domain_allowlisted_and_programme_text_matched' | 'domain_allowlisted_content_needs_review';
  requestedUrl: string;
  finalUrl: string;
  hostname: string;
  sponsorNameMatch: boolean;
  programmeNameMatch: boolean;
  pageTitle: string | null;
  contentType: string;
  fetchedAt: string;
  contentSha256: string;
  redirects: number;
  trustBoundary: 'owner_configured_domain_allowlist_and_tls_page_capture';
  claimVerification: 'not_performed';
  eligibilityVerified: false;
  feesVerified: false;
  awardVerified: false;
  claimEvidence: SponsorshipClaimEvidenceBundle;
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
    return host === domain || host.endsWith(`.${domain}`);
  });
}
function plainText(body: string): string {
  return body
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
function extractTitle(body: string): string | null {
  const match = body.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return null;
  return match[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300) || null;
}

/**
 * Captures an official-domain page only when its host matches the owner's explicit
 * domain allowlist. TLS/page capture is evidence of page retrieval, not proof of
 * eligibility, funding terms, programme ownership or any claim on the page.
 */
export async function verifySponsorshipOfficialSource(input: {
  url: string;
  sponsorName: string;
  programmeName: string;
  approvedDomains: string[];
  transport?: PinnedSourceTransport;
  resolve?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
  now?: () => Date;
}): Promise<SponsorshipOfficialSourceEvidence> {
  if (!input.approvedDomains.length) throw new Error('No owner-approved official sponsor domains are configured.');
  const requested = new URL(input.url);
  const hostname = requested.hostname.toLowerCase();
  if (!hostIsAllowed(hostname, input.approvedDomains)) throw new Error('Source hostname is not in the owner-approved official sponsor domain allowlist.');
  if (!input.sponsorName.trim() || !input.programmeName.trim()) throw new Error('Sponsor and programme names are required for source matching.');
  const document = await fetchPrimarySource({
    url: input.url,
    transport: input.transport,
    resolve: input.resolve,
    timeoutMs: 8_000,
    maxBytes: 256_000,
    maxRedirects: 2,
  });
  const finalHost = new URL(document.finalUrl).hostname.toLowerCase();
  if (!hostIsAllowed(finalHost, input.approvedDomains)) throw new Error('Redirect left the owner-approved official sponsor domain allowlist.');
  const text = plainText(document.body);
  const sponsorNameMatch = text.includes(input.sponsorName.trim().toLowerCase());
  const programmeNameMatch = text.includes(input.programmeName.trim().toLowerCase());
  return {
    status: sponsorNameMatch && programmeNameMatch
      ? 'domain_allowlisted_and_programme_text_matched'
      : 'domain_allowlisted_content_needs_review',
    requestedUrl: requested.toString(),
    finalUrl: document.finalUrl,
    hostname: finalHost,
    sponsorNameMatch,
    programmeNameMatch,
    pageTitle: extractTitle(document.body),
    contentType: document.contentType,
    fetchedAt: input.now?.().toISOString() ?? document.fetchedAt,
    contentSha256: createHash('sha256').update(document.body, 'utf8').digest('hex'),
    redirects: document.redirects,
    trustBoundary: 'owner_configured_domain_allowlist_and_tls_page_capture',
    claimVerification: 'not_performed',
    eligibilityVerified: false,
    feesVerified: false,
    awardVerified: false,
    claimEvidence: extractSponsorshipClaimCandidates({
      sourceUrl: document.finalUrl,
      fetchedAt: input.now?.().toISOString() ?? document.fetchedAt,
      sourceBody: document.body,
    }),
  };
}
