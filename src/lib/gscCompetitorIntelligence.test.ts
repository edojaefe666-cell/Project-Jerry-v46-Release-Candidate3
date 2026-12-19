import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessGscCompetitorObservation,
  detectGscCompetitorChanges,
  validateGscCompetitorObservation,
  type GscCompetitorOfferObservation
} from './gscCompetitorIntelligence.ts';

const now = Date.parse('2026-12-01T12:00:00.000Z');
const base: GscCompetitorOfferObservation = {
  id: 'obs-1',
  competitorName: 'Example Software',
  offerName: 'Pro Plan',
  countryCode: 'NG',
  currency: 'USD',
  priceMinor: 1900,
  salesModel: 'affiliate',
  sourceUrl: 'https://example.com/pricing',
  observedAt: '2026-12-01T11:00:00.000Z',
  availability: 'available',
  commissionBasisPoints: 2000,
  eligibleCountryCodes: ['NG', 'US'],
  termsSummary: 'Public partner page states a 20% commission.'
};

test('accepts well-formed public competitor observations', () => {
  assert.doesNotThrow(() => validateGscCompetitorObservation(base, now));
});

test('rejects unsafe URLs, invalid currency/country, future dates and out-of-range commission', () => {
  assert.throws(() => validateGscCompetitorObservation({ ...base, sourceUrl: 'http://example.com' }, now));
  assert.throws(() => validateGscCompetitorObservation({ ...base, currency: 'US' }, now));
  assert.throws(() => validateGscCompetitorObservation({ ...base, countryCode: 'NGA' }, now));
  assert.throws(() => validateGscCompetitorObservation({ ...base, observedAt: '2027-01-01T00:00:00.000Z' }, now));
  assert.throws(() => validateGscCompetitorObservation({ ...base, commissionBasisPoints: 10001 }, now));
});

test('requires review when country eligibility or partner terms are missing', () => {
  const assessment = assessGscCompetitorObservation({
    ...base, eligibleCountryCodes: [], termsSummary: undefined
  }, now);
  assert.equal(assessment.disposition, 'needs_review');
  assert.ok(assessment.reasons.some(reason => reason.includes('Eligibility')));
  assert.ok(assessment.reasons.some(reason => reason.includes('terms')));
});

test('blocks offers explicitly marked unavailable and flags stale observations', () => {
  const unavailable = assessGscCompetitorObservation({ ...base, availability: 'unavailable' }, now);
  assert.equal(unavailable.disposition, 'blocked');
  const stale = assessGscCompetitorObservation({
    ...base, observedAt: '2026-10-01T00:00:00.000Z'
  }, now);
  assert.equal(stale.disposition, 'needs_review');
});

test('detects public price, commission, availability, terms and eligibility changes', () => {
  const current = {
    ...base,
    id: 'obs-2',
    priceMinor: 2200,
    commissionBasisPoints: 2500,
    availability: 'unavailable' as const,
    termsSummary: 'Partner terms updated.',
    eligibleCountryCodes: ['US']
  };
  const changes = detectGscCompetitorChanges([base], [current], now);
  assert.deepEqual(changes.map(change => change.kind).sort(), [
    'availability_changed', 'commission_changed', 'eligibility_changed',
    'price_increased', 'terms_changed'
  ].sort());
  assert.ok(changes.every(change => change.sourceUrl === current.sourceUrl));
});

test('does not report changes for a new competitor offer without a prior snapshot', () => {
  assert.deepEqual(detectGscCompetitorChanges([], [base], now), []);
});
