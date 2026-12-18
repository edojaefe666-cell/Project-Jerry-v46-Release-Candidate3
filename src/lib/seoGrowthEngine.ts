export type SeoFindingSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export interface SeoPageEvidence {
  url: string;
  title?: string | null;
  metaDescription?: string | null;
  canonicalUrl?: string | null;
  robotsMeta?: string | null;
  language?: string | null;
  viewportMeta?: string | null;
  headings?: Array<{ level: number; text: string }>;
  images?: Array<{ src: string; alt?: string | null }>;
  internalLinkCount?: number;
  externalLinkCount?: number;
  wordCount?: number;
  structuredDataTypes?: string[];
  sitemapAdvertised?: boolean | null;
  robotsTxtChecked?: boolean;
  robotsTxtAllowsPage?: boolean | null;
  mobileUsable?: boolean | null;
  performanceScore?: number | null;
}

export interface SeoFinding {
  id: string;
  severity: SeoFindingSeverity;
  title: string;
  evidence: string;
  recommendation: string;
  scoreImpact: number;
}

export interface SeoPageAudit {
  url: string;
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  findings: SeoFinding[];
  evidenceCoverage: number;
  summary: string;
  limitations: string[];
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const clean = (value?: string | null) => (value ?? '').trim();
const hasDirective = (value: string, directive: string) =>
  new RegExp('(?:^|[,\\s])' + directive + '(?:$|[,\\s])', 'i').test(value);

function addFinding(
  findings: SeoFinding[],
  id: string,
  severity: SeoFindingSeverity,
  title: string,
  evidence: string,
  recommendation: string,
  scoreImpact: number,
) {
  findings.push({ id, severity, title, evidence, recommendation, scoreImpact });
}

/**
 * Audits only supplied page evidence. It does not fetch a URL, crawl a site,
 * query search engines, or infer that an unprovided signal passed.
 */
export function auditSeoPage(input: SeoPageEvidence): SeoPageAudit {
  const findings: SeoFinding[] = [];
  const title = clean(input.title);
  const description = clean(input.metaDescription);
  const canonical = clean(input.canonicalUrl);
  const robots = clean(input.robotsMeta).toLowerCase();
  const headings = input.headings ?? [];
  const h1s = headings.filter(item => item.level === 1 && clean(item.text));
  const supplied = [
    input.title, input.metaDescription, input.canonicalUrl, input.robotsMeta,
    input.language, input.viewportMeta, input.headings, input.images,
    input.internalLinkCount, input.wordCount, input.structuredDataTypes,
    input.robotsTxtChecked, input.mobileUsable, input.performanceScore,
  ];
  const evidenceCoverage = Math.round(supplied.filter(value => value !== undefined && value !== null).length / supplied.length * 100);

  if (!title) {
    addFinding(findings, 'missing-title', 'high', 'Page title is missing', 'No title text was supplied.', 'Add a unique, descriptive title that accurately represents the page.', 14);
  } else {
    if (title.length < 20) addFinding(findings, 'short-title', 'low', 'Title may be too short', title.length + ' characters supplied.', 'Consider a more descriptive title if it improves clarity for the page topic.', 3);
    if (title.length > 60) addFinding(findings, 'long-title', 'low', 'Title may be truncated in some search displays', title.length + ' characters supplied.', 'Edit for concise clarity; treat character length as a guideline, not a ranking rule.', 2);
  }

  if (!description) {
    addFinding(findings, 'missing-description', 'medium', 'Meta description is missing', 'No meta description was supplied.', 'Write a distinct, accurate summary that helps searchers understand the page.', 7);
  } else if (description.length < 70 || description.length > 170) {
    addFinding(findings, 'description-length', 'low', 'Meta description length deserves review', description.length + ' characters supplied.', 'Review for useful, natural wording; avoid treating a fixed character range as a ranking guarantee.', 2);
  }

  if (!canonical) {
    addFinding(findings, 'missing-canonical', 'medium', 'Canonical URL was not supplied', 'No canonical link value was provided.', 'Verify whether the page needs a self-referencing or preferred canonical URL.', 5);
  } else {
    try {
      const pageUrl = new URL(input.url);
      const canonicalUrl = new URL(canonical, pageUrl);
      if (!['http:', 'https:'].includes(canonicalUrl.protocol)) throw new Error('unsupported protocol');
    } catch {
      addFinding(findings, 'invalid-canonical', 'high', 'Canonical URL is invalid', canonical, 'Use a valid absolute or page-relative HTTP(S) canonical URL and verify the intended preferred page.', 10);
    }
  }

  if (robots && (hasDirective(robots, 'noindex') || hasDirective(robots, 'none'))) {
    addFinding(findings, 'noindex-directive', 'critical', 'Page contains a noindex directive', robots, 'Confirm this is intentional. Remove the directive only if the owner wants this page eligible for indexing.', 25);
  }

  if (input.robotsTxtChecked === true && input.robotsTxtAllowsPage === false) {
    addFinding(findings, 'robots-blocked', 'critical', 'Robots.txt evidence says crawling is blocked', 'The supplied robots.txt check reports this page is disallowed.', 'Review the relevant robots.txt rule before expecting search crawlers to fetch the page.', 20);
  } else if (input.robotsTxtChecked !== true) {
    addFinding(findings, 'robots-unverified', 'info', 'Robots.txt status is unverified', 'No completed robots.txt check was supplied.', 'Check the live robots.txt file and the rules that apply to this URL.', 0);
  }

  if (h1s.length === 0) {
    addFinding(findings, 'missing-h1', 'medium', 'No descriptive H1 was supplied', 'No non-empty level-one heading was found in the supplied heading evidence.', 'Add a clear main heading that describes the page content.', 6);
  } else if (h1s.length > 1) {
    addFinding(findings, 'multiple-h1', 'low', 'Multiple H1 headings found', h1s.length + ' non-empty H1 headings supplied.', 'Review heading structure so the page has a clear primary heading; multiple H1s are not automatically a search penalty.', 2);
  }

  if (!clean(input.language)) addFinding(findings, 'missing-language', 'low', 'Document language is unverified', 'No document language value was supplied.', 'Set the correct HTML lang attribute to improve accessibility and language interpretation.', 2);
  if (!clean(input.viewportMeta)) addFinding(findings, 'missing-viewport', 'medium', 'Mobile viewport metadata is missing', 'No viewport meta value was supplied.', 'Add a responsive viewport declaration and test the page on real mobile screen sizes.', 6);
  if (input.mobileUsable === false) addFinding(findings, 'mobile-usability', 'high', 'Mobile usability check failed', 'The supplied mobile check reports a usability problem.', 'Fix the reported mobile layout or interaction issue and retest on representative devices.', 10);

  const images = input.images;
  if (images) {
    const missingAlt = images.filter(image => !clean(image.alt)).length;
    if (missingAlt > 0) addFinding(findings, 'image-alt-missing', 'medium', 'Images are missing alternative text', missingAlt + ' of ' + images.length + ' supplied images have no alt text.', 'Add meaningful alt text to informative images; use empty alt text for purely decorative images.', 5);
  }

  if (input.internalLinkCount === 0) addFinding(findings, 'no-internal-links', 'medium', 'No internal links were supplied', 'The evidence reports zero internal links.', 'Add relevant contextual links to useful related pages where they help visitors navigate.', 5);
  if (input.wordCount !== undefined && input.wordCount < 100) {
    addFinding(findings, 'very-short-content', 'low', 'Page content may be very brief', input.wordCount + ' words reported.', 'Check whether the page fully answers its intended search need; do not add filler just to reach a word count.', 2);
  }
  if (input.sitemapAdvertised === false) addFinding(findings, 'sitemap-not-advertised', 'low', 'Sitemap was not advertised in supplied evidence', 'The audit evidence says no sitemap reference was found.', 'Check whether a current XML sitemap exists and is discoverable; a sitemap is not mandatory for every small site.', 2);
  if (input.performanceScore !== undefined && input.performanceScore !== null && (input.performanceScore < 0 || input.performanceScore > 100)) {
    addFinding(findings, 'invalid-performance-score', 'info', 'Performance score is outside the expected range', String(input.performanceScore), 'Supply a measured performance score from 0 to 100 or omit this field.', 0);
  } else if (input.performanceScore !== undefined && input.performanceScore !== null && input.performanceScore < 50) {
    addFinding(findings, 'poor-performance-evidence', 'high', 'Performance evidence indicates a slow page', 'Supplied performance score: ' + input.performanceScore + '/100.', 'Inspect field and lab metrics, especially Core Web Vitals, and prioritize the largest user-visible bottlenecks.', 8);
  }

  const penalty = findings.reduce((total, finding) => total + finding.scoreImpact, 0);
  const score = clamp(100 - penalty, 0, 100);
  const grade = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 60 ? 'D' : 'F';
  const severityCount = findings.filter(item => item.severity === 'critical' || item.severity === 'high').length;
  const limitations = [
    'This is an evidence-based page audit, not a live crawl or Google Search Console report.',
    'A score is a prioritization aid, not a Google ranking factor or a prediction of ranking position.',
    'Search intent, content usefulness, backlinks, indexing state, Core Web Vitals field data and site-wide architecture need separate evidence.',
  ];
  return {
    url: input.url,
    score,
    grade,
    findings,
    evidenceCoverage,
    summary: severityCount
      ? severityCount + ' critical or high-priority issue(s) need review; evidence coverage is ' + evidenceCoverage + '%.'
      : 'No critical or high-priority issue was identified in the supplied evidence; evidence coverage is ' + evidenceCoverage + '%.',
    limitations,
  };
}
