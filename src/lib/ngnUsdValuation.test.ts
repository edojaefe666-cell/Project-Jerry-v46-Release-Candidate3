import test from 'node:test';
import assert from 'node:assert/strict';
import { valueVerifiedNgnReceiptInUsd, type VerifiedNgnUsdQuote } from './ngnUsdValuation.ts';

const now = '2026-11-28T12:00:00.000Z';
const quote: VerifiedNgnUsdQuote = {
  quoteId: 'CBN-2026-11-28-001',
  source: 'official_bank_rate',
  ngnPerUsd: '1500.000000000000',
  observedAt: '2026-11-28T09:00:00.000Z',
  validUntil: '2026-11-28T18:00:00.000Z',
  verifiedAt: '2026-11-28T11:00:00.000Z',
  evidenceReference: 'bank-rate-record:CBN-2026-11-28-001',
  evidenceSha256: 'a'.repeat(64),
};

test('values NGN kobo into USD cents with conservative integer rounding', () => {
  const value = valueVerifiedNgnReceiptInUsd({
    amountKobo: 150000,
    occurredAt: '2026-11-28T10:00:00.000Z',
    quote,
    now,
  });
  assert.equal(value.sourceCurrencyMinor, 150000);
  assert.equal(value.targetCurrencyMinor, 100);
  assert.equal(value.targetCurrency, 'USD');
  assert.equal(value.rounding, 'down_to_nearest_usd_cent');
  assert.equal(value.evidenceSha256, quote.evidenceSha256);
});

test('never rounds a fractional USD cent upward', () => {
  const value = valueVerifiedNgnReceiptInUsd({
    amountKobo: 149999,
    occurredAt: '2026-11-28T10:00:00.000Z',
    quote,
    now,
  });
  assert.equal(value.targetCurrencyMinor, 99);
});

test('rejects missing, malformed, zero and unsafe receipt amounts', () => {
  for (const amountKobo of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN]) {
    assert.throws(() => valueVerifiedNgnReceiptInUsd({
      amountKobo, occurredAt: '2026-11-28T10:00:00.000Z', quote, now,
    }));
  }
});

test('rejects unapproved sources, malformed rates and missing evidence', () => {
  assert.throws(() => valueVerifiedNgnReceiptInUsd({
    amountKobo: 150000, occurredAt: '2026-11-28T10:00:00.000Z',
    quote: { ...quote, source: 'unverified_web_scrape' as VerifiedNgnUsdQuote['source'] }, now,
  }));
  for (const ngnPerUsd of ['0', '-1', 'NaN', '1e3', '1500.1234567890123']) {
    assert.throws(() => valueVerifiedNgnReceiptInUsd({
      amountKobo: 150000, occurredAt: '2026-11-28T10:00:00.000Z',
      quote: { ...quote, ngnPerUsd }, now,
    }));
  }
  assert.throws(() => valueVerifiedNgnReceiptInUsd({
    amountKobo: 150000, occurredAt: '2026-11-28T10:00:00.000Z',
    quote: { ...quote, evidenceSha256: 'not-a-hash' }, now,
  }));
});

test('rejects stale, future, expired and not-yet-verified quotes', () => {
  const cases = [
    { ...quote, observedAt: '2026-11-25T00:00:00.000Z' },
    { ...quote, observedAt: '2026-11-28T11:00:00.000Z' },
    { ...quote, validUntil: '2026-11-28T09:59:59.000Z' },
    { ...quote, verifiedAt: '2026-11-28T12:00:01.000Z' },
  ];
  for (const candidate of cases) {
    assert.throws(() => valueVerifiedNgnReceiptInUsd({
      amountKobo: 150000, occurredAt: '2026-11-28T10:00:00.000Z',
      quote: candidate, now,
    }));
  }
});

test('fails closed when conservative USD cents are below one cent', () => {
  assert.throws(() => valueVerifiedNgnReceiptInUsd({
    amountKobo: 1, occurredAt: '2026-11-28T10:00:00.000Z',
    quote: { ...quote, ngnPerUsd: '999999999999' }, now,
  }), /zero/);
});
