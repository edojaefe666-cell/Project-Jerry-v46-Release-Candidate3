import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_JERRY_STATE } from './seedData';

test('fresh Jerry workspace contains no fabricated financial activity', () => {
  const state = INITIAL_JERRY_STATE;

  assert.equal(state.profitReserveUsd, 0);
  assert.equal(state.owner.autonomyThresholdUsd, 0);
  assert.deepEqual(state.dailyProfitHistory, []);
  assert.deepEqual(state.salesReports, []);
  assert.deepEqual(state.incomeStreams, []);
  assert.deepEqual(state.walletAssets, []);
  assert.deepEqual(state.externalWallets, []);
  assert.deepEqual(state.transactions, []);
  assert.deepEqual(state.paymentRecords ?? [], []);
});

test('fresh Jerry workspace contains no fabricated completed work or earnings claims', () => {
  const state = INITIAL_JERRY_STATE;

  assert.deepEqual(state.tasks, []);
  assert.deepEqual(state.proactiveDiscussions, []);
  assert.deepEqual(state.messages, []);
  assert.deepEqual(state.humanInsights, []);
  assert.deepEqual(state.internetMastery, []);
  assert.deepEqual(state.visionHistory, []);
  assert.deepEqual(state.memories, []);
  assert.deepEqual(state.selfUpgrades, []);
  assert.ok((state.phoneIntegrations ?? []).every((integration) => integration.enabled === false));
  assert.deepEqual(state.ventures, []);
  assert.deepEqual(state.salesReports, []);
  assert.deepEqual(state.goals, []);
  assert.deepEqual(state.tasks, []);
  assert.deepEqual(state.proactiveDiscussions, []);
  assert.deepEqual(state.opportunities, []);
  assert.deepEqual(state.opportunityAlerts, []);
});

test('single learned discovery UI labels potential without referring to it as earned revenue', () => {
  const appSource = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.match(appSource, /estimatedDailyProfitPotentialUsd\s*\}\s*=\s*executeLearnedDiscovery/);
  assert.doesNotMatch(appSource, /const \{ updatedDiscovery, earnedUsd \} = executeLearnedDiscovery/);
  assert.match(appSource, /Verified realized revenue is unchanged; no wallet settlement was recorded/);
});

test('public wallet report template contains no fabricated balances or transactions', () => {
  const report = JSON.parse(readFileSync(new URL('../../public/assets/aistudio/jerry-wallet-financial-report_24f05a38.json', import.meta.url), 'utf8')) as {
    status: string; unifiedBalanceUsd: number; builtInBalanceUsd: number; externalBalanceUsd: number;
    monthlyNetProfitUsd: number; assets: unknown[]; transactions: unknown[]; notice: string;
  };
  assert.equal(report.status, 'empty_unverified_template');
  assert.equal(report.unifiedBalanceUsd, 0);
  assert.equal(report.builtInBalanceUsd, 0);
  assert.equal(report.externalBalanceUsd, 0);
  assert.equal(report.monthlyNetProfitUsd, 0);
  assert.deepEqual(report.assets, []);
  assert.deepEqual(report.transactions, []);
  assert.match(report.notice, /No wallet balance, ownership, transaction, or revenue has been verified/);
});

test('daily profit autopilot never invents a revenue estimate', () => {
  const appSource = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');

  assert.doesNotMatch(appSource, /dailyRevenueUsd\s*=\s*1125/);
  assert.match(appSource, /projectedRevenueUsd:\s*0/);
  assert.match(appSource, /No revenue was estimated or recorded/);
});
