import {
  INCOME_OPPORTUNITY_CHANNELS,
  type IncomeOpportunityCandidate,
} from './incomeOpportunityChannels';

export const INCOME_OPPORTUNITY_QUALIFICATION_SCHEMA_VERSION = 1 as const;

export interface PersistedIncomeOpportunityQualificationCandidate {
  schemaVersion: typeof INCOME_OPPORTUNITY_QUALIFICATION_SCHEMA_VERSION;
  candidate: IncomeOpportunityCandidate;
  sourceCapture: {
    captureId: string;
    contentSha256: string;
    capturedAt: string;
    finalUrl: string;
  };
  applicantCountryEvidence: {
    countryCode: string;
    source: 'owner_declared';
    ownerUid: string;
    declaredAt: string;
  };
  verification: {
    sourceTrust: 'unknown';
    claims: 'not_verified';
    status: 'pending_owner_review';
  };
}

const CANDIDATE_KEYS = new Set([
  'title', 'channel', 'sourceUrl', 'sourceTitle', 'sourceTrust', 'discoveredAt',
  'deadlineAt', 'eligibleCountries', 'requiredCountries', 'upfrontFeeUsd',
  'estimatedGrossUsd', 'estimatedDirectCostUsd', 'estimatedHours', 'evidence',
  'buyerOrProvider', 'payoutTermsKnown', 'applicationOrContactRequired',
]);
const CHANNELS = new Set<string>(INCOME_OPPORTUNITY_CHANNELS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function canonicalHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    url.hash = '';
    url.hostname = url.hostname.toLowerCase();
    url.pathname = url.pathname.replace(/\/{2,}/g, '/').replace(/\/$/, '') || '/';
    return url.toString();
  } catch {
    return null;
  }
}

function validText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function validCountryList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 100 &&
    value.every(item => validText(item, 100));
}

function validOptionalAmount(value: unknown): boolean {
  return value === undefined || value === null ||
    (typeof value === 'number' && Number.isFinite(value) && value >= 0);
}

function validateCandidate(value: unknown, captureUrl: string): IncomeOpportunityCandidate {
  if (!isRecord(value)) throw new Error('Qualification candidate must be an object.');
  if (Object.keys(value).some(key => !CANDIDATE_KEYS.has(key))) {
    throw new Error('Qualification candidate contains unsupported fields.');
  }
  const sourceUrl = canonicalHttpsUrl(value.sourceUrl);
  if (!sourceUrl || sourceUrl !== captureUrl) {
    throw new Error('Candidate source URL must match its retained official-source capture.');
  }
  if (!validText(value.title, 300) || !validText(value.sourceTitle, 300)) {
    throw new Error('Candidate title and source title are required and bounded.');
  }
  if (typeof value.channel !== 'string' || !CHANNELS.has(value.channel)) {
    throw new Error('Candidate channel is unsupported.');
  }
  if (value.sourceTrust !== 'unknown' || value.payoutTermsKnown !== false) {
    throw new Error('Newly captured candidates must remain explicitly unverified.');
  }
  if (typeof value.discoveredAt !== 'string' || !Number.isFinite(Date.parse(value.discoveredAt))) {
    throw new Error('Candidate discovery timestamp is invalid.');
  }
  if (!validCountryList(value.eligibleCountries) ||
      (value.requiredCountries !== undefined && !validCountryList(value.requiredCountries))) {
    throw new Error('Candidate country lists are invalid or exceed their bounds.');
  }
  if (!Array.isArray(value.evidence) || value.evidence.length < 1 || value.evidence.length > 20 ||
      !value.evidence.every(item => validText(item, 1000))) {
    throw new Error('Candidate must retain 1–20 bounded evidence excerpts.');
  }
  if (typeof value.applicationOrContactRequired !== 'boolean') {
    throw new Error('Candidate application/contact requirement must be explicit.');
  }
  if (value.deadlineAt !== undefined && value.deadlineAt !== null &&
      (typeof value.deadlineAt !== 'string' || !Number.isFinite(Date.parse(value.deadlineAt)))) {
    throw new Error('Candidate deadline is invalid.');
  }
  if (!validOptionalAmount(value.upfrontFeeUsd) ||
      !validOptionalAmount(value.estimatedGrossUsd) ||
      !validOptionalAmount(value.estimatedDirectCostUsd) ||
      (value.estimatedHours !== undefined && value.estimatedHours !== null &&
        (typeof value.estimatedHours !== 'number' || !Number.isFinite(value.estimatedHours) || value.estimatedHours <= 0))) {
    throw new Error('Candidate financial and effort values must be finite and non-negative.');
  }
  if (value.buyerOrProvider !== undefined && value.buyerOrProvider !== null &&
      !validText(value.buyerOrProvider, 200)) {
    throw new Error('Candidate buyer/provider name is invalid.');
  }
  return value as unknown as IncomeOpportunityCandidate;
}

/** Strictly validates the versioned JSON contract before persistence or worker use. */
export function parsePersistedIncomeOpportunityQualificationCandidate(
  input: unknown,
): PersistedIncomeOpportunityQualificationCandidate {
  if (!isRecord(input) || input.schemaVersion !== INCOME_OPPORTUNITY_QUALIFICATION_SCHEMA_VERSION ||
      !isRecord(input.sourceCapture) || !isRecord(input.applicantCountryEvidence) || !isRecord(input.verification)) {
    throw new Error('Unsupported income opportunity qualification schema.');
  }
  const capture = input.sourceCapture;
  if (!validText(capture.captureId, 200) ||
      typeof capture.contentSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(capture.contentSha256) ||
      typeof capture.capturedAt !== 'string' || !Number.isFinite(Date.parse(capture.capturedAt))) {
    throw new Error('Qualification source-capture identity is invalid.');
  }
  const finalUrl = canonicalHttpsUrl(capture.finalUrl);
  if (!finalUrl) throw new Error('Qualification source-capture URL is invalid.');
  if (input.verification.sourceTrust !== 'unknown' ||
      input.verification.claims !== 'not_verified' ||
      input.verification.status !== 'pending_owner_review') {
    throw new Error('Qualification verification state cannot be promoted by intake.');
  }
  const countryEvidence = input.applicantCountryEvidence;
  if (typeof countryEvidence.countryCode !== 'string' || !/^[A-Z]{2}$/.test(countryEvidence.countryCode) ||
      countryEvidence.source !== 'owner_declared' || !validText(countryEvidence.ownerUid, 200) ||
      typeof countryEvidence.declaredAt !== 'string' || !Number.isFinite(Date.parse(countryEvidence.declaredAt))) {
    throw new Error('Applicant country must have explicit owner-declared ISO country evidence.');
  }
  const candidate = validateCandidate(input.candidate, finalUrl);
  return {
    schemaVersion: INCOME_OPPORTUNITY_QUALIFICATION_SCHEMA_VERSION,
    candidate,
    sourceCapture: {
      captureId: capture.captureId,
      contentSha256: capture.contentSha256,
      capturedAt: capture.capturedAt,
      finalUrl,
    },
    applicantCountryEvidence: {
      countryCode: countryEvidence.countryCode,
      source: 'owner_declared',
      ownerUid: countryEvidence.ownerUid,
      declaredAt: countryEvidence.declaredAt,
    },
    verification: {
      sourceTrust: 'unknown',
      claims: 'not_verified',
      status: 'pending_owner_review',
    },
  };
}
