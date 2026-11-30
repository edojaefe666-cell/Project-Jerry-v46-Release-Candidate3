import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_JERRY_STATE } from './seedData';
import { assessSelfDevelopmentFund, buildWealthOperatingReport, JERRY_DAILY_REVENUE_TARGET_USD } from './wealthEngine';
import type { WalletTransaction } from './types';
import type { ProductiveAsset } from './wealthEngine';

const now = '2026-11-28T12:00:00.000Z';

function receipt(overrides: Partial<WalletTransaction> = {}): WalletTransaction {
  return {
    id: 'receipt-1',
    timestamp: now,
    type: 'business_revenue' as const,
    asset: 'BTC' as const,
    network: 'Bitcoin Mainnet',
    amount: 0.001,
    usdValue: 250,
    usdValuationAt: now,
    usdValuationSource: 'verified-settlement',
    fee: 0,
    counterparty: 'customer',
    status: 'confirmed' as const,
    note: 'Customer invoice',
    txHash: 'tx-verified-1',
    isVerifiedOnChain: true,
    ...overrides,
  };
}

test('wealth report uses only confirmed, valued business receipts for the $1,000 daily target', () => {
  const state = {
    ...INITIAL_JERRY_STATE,
    transactions: [
      receipt(),
      receipt({ id: 'pending', status: 'pending_approval', txHash: 'tx-pending', usdValue: 900 }),
      receipt({ id: 'unvalued', txHash: 'tx-unvalued', usdValue: undefined }),
      receipt({ id: 'duplicate', txHash: 'TX-VERIFIED-1', usdValue: 250 }),
      receipt({ id: 'wallet-transfer', type: 'incoming', txHash: 'tx-incoming', usdValue: 500 }),
    ],
  };
  const report = buildWealthOperatingReport(state, [], now);

  assert.equal(report.target.dailyRevenueUsd, JERRY_DAILY_REVENUE_TARGET_USD);
  assert.equal(report.target.dailyVerifiedRevenueUsd, 250);
  assert.equal(report.target.dailyGapUsd, 750);
  assert.equal(report.target.targetIsMetToday, false);
  assert.equal(report.verified.verifiedRevenueTransactionsToday, 1);
});

test('reported venture and stream performance is separated from verified receipts', () => {
  const state = {
    ...INITIAL_JERRY_STATE,
    ventures: [{
      id: 'venture-1', name: 'Jerry Services', stage: 'Active' as const,
      monthlyRevenueUsd: 4000, monthlyExpensesUsd: 1500, activeCustomers: 3,
      businessPlanSummary: '', marketResearchSummary: '', acquisitionChannel: '',
      targetCacUsd: 0, estimatedLtvUsd: 0, conversionRatePct: 0,
    }],
    incomeStreams: [{
      id: 'stream-1', name: 'Service Retainer', channel: 'B2B',
      monthlyRevenueUsd: 4000, monthlyExpenseUsd: 1500,
      automationLevel: 'Semi-Automated' as const, status: 'active' as const,
    }],
    transactions: [],
  };
  const report = buildWealthOperatingReport(state, [], now);

  assert.equal(report.reported.ventureMonthlyRevenueUsd, 4000);
  assert.equal(report.reported.ventureMonthlyOperatingProfitUsd, 2500);
  assert.equal(report.verified.businessRevenueThisMonthUsd, 0);
});

test('estimated productive asset value never inflates verified portfolio value', () => {
  const assets: ProductiveAsset[] = [{
    id: 'asset-1', name: 'Invoice Automation SaaS', kind: 'software',
    status: 'building', verifiedValueUsd: null, estimatedValueUsd: 12000,
    monthlyRevenueUsd: 0, monthlyMaintenanceCostUsd: 0,
    createdAt: now, updatedAt: now,
  }];
  const report = buildWealthOperatingReport(INITIAL_JERRY_STATE, assets, now);

  assert.equal(report.verified.productiveAssetValueUsd, 0);
  assert.equal(report.estimates.productiveAssetEstimatedValueUsd, 12000);
  assert.equal(report.portfolio.productiveAssetCount, 1);
});

test('loss-making ventures produce a no-cost margin improvement recommendation', () => {
  const state = {
    ...INITIAL_JERRY_STATE,
    ventures: [{
      id: 'venture-loss', name: 'Loss Leader', stage: 'Pilot' as const,
      monthlyRevenueUsd: 100, monthlyExpensesUsd: 200, activeCustomers: 1,
      businessPlanSummary: '', marketResearchSummary: '', acquisitionChannel: '',
      targetCacUsd: 0, estimatedLtvUsd: 0, conversionRatePct: 0,
    }],
  };
  const report = buildWealthOperatingReport(state, [], now);
  const recommendation = report.recommendations.find((item) => item.id === 'venture-margin-venture-loss');

  assert.ok(recommendation);
  assert.equal(recommendation.estimatedCostUsd, 0);
  assert.equal(recommendation.requiresOwnerApproval, false);
});

test('reinvestment recommendations are proposals only and never authorize financial execution', () => {
  const state = {
    ...INITIAL_JERRY_STATE,
    transactions: [receipt()],
  };
  const report = buildWealthOperatingReport(state, [], now);
  const recommendation = report.recommendations.find((item) => item.area === 'reinvestment');

  assert.ok(recommendation);
  assert.equal(recommendation.requiresOwnerApproval, true);
  assert.equal(report.safeguards.financialExecutionAuthorized, false);
  assert.equal(report.safeguards.reinvestmentRequiresOwnerApproval, true);
});


