import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { domainToASCII } from 'node:url';
import { isIP } from 'node:net';

export interface DomainVerificationChallenge {
  challengeId: string;
  ownerUid: string;
  domain: string;
  recordName: string;
  tokenSha256: string;
  createdAt: string;
  expiresAt: string;
}
export interface DomainVerificationInstructions {
  challengeId: string;
  domain: string;
  recordType: 'TXT';
  recordName: string;
  recordValue: string;
  expiresAt: string;
}
const DEFAULT_TTL_MS = 60 *  60 * 1000;
const MAX_TTL_MS = 24 * 60 * 60 * 1000;

export function normalizePublicDomain(input: string): string {
  if (typeof input !== 'string' || !input || input !== input.trim() ||
      input.length > 253 || /[\s\/@?#:]/.test(input) || input.includes('\\') ||
      input.startsWith('*.') || input.endsWith('..')) {
    throw new Error('Enter a public domain hostname only, without a URL, path, port or wildcard.');
  }
  const withoutFinalDot = input.endsWith('.') ? input.slice(0, -1) : input;
  const ascii = domainToASCII(withoutFinalDot).toLowerCase();
  if (!ascii || ascii.length > 253 || isIP(ascii) ||
      !ascii.includes('.') || ascii === 'localhost' ||
      /\.(?:localhost|local|test|invalid|example|onion)$/.test(ascii)) {
    throw new Error('A publicly routable domain name is required for ownership verification.');
  }
  const labels = ascii.split('.');
  if (labels.some(label => !label || label.length > 63 ||
      !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))) {
    throw new Error('The domain hostname is not valid.');
  }
  return ascii;
}

/**
 * Creates a DNS TXT ownership challenge. Store only tokenSha256; return
 * recordValue to the authenticated owner so they can publish it in DNS.
 */
export function createDomainVerificationChallenge(input: {
  ownerUid: string;
  domain: string;
  now?: number;
  ttlMs?: number;
}): { challenge: DomainVerificationChallenge; instructions: DomainVerificationInstructions } {
  const ownerUid = input.ownerUid?.trim();
  if (!ownerUid || ownerUid.length > 160) throw new Error('An authenticated owner identity is required.');
  const now = input.now ?? Date.now();
  const ttlMs = input.ttlMs ?? DEFAULT_TTL_MS;
  if (!Number.isFinite(now) || !Number.isSafeInteger(ttlMs) || ttlMs < 5 * 60 * 1000 || ttlMs > MAX_TTL_MS) {
    throw new Error('The domain verification challenge lifetime is invalid.');
  }
  const domain = normalizePublicDomain(input.domain);
  const token = randomBytes(32).toString('base64url');
  const recordValue = 'jerry-domain-verification=' + token;
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(now + ttlMs).toISOString();
  const challengeId = randomUUID();
  const recordName = '_jerry-verification.' + domain;
  const challenge: DomainVerificationChallenge = {
    challengeId, ownerUid, domain, recordName,
    tokenSha256: createHash('sha256').update(recordValue, 'utf8').digest('hex'),
    createdAt, expiresAt
  };
  return {
    challenge,
    instructions: { challengeId, domain, recordType: 'TXT', recordName, recordValue, expiresAt }
  };
}

/**
 * Verifies an exact TXT value returned by a trusted DNS resolver. The caller
 * must authenticate ownerUid, bind this challenge to its property, and
 * atomically consume it once after success to prevent replay.
 */
export function verifyDomainTxtProof(
  challenge: DomainVerificationChallenge,
  observedTxtRecords: readonly string[],
  now = Date.now()
): boolean {
  try {
    if (!challenge || !/^[0-9a-f-]{36}$/i.test(challenge.challengeId) ||
        typeof challenge.ownerUid !== 'string' || !challenge.ownerUid.trim() ||
        normalizePublicDomain(challenge.domain) !== challenge.domain ||
        challenge.recordName !== '_jerry-verification.' + challenge.domain ||
        !/^[a-f0-9]{64}$/.test(challenge.tokenSha256) ||
        !Array.isArray(observedTxtRecords) || observedTxtRecords.length > 1000 ||
        !Number.isFinite(now)) return false;
    const expires = Date.parse(challenge.expiresAt);
    const created = Date.parse(challenge.createdAt);
    if (!Number.isFinite(expires) || !Number.isFinite(created) ||
        created > now || expires <= now || expires <= created || expires - created > MAX_TTL_MS) return false;
    const expected = Buffer.from(challenge.tokenSha256, 'hex');
    return observedTxtRecords.some(value => {
      if (typeof value !== 'string' || value.length > 4096) return false;
      const actual = createHash('sha256').update(value, 'utf8').digest();
      return actual.length === expected.length && timingSafeEqual(actual, expected);
    });
  } catch {
    return false;
  }
}

export const DOMAIN_VERIFICATION_GUARDRAILS = {
  proofMethod: 'dns_txt',
  requiresAuthenticatedOwner: true,
  requiresTrustedDnsObservation: true,
  requiresAtomicSingleUseConsumption: true,
  storesRawVerificationToken: false,
  grantsProviderAccess: false,
  enablesPublishing: false,
  paidBudgetMinorUnits: 0
} as const;
