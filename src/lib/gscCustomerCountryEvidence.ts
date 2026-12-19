import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export type GscCountryEvidenceSource = 'verified_provider_profile' | 'verified_billing_profile';
export interface GscCountryEvidenceEnvelope {
  source: GscCountryEvidenceSource;
  customerEmail: string;
  countryCode: string;
  evidenceReference: string;
  verifiedAt: string;
  issuedAt: string;
}
export interface ValidatedGscCountryEvidence {
  source: GscCountryEvidenceSource;
  customerEmailSha256: string;
  countryCode: string;
  evidenceReference: string;
  verifiedAt: string;
}

export function normalizeGscCustomerEmail(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Customer email is required.');
  const email = value.trim().toLowerCase();
  if (email.length > 320 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
    throw new Error('Customer email is invalid.');
  }
  return email;
}

export function gscCountryEvidenceSigningPayload(envelope: GscCountryEvidenceEnvelope): string {
  return [
    envelope.issuedAt,
    envelope.source,
    normalizeGscCustomerEmail(envelope.customerEmail),
    envelope.countryCode,
    envelope.evidenceReference,
    envelope.verifiedAt,
  ].join('\\n');
}

export function signGscCountryEvidence(envelope: GscCountryEvidenceEnvelope, secret: string): string {
  if (!secret || secret.length < 32) throw new Error('Country evidence signing secret must contain at least 32 characters.');
  return createHmac('sha256', secret).update(gscCountryEvidenceSigningPayload(envelope), 'utf8').digest('hex');
}

/** Validates source-specific HMAC, replay window, evidence age and customer identity before persistence. */
export function validateGscCountryEvidence(input: {
  envelope: GscCountryEvidenceEnvelope;
  signature: string;
  secret: string;
  now?: number;
}): ValidatedGscCountryEvidence {
  const { envelope } = input;
  if (!envelope || !['verified_provider_profile', 'verified_billing_profile'].includes(envelope.source)) {
    throw new Error('Unsupported country evidence source.');
  }
  const secret = input.secret?.trim();
  if (!secret || secret.length < 32) throw new Error('The source-specific country evidence secret is not configured.');
  if (typeof envelope.countryCode !== 'string' || !/^[A-Z]{2}$/.test(envelope.countryCode)) {
    throw new Error('A canonical ISO-3166-1 alpha-2 country code is required.');
  }
  if (typeof envelope.evidenceReference !== 'string' || !/^[A-Za-z0-9._:-]{8,256}$/.test(envelope.evidenceReference)) {
    throw new Error('A stable provider evidence reference is required.');
  }
  const now = input.now ?? Date.now();
  const issuedAt = Date.parse(envelope.issuedAt);
  const verifiedAt = Date.parse(envelope.verifiedAt);
  if (!Number.isFinite(now) || !Number.isFinite(issuedAt) || Math.abs(now - issuedAt) > 5 * 60 * 1000) {
    throw new Error('Country evidence delivery is expired or outside the five-minute replay window.');
  }
  if (!Number.isFinite(verifiedAt) || verifiedAt > now || now - verifiedAt > 30 * 24 * 60 * 60 * 1000) {
    throw new Error('Country evidence is future-dated or older than 30 days.');
  }
  const expected = signGscCountryEvidence(envelope, secret);
  const supplied = typeof input.signature === 'string' ? input.signature : '';
  if (!/^[a-f0-9]{64}$/.test(supplied) ||
      !timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(supplied, 'hex'))) {
    throw new Error('Country evidence source signature is invalid.');
  }
  const customerEmailSha256 = createHash('sha256').update(normalizeGscCustomerEmail(envelope.customerEmail), 'utf8').digest('hex');
  return Object.freeze({
    source: envelope.source,
    customerEmailSha256,
    countryCode: envelope.countryCode,
    evidenceReference: envelope.evidenceReference,
    verifiedAt: new Date(verifiedAt).toISOString(),
  });
}
