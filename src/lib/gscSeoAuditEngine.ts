export type GscSeoIssueSeverity = 'critical' | 'high' | 'medium' | 'low';

export interface GscSeoPageSnapshot {
  url: string;
  fetchedAt: string;
  statusCode: number;
  title?: string | null;
  metaDescription?: string | null;
  canonicalUrl?: string | null;
  robotsIndexable: boolean;
  mobileFriendly: boolean;
  lcpMs?: number;
  cls?: number;
  inpMs?: number;
  h1Count: number;
  h2Count: number;
  wordCount: number;
  internalLinks: number;
  structuredDataTypes: readonly string[];
}

export interface GscSeoIssue {
  code: string;
  severity: GscSeoIssueSeverity;
  pointsLost: number;
  message: string;
  recommendation: string;
}

export interface GscSeoAudit {
  url: string;
  auditedAt: string;
  score: number;
  issues: readonly GscSeoIssue[];
  executionAuthorized: false;
  disclaimer: string;
}

const PENALTIES: Record<GscSeoIssueSeverity, number> = {
  critical: 25,
  high: 12,
  medium: 6,
  low: 2
};

function requireHttpsUrl(value: string, field: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${field} must be a valid URL.`);
  }
  if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) {
    throw new Error(`${field} must be a credential-free HTTPS URL.`);
  }
  return parsed;
}

/**
 * Conservative target policy for a future crawler. This rejects obvious local targets,
 * but is not sufficient by itself to prevent DNS rebinding or private-address resolution.
 * A network adapter must resolve and pin public IPs, re-check every redirect, and enforce
 * response-size and timeout limits before any HTTP request is permitted.
 */
export function validateGscSeoCrawlTarget(value: string): URL {
  const parsed = requireHttpsUrl(value, 'Crawl target');
  const rawHostname = parsed.hostname.toLowerCase();
  const hostname = rawHostname.endsWith('.') ? rawHostname.slice(0, -1) : rawHostname;
  const labels = hostname.split('.');
  const isIpv4Literal = labels.length === 4 && labels.every(label =>
    label.length > 0 && [...label].every(character => character >= '0' && character <= '9')
  );
  const blockedSuffixes = ['.localhost', '.local', '.internal', '.test', '.invalid'];
  if (parsed.port && parsed.port !== '443') {
    throw new Error('Crawl targets may use HTTPS port 443 only.');
  }
  if (!hostname.includes('.') || hostname === 'localhost' ||
      blockedSuffixes.some(suffix => hostname.endsWith(suffix)) ||
      hostname.startsWith('[') || isIpv4Literal) {
    throw new Error('Crawl target must use a public DNS hostname, not a local or IP-literal address.');
  }
  parsed.hash = '';
  return parsed;
}

function validCount(value: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= 0 && value <= max;
}

export function validateGscSeoPageSnapshot(snapshot: GscSeoPageSnapshot, now = Date.now()): void {
  if (!snapshot || typeof snapshot !== 'object') throw new Error('A page snapshot is required.');
  requireHttpsUrl(snapshot.url, 'Page URL');
  const fetchedAt = Date.parse(snapshot.fetchedAt);
  if (!Number.isFinite(fetchedAt) || fetchedAt > now) throw new Error('Snapshot timestamp is invalid or in the future.');
  if (!Number.isInteger(snapshot.statusCode) || snapshot.statusCode < 100 || snapshot.statusCode > 599) {
    throw new Error('HTTP status code must be an integer between 100 and 599.');
  }
  if (snapshot.title !== undefined && snapshot.title !== null &&
      (typeof snapshot.title !== 'string' || snapshot.title.length > 300)) {
    throw new Error('Page title must be text of at most 300 characters.');
  }
  if (snapshot.metaDescription !== undefined && snapshot.metaDescription !== null &&
      (typeof snapshot.metaDescription !== 'string' || snapshot.metaDescription.length > 500)) {
    throw new Error('Meta description must be text of at most 500 characters.');
  }
  if (snapshot.canonicalUrl !== undefined && snapshot.canonicalUrl !== null) {
    requireHttpsUrl(snapshot.canonicalUrl, 'Canonical URL');
  }
  if (typeof snapshot.robotsIndexable !== 'boolean' || typeof snapshot.mobileFriendly !== 'boolean') {
    throw new Error('Indexability and mobile-friendly flags must be boolean.');
  }
  for (const [name, value, max] of [
    ['LCP', snapshot.lcpMs, 120000],
    ['INP', snapshot.inpMs, 120000],
    ['CLS', snapshot.cls, 10]
  ] as const) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > max)) {
      throw new Error(`${name} metric is outside the accepted range.`);
    }
  }
  if (!validCount(snapshot.h1Count, 100) || !validCount(snapshot.h2Count, 1000) ||
      !validCount(snapshot.wordCount, 100000) || !validCount(snapshot.internalLinks, 10000)) {
    throw new Error('Heading, word and link counts must be bounded non-negative integers.');
  }
  if (!Array.isArray(snapshot.structuredDataTypes) || snapshot.structuredDataTypes.length > 100 ||
      snapshot.structuredDataTypes.some(value => typeof value !== 'string' || !value.trim() || value.length > 100)) {
    throw new Error('Structured data types must be a bounded list of non-empty labels.');
  }
  if (!Number.isFinite(now)) throw new Error('Audit time must be valid.');
}

/**
 * Deterministic on-page diagnostic. It is not a Google ranking predictor and does not
 * crawl the network, change a page, publish content or authorize external actions.
 */
export function auditGscSeoPage(
  snapshot: GscSeoPageSnapshot,
  now = Date.now()
): GscSeoAudit {
  validateGscSeoPageSnapshot(snapshot, now);
  const issues: GscSeoIssue[] = [];
  const add = (
    code: string,
    severity: GscSeoIssueSeverity,
    message: string,
    recommendation: string
  ) => issues.push({ code, severity, pointsLost: PENALTIES[severity], message, recommendation });

  if (snapshot.statusCode !== 200) {
    add('http_status', 'critical', `Page returned HTTP ${snapshot.statusCode}.`,
      'Restore a successful response or provide a relevant redirect for the intended page.');
  }
  if (!snapshot.robotsIndexable) {
    add('not_indexable', 'critical', 'The page is marked as non-indexable.',
      'Review robots directives and indexing intent before requesting indexing.');
  }
  const snapshotAgeHours = Math.max(0, (now - Date.parse(snapshot.fetchedAt)) / 3_600_000);
  if (snapshotAgeHours > 24 * 7) {
    add('stale_snapshot', 'medium', `The page snapshot is ${Math.floor(snapshotAgeHours / 24)} days old.`,
      'Refresh the page crawl and performance measurements before prioritizing changes; this audit may no longer reflect the live page.');
  }
  if (snapshot.canonicalUrl && new URL(snapshot.canonicalUrl).origin !== new URL(snapshot.url).origin) {
    add('cross_origin_canonical', 'medium', 'The canonical URL points to a different origin.',
      'Verify that cross-domain canonicalization is intentional and that the destination is the preferred equivalent page.');
  }
  const title = snapshot.title?.trim() ?? '';
  if (!title) add('missing_title', 'high', 'The page has no title tag.',
    'Write a unique, descriptive title that clearly matches the page intent.');
  else if (title.length < 30 || title.length > 60) {
    add('title_length', 'medium', `The title is ${title.length} characters; review its display length.`,
      'Rewrite the title concisely and keep the main topic prominent.');
  }
  const description = snapshot.metaDescription?.trim() ?? '';
  if (!description) add('missing_meta_description', 'medium', 'The page has no meta description.',
    'Add a useful, unique summary that accurately describes the page.');
  else if (description.length < 70 || description.length > 160) {
    add('meta_description_length', 'low', `The meta description is ${description.length} characters.`,
      'Refine the summary so it is concise, specific and useful in search snippets.');
  }
  if (!snapshot.canonicalUrl) add('missing_canonical', 'medium', 'No canonical URL was supplied in the page snapshot.',
    'Confirm the preferred URL and add a self-referencing canonical where appropriate.');
  if (!snapshot.mobileFriendly) add('not_mobile_friendly', 'high', 'The page is not marked mobile-friendly.',
    'Fix viewport, layout and interaction issues on narrow screens.');
  if (snapshot.h1Count === 0) add('missing_h1', 'medium', 'The page has no H1 heading.',
    'Add one clear primary heading that describes the page topic.');
  else if (snapshot.h1Count > 1) add('multiple_h1', 'low', 'The page has multiple H1 headings.',
    'Check heading hierarchy and use a clear primary heading.');
  if (snapshot.wordCount < 300) add('thin_content', 'medium', 'The snapshot reports fewer than 300 words.',
    'Check whether the page fully answers its search intent; add useful content only where it helps visitors.');
  if (snapshot.internalLinks < 3) add('few_internal_links', 'low', 'The page has fewer than three internal links.',
    'Add relevant links to related pages where they improve navigation and discovery.');
  if (snapshot.structuredDataTypes.length === 0) add('no_structured_data', 'low', 'No structured data types were detected.',
    'Assess whether eligible schema markup would accurately describe this page; never add misleading markup.');
  if (snapshot.lcpMs !== undefined && snapshot.lcpMs > 2500) {
    add('slow_lcp', 'high', `Largest Contentful Paint is ${Math.round(snapshot.lcpMs)} ms.`,
      'Optimize the main content element, image delivery, server response and render-blocking resources.');
  }
  if (snapshot.cls !== undefined && snapshot.cls > 0.1) {
    add('high_cls', 'medium', `Cumulative Layout Shift is ${snapshot.cls.toFixed(3)}.`,
      'Reserve space for images, embeds and late-loading interface elements.');
  }
  if (snapshot.inpMs !== undefined && snapshot.inpMs > 200) {
    add('slow_inp', 'high', `Interaction to Next Paint is ${Math.round(snapshot.inpMs)} ms.`,
      'Reduce long main-thread tasks and improve interaction responsiveness.');
  }

  const score = Math.max(0, 100 - issues.reduce((total, issue) => total + issue.pointsLost, 0));
  const order: Record<GscSeoIssueSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  issues.sort((a, b) => order[a.severity] - order[b.severity] || a.code.localeCompare(b.code));
  return {
    url: snapshot.url,
    auditedAt: new Date(now).toISOString(),
    score,
    issues,
    executionAuthorized: false,
    disclaimer: 'Diagnostic prioritization only. This score is not a Google ranking prediction or a guarantee of search visibility.'
  };
}
