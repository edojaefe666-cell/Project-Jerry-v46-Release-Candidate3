/**
 * Explainable metadata-quality rubric for retrieved research evidence.
 *
 * This score describes evidence handling/provenance metadata only. It is not
 * a probability that a claim is true and must never change claim assessment.
 */
export interface ResearchEvidenceQualityInput {
  sourceUrl: string;
  retrieved: boolean;
  quoteValidated: boolean;
  relevance: number;
  publishedAt: string | null;
  publisherIdentityVerified: boolean;
  contentFingerprintValid: boolean;
  asOf?: Date;
}

export interface ResearchEvidenceQuality {
  score: number;
  band: 'low' | 'moderate' | 'high';
  components: {
    retrieved: number;
    quoteValidation: number;
    relevance: number;
    recency: number;
    publisherIdentity: number;
    contentIntegrity: number;
  };
  limitations: string[];
  disclaimer: string;
}

const DAY_MS = 86_400_000;
const MAX_DATE_LENGTH = 100;

function strictTimestamp(value: string): number | null {
  if (typeof value !== 'string' || value.length > MAX_DATE_LENGTH) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2}))?$/.exec(value);
  if (!match) return null;
  const [, y, m, d, h, min, sec, , zone] = match;
  const date = new Date(`${y}-${m}-${d}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== `${y}-${m}-${d}`) return null;
  if (h === undefined) return date.getTime();
  if (!zone || Number(h) > 23 || Number(min) > 59 || Number(sec) > 59) return null;
  if (zone !== 'Z' && (Number(zone.slice(1, 3)) > 23 || Number(zone.slice(4, 6)) > 59)) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function validHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function assessResearchEvidenceQuality(
  input: ResearchEvidenceQualityInput,
): ResearchEvidenceQuality {
  if (!input || typeof input.sourceUrl !== 'string' || input.sourceUrl.length > 2_048 ||
      !validHttpUrl(input.sourceUrl)) throw new Error('A credential-free HTTP(S) source URL is required.');
  if (typeof input.retrieved !== 'boolean' || typeof input.quoteValidated !== 'boolean' ||
      typeof input.publisherIdentityVerified !== 'boolean' || typeof input.contentFingerprintValid !== 'boolean' ||
      !Number.isFinite(input.relevance) || input.relevance < 0 || input.relevance > 1) {
    throw new Error('Evidence quality metadata is malformed.');
  }
  const asOf = input.asOf ?? new Date();
  if (!(asOf instanceof Date) || !Number.isFinite(asOf.getTime())) throw new Error('asOf must be a valid date.');

  const limitations: string[] = [];
  const retrieved = input.retrieved ? 20 : 0;
  const quoteValidation = input.quoteValidated ? 25 : 0;
  const relevance = input.relevance >= 0.5 ? Math.round(input.relevance * 20) : 0;
  let recency = 0;
  if (input.publishedAt === null) {
    limitations.push('Publication date is missing.');
  } else {
    const published = strictTimestamp(input.publishedAt);
    if (published === null) limitations.push('Publication date is invalid or ambiguous.');
    else if (published > asOf.getTime()) limitations.push('Publication date is in the future.');
    else {
      const ageDays = (asOf.getTime() - published) / DAY_MS;
      recency = ageDays <= 30 ? 15 : ageDays <= 90 ? 12 : ageDays <= 180 ? 8 : ageDays <= 365 ? 4 : 0;
      if (ageDays > 365) limitations.push('Publication is older than one year.');
    }
  }
  const publisherIdentity = input.publisherIdentityVerified ? 10 : 0;
  const contentIntegrity = input.contentFingerprintValid ? 10 : 0;
  if (!input.retrieved) limitations.push('Source is not confirmed in the retrieved-source manifest.');
  if (!input.quoteValidated) limitations.push('A verbatim source quotation has not been validated.');
  if (input.relevance < 0.5) limitations.push('Claim-to-quotation relevance is below the acceptance threshold.');
  if (!input.publisherIdentityVerified) limitations.push('Publisher identity is not verified by the server-owned registry.');
  if (!input.contentFingerprintValid) limitations.push('Normalized content integrity fingerprint is unavailable or invalid.');

  const score = retrieved + quoteValidation + relevance + recency + publisherIdentity + contentIntegrity;
  return {
    score,
    band: score >= 80 ? 'high' : score >= 55 ? 'moderate' : 'low',
    components: { retrieved, quoteValidation, relevance, recency, publisherIdentity, contentIntegrity },
    limitations,
    disclaimer: 'Metadata quality only; this score is not claim verification, semantic entailment, source authenticity, or a probability of truth.',
  };
}
