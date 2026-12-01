import test from 'node:test';
import assert from 'node:assert/strict';
import { convertMarketPriceToUsd } from './marketCurrency.ts';

const price = { amount: 1500, currency: 'NGN', label: 'Monthly subscription', sourceUrl: 'https://vendor.example/pricing' };
const rate = { usdPerUnit: 0.00065, rateDate: '2026-11-29', sourceUrl: 'https://fx.example/rates/2026-11-29' };

test('converts cited non-USD market prices using an explicit dated USD-per-unit rate', () => {
  const result = convertMarketPriceToUsd(price, rate, '2026-11-30');
  assert.equal(result.estimatedAmountUsd, 0.98);
  assert.equal(result.originalCurrency, 'NGN');
  assert.equal(result.fxRateDate, '2026-11-29');
  assert.equal(result.evidenceStatus, 'converted_using_supplied_dated_fx_rate_not_independently_verified');
});

test('rejects stale, future-dated, unsafe, and invalid FX evidence', () => {
  assert.throws(() => convertMarketPriceToUsd(price, { ...rate, rateDate: '2026-11-01' }, '2026-11-30'));
  assert.throws(() => convertMarketPriceToUsd(price, { ...rate, rateDate: '2026-12-01' }, '2026-11-30'));
  assert.throws(() => convertMarketPriceToUsd(price, { ...rate, sourceUrl: 'http://fx.example/rates' }, '2026-11-30'));
  assert.throws(() => convertMarketPriceToUsd({ ...price, amount: -1 }, rate, '2026-11-30'));
  assert.throws(() => convertMarketPriceToUsd(price, { ...rate, usdPerUnit: 0 }, '2026-11-30'));
});


test('rejects impossible calendar dates even when they match the ISO date shape', () => {
  assert.throws(() => convertMarketPriceToUsd(price, { ...rate, rateDate: '2026-02-30' }, '2026-03-01'));
  assert.throws(() => convertMarketPriceToUsd(price, rate, '2026-02-30'));
  assert.throws(() => convertMarketPriceToUsd(price, { ...rate, rateDate: '2026-13-01' }, '2026-11-30'));
});
