import type { SeoPageEvidence } from './seoGrowthEngine';

export type SeoEvidenceValidation =
  | { ok: true; evidence: SeoPageEvidence }
  | { ok: false; error: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const boundedString = (value: unknown, max: number, optional = true): value is string | null | undefined =>
  value === undefined || value === null
    ? optional
    : typeof value === 'string' && value.length <= max;

const boundedCount = (value: unknown, max: number): value is number | undefined =>
  value === undefined || (Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= max);

/** Validates bounded, caller-supplied evidence only. This module never fetches the supplied URL. */
export function validateSeoPageEvidence(value: unknown): SeoEvidenceValidation {
  if (!isRecord(value)) return { ok: false, error: 'SEO evidence must be a JSON object.' };
  const allowed = new Set([
    'url', 'title', 'metaDescription', 'canonicalUrl', 'robotsMeta', 'language',
    'viewportMeta', 'headings', 'images', 'internalLinkCount', 'externalLinkCount',
    'wordCount', 'structuredDataTypes', 'sitemapAdvertised', 'robotsTxtChecked',
    'robotsTxtAllowsPage', 'mobileUsable', 'performanceScore',
  ]);
  if (Object.keys(value).some(key => !allowed.has(key))) {
    return { ok: false, error: 'SEO evidence contains unsupported fields.' };
  }
  if (typeof value.url !== 'string' || value.url.length > 2048) {
    return { ok: false, error: 'A page URL of at most 2048 characters is required.' };
  }
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(value.url);
  } catch {
    return { ok: false, error: 'Page URL must be a valid HTTP(S) URL.' };
  }
  if (!['http:', 'https:'].includes(parsedUrl.protocol) || parsedUrl.username || parsedUrl.password) {
    return { ok: false, error: 'Page URL must be a valid HTTP(S) URL without embedded credentials.' };
  }

  const stringLimits: Array<[string, number]> = [
    ['title', 300], ['metaDescription', 1000], ['canonicalUrl', 2048],
    ['robotsMeta', 1000], ['language', 32], ['viewportMeta', 200],
  ];
  for (const [key, max] of stringLimits) {
    if (!boundedString(value[key], max)) return { ok: false, error: key + ' is invalid or exceeds its length limit.' };
  }
  for (const key of ['sitemapAdvertised', 'robotsTxtChecked', 'robotsTxtAllowsPage', 'mobileUsable']) {
    if (value[key] !== undefined && value[key] !== null && typeof value[key] !== 'boolean') {
      return { ok: false, error: key + ' must be a boolean.' };
    }
  }
  for (const [key, max] of [['internalLinkCount', 10000], ['externalLinkCount', 10000], ['wordCount', 10000000]] as const) {
    if (!boundedCount(value[key], max)) return { ok: false, error: key + ' must be a bounded non-negative integer.' };
  }
  if (value.performanceScore !== undefined && value.performanceScore !== null &&
      (typeof value.performanceScore !== 'number' || !Number.isFinite(value.performanceScore) ||
       value.performanceScore < 0 || value.performanceScore > 100)) {
    return { ok: false, error: 'performanceScore must be a number from 0 to 100.' };
  }
  if (value.headings !== undefined) {
    if (!Array.isArray(value.headings) || value.headings.length > 100 ||
        value.headings.some(item => !isRecord(item) ||
          !Number.isInteger(item.level) || Number(item.level) < 1 || Number(item.level) > 6 ||
          typeof item.text !== 'string' || item.text.length > 500)) {
      return { ok: false, error: 'headings must contain at most 100 bounded heading records.' };
    }
  }
  if (value.images !== undefined) {
    if (!Array.isArray(value.images) || value.images.length > 100 ||
        value.images.some(item => !isRecord(item) ||
          typeof item.src !== 'string' || item.src.length > 2048 ||
          !boundedString(item.alt, 1000))) {
      return { ok: false, error: 'images must contain at most 100 bounded image records.' };
    }
  }
  if (value.structuredDataTypes !== undefined) {
    if (!Array.isArray(value.structuredDataTypes) || value.structuredDataTypes.length > 30 ||
        value.structuredDataTypes.some(item => typeof item !== 'string' || item.length > 100)) {
      return { ok: false, error: 'structuredDataTypes must contain at most 30 short strings.' };
    }
  }

  return { ok: true, evidence: value as unknown as SeoPageEvidence };
}
