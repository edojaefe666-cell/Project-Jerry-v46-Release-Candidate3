export interface SeoClaimEvidenceInput {
  claim: string;
  sourceTitle: string;
  sourceUrl: string;
  publishedAt: string;
}
export interface SeoClaimEvidenceRecord extends SeoClaimEvidenceInput {
  verification: 'owner_supplied_unverified' | 'owner_attested';\n  verifiedBy?: string;\n  verifiedAt?: string;
}
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const bounded = (value: unknown, min: number, max: number): value is string =>
  typeof value === 'string' && value.trim().length >= min && value.length <= max;
function validHttpUrl(value: unknown): value is string {
  if (!bounded(value, 8, 500)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password;
  } catch { return false; }
}
function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
/** Validates provenance supplied by the owner. It does not fetch sources or verify claims. */
export function validateSeoClaimEvidence(value: unknown):
  | { ok: true; records: SeoClaimEvidenceRecord[] }
  | { ok: false; error: string } {
  if (!Array.isArray(value) || value.length > 30) {
    return { ok: false, error: 'Evidence must be an array containing at most 30 records.' };
  }
  const records: SeoClaimEvidenceRecord[] = [];
  for (const entry of value) {
    if (!isRecord(entry) ||
      Object.keys(entry).some(key => !['claim', 'sourceTitle', 'sourceUrl', 'publishedAt'].includes(key)) ||
      !bounded(entry.claim, 5, 500) ||
      !bounded(entry.sourceTitle, 2, 180) ||
      !validHttpUrl(entry.sourceUrl) ||
      !validDate(entry.publishedAt)) {
      return { ok: false, error: 'Each evidence record needs a bounded claim, source title, credential-free HTTP(S) URL and valid publication date.' };
    }
    records.push({
      claim: entry.claim.trim(),
      sourceTitle: entry.sourceTitle.trim(),
      sourceUrl: entry.sourceUrl,
      publishedAt: entry.publishedAt,
      verification: 'owner_supplied_unverified',
    });
  }
  return { ok: true, records };
}
