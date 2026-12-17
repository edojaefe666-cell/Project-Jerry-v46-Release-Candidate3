export type GscSourceKind =
  | 'official_company'
  | 'official_government'
  | 'official_platform'
  | 'market_research'
  | 'reputable_media'
  | 'community'
  | 'other';

export type GscClaimKind = 'sourced_fact' | 'estimate' | 'owner_assumption';
export type GscSourceReview = 'unreviewed' | 'reviewed' | 'rejected';

export interface GscResearchSource {
  id: string;
  url: string;
  publisher: string;
  kind: GscSourceKind;
  accessedAt: string;
  publishedAt?: string;
  review: GscSourceReview;
  notes?: string;
}

export interface GscResearchClaim {
  id: string;
  text: string;
  kind: GscClaimKind;
  sourceIds: readonly string[];
  confidence: number;
  countryCodes: readonly string[];
  currency?: string;
  recordedAt: string;
}

export interface GscResearchRegistry {
  sources: ReadonlyMap<string, GscResearchSource>;
  claims: ReadonlyMap<string, GscResearchClaim>;
}

export interface GscClaimAssessment {
  claim: GscResearchClaim;
  disposition: 'usable_with_caveat' | 'needs_review' | 'blocked';
  sourceCount: number;
  newestAccessAgeHours: number | null;
  reasons: readonly string[];
}

const SOURCE_KINDS: readonly GscSourceKind[] = [
  'official_company', 'official_government', 'official_platform',
  'market_research', 'reputable_media', 'community', 'other'
];
const CLAIM_KINDS: readonly GscClaimKind[] = ['sourced_fact', 'estimate', 'owner_assumption'];
const SOURCE_REVIEWS: readonly GscSourceReview[] = ['unreviewed', 'reviewed', 'rejected'];
const COUNTRY_CODE = /^[A-Z]{2}$/;
const CURRENCY_CODE = /^[A-Z]{3}$/;

function validTimestamp(value: string): boolean {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function safeHttpsUrl(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('Source URL must be a valid HTTPS URL.'); }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
    throw new Error('Source URL must use HTTPS and must not contain embedded credentials.');
  }
  return url;
}

export function createGscResearchRegistry(): GscResearchRegistry {
  return { sources: new Map(), claims: new Map() };
}

/** Register provenance metadata only; this does not fetch or independently verify the page. */
export function registerGscResearchSource(
  registry: GscResearchRegistry,
  source: GscResearchSource,
  now = Date.now()
): GscResearchRegistry {
  if (!registry || !source || !source.id?.trim() || !source.publisher?.trim()) {
    throw new Error('Source ID and publisher are required.');
  }
  safeHttpsUrl(source.url);
  if (!SOURCE_KINDS.includes(source.kind) || !SOURCE_REVIEWS.includes(source.review)) {
    throw new Error('Unsupported source kind or review state.');
  }
  if (!validTimestamp(source.accessedAt) || Date.parse(source.accessedAt) > now) {
    throw new Error('Source access timestamp must be valid and not in the future.');
  }
  if (source.publishedAt && (!validTimestamp(source.publishedAt) || Date.parse(source.publishedAt) > now)) {
    throw new Error('Source publication timestamp must be valid and not in the future.');
  }
  if (source.publishedAt && Date.parse(source.publishedAt) > Date.parse(source.accessedAt)) {
    throw new Error('Publication timestamp cannot be later than source access.');
  }
  const sources = new Map(registry.sources);
  sources.set(source.id, Object.freeze({ ...source }));
  return { sources, claims: new Map(registry.claims) };
}

/** Claims are never upgraded to verified facts just because a URL is present. */
export function registerGscResearchClaim(
  registry: GscResearchRegistry,
  claim: GscResearchClaim,
  now = Date.now()
): GscResearchRegistry {
  if (!registry || !claim || !claim.id?.trim() || !claim.text?.trim() ||
      !Array.isArray(claim.sourceIds) || !Array.isArray(claim.countryCodes)) {
    throw new Error('Claim identity, text and provenance arrays are required.');
  }
  if (!CLAIM_KINDS.includes(claim.kind) || !Number.isFinite(claim.confidence) ||
      claim.confidence < 0 || claim.confidence > 1 || !validTimestamp(claim.recordedAt) ||
      Date.parse(claim.recordedAt) > now) {
    throw new Error('Claim kind, confidence or recorded timestamp is invalid.');
  }
  if (claim.countryCodes.some(code => !COUNTRY_CODE.test(code))) {
    throw new Error('Claim country scope must use uppercase two-letter country codes.');
  }
  if (claim.currency !== undefined && !CURRENCY_CODE.test(claim.currency)) {
    throw new Error('Claim currency must be a three-letter uppercase code.');
  }
  if (claim.kind === 'sourced_fact' && claim.sourceIds.length === 0) {
    throw new Error('A sourced fact must cite at least one registered source.');
  }
  for (const sourceId of claim.sourceIds) {
    if (!registry.sources.has(sourceId)) throw new Error('Claim references an unregistered source.');
  }
  const claims = new Map(registry.claims);
  claims.set(claim.id, Object.freeze({ ...claim, sourceIds: [...claim.sourceIds], countryCodes: [...claim.countryCodes] }));
  return { sources: new Map(registry.sources), claims };
}

/** Conservative assessment: rejected provenance blocks; old or unreviewed sources need review. */
export function assessGscResearchClaim(
  registry: GscResearchRegistry,
  claimId: string,
  now = Date.now(),
  maxAgeHours = 24 * 30
): GscClaimAssessment {
  const claim = registry.claims.get(claimId);
  if (!claim) throw new Error('Research claim was not found.');
  if (!Number.isFinite(now) || !Number.isFinite(maxAgeHours) || maxAgeHours < 0) {
    throw new Error('Assessment time and freshness window must be valid.');
  }
  const sources = claim.sourceIds.map(id => registry.sources.get(id)).filter((s): s is GscResearchSource => Boolean(s));
  const reasons: string[] = [];
  let disposition: GscClaimAssessment['disposition'] = 'usable_with_caveat';
  if (claim.kind === 'owner_assumption' || claim.kind === 'estimate') {
    disposition = 'needs_review';
    reasons.push(claim.kind === 'estimate'
      ? 'This is an estimate, not a verified market fact.'
      : 'This is an owner assumption and requires independent validation.');
  }
  if (claim.kind === 'sourced_fact' && sources.length === 0) {
    disposition = 'blocked';
    reasons.push('No registered source supports this sourced-fact claim.');
  }
  if (sources.some(source => source.review === 'rejected')) {
    disposition = 'blocked';
    reasons.push('At least one supporting source has been rejected.');
  }
  if (sources.some(source => source.review === 'unreviewed')) {
    if (disposition !== 'blocked') disposition = 'needs_review';
    reasons.push('At least one supporting source has not been reviewed.');
  }
  const newestAccess = sources.length ? Math.max(...sources.map(source => Date.parse(source.accessedAt))) : null;
  const ageHours = newestAccess === null ? null : Math.max(0, (now - newestAccess) / 3_600_000);
  if (ageHours !== null && ageHours > maxAgeHours) {
    if (disposition !== 'blocked') disposition = 'needs_review';
    reasons.push('Supporting source access is older than the configured freshness window.');
  }
  if (reasons.length === 0) reasons.push('Registered sources were reviewed; independently verify material claims before commitments.');
  return {
    claim,
    disposition,
    sourceCount: sources.length,
    newestAccessAgeHours: ageHours === null ? null : Math.round(ageHours * 100) / 100,
    reasons
  };
}
