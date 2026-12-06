import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_JERRY_STATE } from './seedData.ts';

test('new workspaces never start with fabricated financial balances or history', () => {
  assert.equal(INITIAL_JERRY_STATE.profitReserveUsd, 0);
  assert.deepEqual(INITIAL_JERRY_STATE.dailyProfitHistory, []);
  assert.deepEqual(INITIAL_JERRY_STATE.walletAssets, []);
  assert.deepEqual(INITIAL_JERRY_STATE.transactions, []);
  assert.deepEqual(INITIAL_JERRY_STATE.ventures, []);
  assert.deepEqual(INITIAL_JERRY_STATE.salesReports, []);
  assert.deepEqual(INITIAL_JERRY_STATE.incomeStreams, []);
});