test('wealth plan prioritises verified low-risk opportunities for no-cost validation only', () => {
  const state = {
    ...INITIAL_JERRY_STATE,
    opportunities: [
      {
        id: 'estimated-only', title: 'Unverified high-return idea', sector: 'Software',
        startupCostUsd: 0, marketDemand: 'High' as const, competition: 'Low' as const,
        estimatedMonthlyReturn: '$5,000', riskLevel: 'Low' as const,
        evidenceType: 'Model Estimate' as const, verifiedFacts: [],
        estimatesAndAssumptions: ['Return is speculative'], legalAndEthicalNotes: '',
        saferAlternative: '', status: 'recommended' as const,
      },
      {
        id: 'verified-low-risk', title: 'Invoice workflow service', sector: 'Business software',
        startupCostUsd: 250, marketDemand: 'High' as const, competition: 'Moderate' as const,
        estimatedMonthlyReturn: '$1,200', riskLevel: 'Low' as const,
        evidenceType: 'Verified Market Data' as const,
        verifiedFacts: ['Official procurement notice confirms recurring invoice workflow demand'],
        estimatesAndAssumptions: ['Revenue estimate requires customer validation'],
        legalAndEthicalNotes: 'Comply with data protection requirements',
        saferAlternative: 'Manual service pilot', status: 'investigating' as const,
      },
      {
        id: 'elevated-risk', title: 'High-risk arbitrage', sector: 'Finance',
        startupCostUsd: 0, marketDemand: 'High' as const, competition: 'Low' as const,
        estimatedMonthlyReturn: 'Unknown', riskLevel: 'Elevated' as const,
        evidenceType: 'Verified Market Data' as const, verifiedFacts: ['Verified market notice'],
        estimatesAndAssumptions: [], legalAndEthicalNotes: '', saferAlternative: '',
        status: 'recommended' as const,
      },
    ],
  };
  const report = buildWealthOperatingReport(state, [], now);
  const recommendation = report.recommendations.find((item) => item.id === 'validate-opportunity-verified-low-risk');

  assert.ok(recommendation);
  assert.equal(recommendation.estimatedCostUsd, 0);
  assert.equal(recommendation.requiresOwnerApproval, false);
  assert.match(recommendation.nextAction, /Do not contact customers, publish, purchase or commit funds/);
  assert.deepEqual(recommendation.evidence, ['Official procurement notice confirms recurring invoice workflow demand']);
});

test('self-development fund fails closed when financial records are unreconciled', async () => {
  const result = assessSelfDevelopmentFund({
    reconciled: false,
    settledBusinessReceiptsUsd: 5000,
    refundsAndChargebacksUsd: 0,
    providerAndBankFeesUsd: 100,
    operatingExpensesUsd: 1000,
    taxObligationsUsd: 500,
    protectedWorkingCapitalAndReservesUsd: 1000,
    existingCommitmentsUsd: 200,
  });
  assert.equal(result.availableToProposeUsd, 0);
  assert.equal(result.status, 'unavailable_unreconciled');
  assert.equal(result.financialExecutionAuthorized, false);
});

test('self-development fund deducts refunds, fees, expenses, taxes, reserves and commitments', async () => {
  const result = assessSelfDevelopmentFund({
    reconciled: true,
    settledBusinessReceiptsUsd: 10000,
    refundsAndChargebacksUsd: 500,
    providerAndBankFeesUsd: 200,
    operatingExpensesUsd: 2500,
    taxObligationsUsd: 800,
    protectedWorkingCapitalAndReservesUsd: 2000,
    existingCommitmentsUsd: 500,
  });
  assert.equal(result.availableToProposeUsd, 3500);
  assert.equal(result.components.deductionsUsd, 6500);
  assert.equal(result.requiresExplicitOwnerApproval, true);
});

test('owner proposal cap limits but never authorizes self-development spending', async () => {
  const result = assessSelfDevelopmentFund({
    reconciled: true,
    settledBusinessReceiptsUsd: 10000,
    refundsAndChargebacksUsd: 0,
    providerAndBankFeesUsd: 0,
    operatingExpensesUsd: 1000,
    taxObligationsUsd: 0,
    protectedWorkingCapitalAndReservesUsd: 1000,
    existingCommitmentsUsd: 0,
    ownerConfiguredProposalCapUsd: 1000,
  });
  assert.equal(result.availableToProposeUsd, 1000);
  assert.equal(result.financialExecutionAuthorized, false);
});

test('invalid or negative financial inputs fail closed', async () => {
  const result = assessSelfDevelopmentFund({
    reconciled: true,
    settledBusinessReceiptsUsd: 10000,
    refundsAndChargebacksUsd: -1,
    providerAndBankFeesUsd: 0,
    operatingExpensesUsd: 0,
    taxObligationsUsd: 0,
    protectedWorkingCapitalAndReservesUsd: 0,
    existingCommitmentsUsd: 0,
  });
  assert.equal(result.availableToProposeUsd, 0);
  assert.equal(result.status, 'unavailable_unreconciled');
});
