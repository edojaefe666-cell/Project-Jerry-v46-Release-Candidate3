import test from 'node:test';
import assert from 'node:assert/strict';
import { createBtcUsdValuation } from './btcUsdValuation.ts';

const capturedAt = '2026-12-06T12:00:00.000Z';

test('BTC settlement valuation binds a valid USD spot quote and capture timestamp', () => {
  assert.deepEqual(createBtcUsdValuation(0.01234567, {
    data: { base: 'BTC', currency: 'USD', amount: '91234.56' },
  }, capturedAt), {
    usdValue: 1126.36,
    usdValuationAt: capturedAt,
    usdValuationSource: 'Coinbase BTC-USD spot API',
    btcUsdSpot: 91234.56,
  });
});

test('BTC valuation rejects wrong currency, wrong asset, malformed and zero prices', () => {
  for (const response of [
    { data: { base: 'ETH', currency: 'USD', amount: '90000' } },
    { data: { base: 'BTC', currency: 'NGN', amount: '90000' } },
    { data: { base: 'BTC', currency: 'USD', amount: 'NaN' } },
    { data: { base: 'BTC', currency: 'USD', amount: '0' } },
  ]) assert.equal(createBtcUsdValuation(0.1, response, capturedAt), null);
});

test('BTC valuation rejects invalid settlement amounts and timestamps', () => {
  const quote = { data: { base: 'BTC', currency: 'USD', amount: '90000' } };
  assert.equal(createBtcUsdValuation(0, quote, capturedAt), null);
  assert.equal(createBtcUsdValuation(-1, quote, capturedAt), null);
  assert.equal(createBtcUsdValuation(0.1, quote, 'not-a-date'), null);
});
