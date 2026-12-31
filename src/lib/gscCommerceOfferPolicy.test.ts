import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveGscCheckoutOffer, type GscCommerceOffer } from './gscCommerceOfferPolicy.ts';

const now = Date.parse('2026-12-19T12:00:00.000Z');
const offer = (): GscCommerceOffer => ({
  id: 'ebook-us-001',
  brand: 'personal',
  offerType: 'digital_product',
  salesModel: 'direct_digital',
  title: 'Example digital guide',
  status: 'approved',
  amountMinorUnits: '1250',
  currency: 'USD',
  eligibleCountries: ['US'],
  termsVersion: '2026-12-v1',
  termsText: 'Buyer terms: delivery, refunds and support are governed by this offer version.',
  ownerApprovalRef: 'owner-approval-123',
});
const verifiedCountry = {
  countryCode: 'US',
  source: 'verified_billing_profile' as const,
  verifiedAt: '2026-12-19T11:00:00.000Z',
};

test('resolves only an approved server-catalog offer for a recently verified eligible country', () => {
  const result = resolveGscCheckoutOffer({ offers: [offer()], offerId: 'ebook-us-001', verifiedCountry, now });
  assert.equal(result.amountMinorUnits, '1250');
  assert.equal(result.currency, 'USD');
});

test('rejects unknown, duplicate, unapproved or unapproved-by-owner offers', () => {
  assert.throws(() => resolveGscCheckoutOffer({ offers: [], offerId: 'missing', verifiedCountry, now }), /not found or is ambiguous/);
  assert.throws(() => resolveGscCheckoutOffer({ offers: [offer(), offer()], offerId: 'ebook-us-001', verifiedCountry, now }), /ambiguous/);
  assert.throws(() => resolveGscCheckoutOffer({ offers: [{ ...offer(), status: 'draft' }], offerId: 'ebook-us-001', verifiedCountry, now }), /not owner-approved/);
  assert.throws(() => resolveGscCheckoutOffer({ offers: [{ ...offer(), ownerApprovalRef: undefined }], offerId: 'ebook-us-001', verifiedCountry, now }), /not owner-approved/);
});

test('rejects client-declared, stale, future-dated and ineligible country evidence', () => {
  assert.throws(() => resolveGscCheckoutOffer({ offers: [offer()], offerId: 'ebook-us-001', verifiedCountry: { ...verifiedCountry, source: 'client' as never }, now }), /verified customer country/);
  assert.throws(() => resolveGscCheckoutOffer({ offers: [offer()], offerId: 'ebook-us-001', verifiedCountry: { ...verifiedCountry, verifiedAt: '2026-11-01T00:00:00.000Z' }, now }), /stale/);
  assert.throws(() => resolveGscCheckoutOffer({ offers: [offer()], offerId: 'ebook-us-001', verifiedCountry: { ...verifiedCountry, verifiedAt: '2026-12-20T00:00:00.000Z' }, now }), /stale/);
  assert.throws(() => resolveGscCheckoutOffer({ offers: [offer()], offerId: 'ebook-us-001', verifiedCountry: { ...verifiedCountry, countryCode: 'NG' }, now }), /not enabled/);
});

test('rejects missing or too-short buyer-readable terms', () => {
  assert.throws(() => resolveGscCheckoutOffer({
    offers: [{ ...offer(), termsText: '' }], offerId: 'ebook-us-001', verifiedCountry, now,
  }), /readable buyer-facing terms/);
});

test('rejects unsupported brand, offer type and sales model values at runtime', () => {
  assert.throws(() => resolveGscCheckoutOffer({ offers: [{ ...offer(), brand: 'unknown' as never }], offerId: 'ebook-us-001', verifiedCountry, now }), /brand, type or sales model/);
  assert.throws(() => resolveGscCheckoutOffer({ offers: [{ ...offer(), offerType: 'service' as never }], offerId: 'ebook-us-001', verifiedCountry, now }), /brand, type or sales model/);
  assert.throws(() => resolveGscCheckoutOffer({ offers: [{ ...offer(), salesModel: 'unapproved' as never }], offerId: 'ebook-us-001', verifiedCountry, now }), /brand, type or sales model/);
});

test('accepts an owner-approved productized service for a verified eligible market', () => {
  const service = { ...offer(), offerType: 'productized_service' as const, title: 'Invoice and freight-bill variance audit pack' };
  const result = resolveGscCheckoutOffer({ offers: [service], offerId: service.id, verifiedCountry, now });
  assert.equal(result.offerType, 'productized_service');
});

test('rejects malformed catalog price, currency and empty worldwide-style eligibility', () => {
  assert.throws(() => resolveGscCheckoutOffer({ offers: [{ ...offer(), amountMinorUnits: '12.50' }], offerId: 'ebook-us-001', verifiedCountry, now }), /positive safe integer/);
  assert.throws(() => resolveGscCheckoutOffer({ offers: [{ ...offer(), currency: 'BTC' as never }], offerId: 'ebook-us-001', verifiedCountry, now }), /USD or NGN/);
  assert.throws(() => resolveGscCheckoutOffer({ offers: [{ ...offer(), eligibleCountries: [] }], offerId: 'ebook-us-001', verifiedCountry, now }), /explicit country eligibility/);
});
