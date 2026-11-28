import type { JerryState } from './types';
import {
  calculateAuthoritativeRevenueUsd,
  calculateUnifiedPortfolio,
} from './jerryEngine';

export const JERRY_DAILY_REVENUE_TARGET_USD = 1_000;
export const JERRY_MONTHLY_REVENUE_TARGET_USD = 30_000;

export type ProductiveAssetKind =
  | 'software'
  | 'digital_product'
  | 'intellectual_property'
  | 'business_system'
  | 'other';

export interface ProductiveAsset {
  id: string;
  name: string;
  kind: ProductiveAssetKind;
  status: 'idea' | 'building' | 'active' | 'earning' | 'retired';
  /** Only independently evidenced values belong in verifiedValueUsd. */
  verifiedValueUsd: number | null;
  /** Non-authoritative estimate, displayed separately and never added to verified wealth. */
  estimatedValueUsd?: number | null;
  monthlyRevenueUsd: number;
  monthlyMaintenanceCostUsd: number;
  evidenceNote?: string;
  linkedVentureId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WealthGrowthRecommendation {
  id: string;
  priority: 'high' | 'medium' | 'low';
  area: 'revenue' | 'profitability' | 'asset_building' | 'portfolio_risk' | 'reinvestment';
  title: string;
  rationale: string;
  nextAction: string;
  estimatedCostUsd: 0;
  requiresOwnerApproval: boolean;
  evidence: string[];
}

export interface WealthOperatingReport {
  target: {
    dailyRevenueUsd: number;
    monthlyRevenueUsd: number;
    dailyVerifiedRevenueUsd: number;
    dailyGapUsd: number;
    monthlyVerifiedRevenueUsd: number;
    monthlyGapUsd: number;
    targetIsMetToday: boolean;
  };
  verified: {
    walletAndReserveUsd: number;
    productiveAssetValueUsd: number;
    businessRevenueTodayUsd: number;
    businessRevenueThisMonthUsd: number;
    businessRevenueAllTimeUsd: number;
    verifiedRevenueTransactionsToday: number;
    verifiedRevenueTransactionsThisMonth: number;
  };
  reported: {
    ventureMonthlyRevenueUsd: number;
    ventureMonthlyOperatingProfitUsd: number;
    incomeStreamMonthlyRevenueUsd: number;
    incomeStreamMonthlyProfitUsd: number;
    productiveAssetMonthlyRevenueUsd: number;
  };
  estimates: {
    productiveAssetEstimatedValueUsd: number;
  };
  portfolio: {
    opportunityCount: number;
    activeVentureCount: number;
    incomeStreamCount: number;
    productiveAssetCount: number;
    activeGoalCount: number;
    salesPipelineUsd: number;
  };
  recommendations: WealthGrowthRecommendation[];
  safeguards: {
    financialExecutionAuthorized: false;
    reinvestmentRequiresOwnerApproval: true;
    estimatesExcludedFromVerifiedTotals: true;
    projectedRevenueExcludedFromActualRevenue: true;
  };
}

function nonNegative(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function roundUsd(value: number): number {
  return Math.round(value * 100) / 100;
}

function isActiveVenture(stage: string): boolean {
  return stage === 'Active' || stage === 'Scaling' || stage === 'Pilot';
}

/**
 * Reuses Jerry's existing opportunity, venture, income-stream and authoritative
 * wallet-ledger records. It deliberately separates verified receipts, owner-
 * reported operating figures and estimates; it never treats a forecast as cash.
 */
export function buildWealthOperatingReport(
  state: JerryState,
  productiveAssets: ProductiveAsset[] = [],
  referenceDateIso = new Date().toISOString(),
): WealthOperatingReport {
  const day = referenceDateIso.slice(0, 10);
  const month = day.slice(0, 7);
  const today = calculateAuthoritativeRevenueUsd(state.transactions ?? [], day, 'day');
  const thisMonth = calculateAuthoritativeRevenueUsd(state.transactions ?? [], day, 'month');
  const allTime = calculateAuthoritativeRevenueUsd(state.transactions ?? [], day, 'all');
  const wallet = calculateUnifiedPortfolio(
    state.walletAssets ?? [],
    state.incomeStreams ?? [],
    state.profitReserveUsd ?? 0,
  );

  const ventures = state.ventures ?? [];
  const streams = state.incomeStreams ?? [];
  const activeVentures = ventures.filter((venture) => isActiveVenture(venture.stage));
  const ventureRevenue = ventures.reduce((sum, venture) => sum + nonNegative(venture.monthlyRevenueUsd), 0);
  const ventureCosts = ventures.reduce((sum, venture) => sum + nonNegative(venture.monthlyExpensesUsd), 0);
  const streamRevenue = streams.reduce((sum, stream) => sum + nonNegative(stream.monthlyRevenueUsd), 0);
  const streamCosts = streams.reduce((sum, stream) => sum + nonNegative(stream.monthlyExpenseUsd), 0);
  const assetVerifiedValue = productiveAssets.reduce((sum, asset) => sum + nonNegative(asset.verifiedValueUsd), 0);
  const assetEstimatedValue = productiveAssets.reduce((sum, asset) => sum + nonNegative(asset.estimatedValueUsd), 0);
  const assetRevenue = productiveAssets.reduce((sum, asset) => sum + nonNegative(asset.monthlyRevenueUsd), 0);
  const assetCosts = productiveAssets.reduce((sum, asset) => sum + nonNegative(asset.monthlyMaintenanceCostUsd), 0);
  const pipeline = (state.salesReports ?? []).reduce((sum, report) => sum + nonNegative(report.pipelineValueUsd), 0);
  const dailyGap = Math.max(0, JERRY_DAILY_REVENUE_TARGET_USD - today.confirmedBusinessRevenueUsd);
  const monthlyGap = Math.max(0, JERRY_MONTHLY_REVENUE_TARGET_USD - thisMonth.confirmedBusinessRevenueUsd);

  const recommendations: WealthGrowthRecommendation[] = [];
  if (today.confirmedBusinessRevenueUsd < JERRY_DAILY_REVENUE_TARGET_USD) {
    recommendations.push({
      id: 'revenue-target-gap',
      priority: 'high',
      area: 'revenue',
      title: 'Close the verified daily revenue gap',
      rationale: `Verified business receipts today are $${roundUsd(today.confirmedBusinessRevenueUsd).toLocaleString('en-US')}; the target is $1,000.`,
      nextAction: 'Prioritise the shortest evidence-backed route to a paying customer: qualify warm leads, follow up open proposals, and offer the strongest existing service or product.',
      estimatedCostUsd: 0,
      requiresOwnerApproval: false,
      evidence: [`Verified receipts today: $${roundUsd(today.confirmedBusinessRevenueUsd)}`, `Remaining target: $${roundUsd(dailyGap)}`],
    });
  }
  for (const venture of activeVentures) {
    const profit = nonNegative(venture.monthlyRevenueUsd) - nonNegative(venture.monthlyExpensesUsd);
    if (profit <= 0) {
      recommendations.push({
        id: `venture-margin-${venture.id}`,
        priority: 'high',
        area: 'profitability',
        title: `Improve the unit economics of ${venture.name}`,
        rationale: 'Its recorded monthly operating revenue does not exceed recorded monthly expenses.',
        nextAction: 'Review pricing, delivery cost, customer acquisition cost and retention; test a no-cost margin improvement before scaling.',
        estimatedCostUsd: 0,
        requiresOwnerApproval: false,
        evidence: [`Reported monthly revenue: $${roundUsd(nonNegative(venture.monthlyRevenueUsd))}`, `Reported monthly expenses: $${roundUsd(nonNegative(venture.monthlyExpensesUsd))}`],
      });
    }
  }
  if (productiveAssets.length === 0) {
    recommendations.push({
      id: 'build-first-productive-asset',
      priority: 'medium',
      area: 'asset_building',
      title: 'Turn a repeated business capability into a reusable asset',
      rationale: 'No software, digital product, intellectual-property or reusable business-system assets have been registered in the productive-asset register yet.',
      nextAction: 'Identify a repeated customer problem from Jerry’s existing opportunity and venture records, then build a small reusable product or system and validate demand before spending.',
      estimatedCostUsd: 0,
      requiresOwnerApproval: false,
      evidence: ['Productive asset register is empty'],
    });
  }
  if (activeVentures.length > 1) {
    const total = activeVentures.reduce((sum, v) => sum + nonNegative(v.monthlyRevenueUsd), 0);
    const largest = Math.max(...activeVentures.map((v) => nonNegative(v.monthlyRevenueUsd)));
    if (total > 0 && largest / total >= 0.75) {
      recommendations.push({
        id: 'revenue-concentration',
        priority: 'medium',
        area: 'portfolio_risk',
        title: 'Reduce dependence on one venture',
        rationale: 'At least 75% of recorded venture revenue is concentrated in one venture.',
        nextAction: 'Develop a second customer segment or a complementary offer without diverting funds from the core business.',
        estimatedCostUsd: 0,
        requiresOwnerApproval: false,
        evidence: [`Largest venture share: ${roundUsd((largest / total) * 100)}%`],
      });
    }
  }
  if (thisMonth.confirmedBusinessRevenueUsd > 0) {
    recommendations.push({
      id: 'approved-reinvestment-review',
      priority: 'low',
      area: 'reinvestment',
      title: 'Review a reinvestment opportunity',
      rationale: 'Jerry has verified business receipts that may support future growth, but receipts are not automatically available profit.',
      nextAction: 'Reconcile expenses, taxes, refunds, working capital and reserves; prepare a scoped reinvestment proposal for owner approval. Do not spend or transfer funds.',
      estimatedCostUsd: 0,
      requiresOwnerApproval: true,
      evidence: [`Verified monthly receipts: $${roundUsd(thisMonth.confirmedBusinessRevenueUsd)}`],
    });
  }

  return {
    target: {
      dailyRevenueUsd: JERRY_DAILY_REVENUE_TARGET_USD,
      monthlyRevenueUsd: JERRY_MONTHLY_REVENUE_TARGET_USD,
      dailyVerifiedRevenueUsd: roundUsd(today.confirmedBusinessRevenueUsd),
      dailyGapUsd: roundUsd(dailyGap),
      monthlyVerifiedRevenueUsd: roundUsd(thisMonth.confirmedBusinessRevenueUsd),
      monthlyGapUsd: roundUsd(monthlyGap),
      targetIsMetToday: today.confirmedBusinessRevenueUsd >= JERRY_DAILY_REVENUE_TARGET_USD,
    },
    verified: {
      walletAndReserveUsd: roundUsd(wallet.totalBalanceUsd),
      productiveAssetValueUsd: roundUsd(assetVerifiedValue),
      businessRevenueTodayUsd: roundUsd(today.confirmedBusinessRevenueUsd),
      businessRevenueThisMonthUsd: roundUsd(thisMonth.confirmedBusinessRevenueUsd),
      businessRevenueAllTimeUsd: roundUsd(allTime.confirmedBusinessRevenueUsd),
      verifiedRevenueTransactionsToday: today.transactionCount,
      verifiedRevenueTransactionsThisMonth: thisMonth.transactionCount,
    },
    reported: {
      ventureMonthlyRevenueUsd: roundUsd(ventureRevenue),
      ventureMonthlyOperatingProfitUsd: roundUsd(ventureRevenue - ventureCosts),
      incomeStreamMonthlyRevenueUsd: roundUsd(streamRevenue),
      incomeStreamMonthlyProfitUsd: roundUsd(streamRevenue - streamCosts),
      productiveAssetMonthlyRevenueUsd: roundUsd(assetRevenue),
    },
    estimates: {
      productiveAssetEstimatedValueUsd: roundUsd(assetEstimatedValue),
    },
    portfolio: {
      opportunityCount: (state.opportunities ?? []).length + (state.opportunityAlerts ?? []).filter((alert) => alert.status !== 'dismissed').length,
      activeVentureCount: activeVentures.length,
      incomeStreamCount: streams.length,
      productiveAssetCount: productiveAssets.length,
      activeGoalCount: (state.goals ?? []).filter((goal) => goal.status !== 'completed').length,
      salesPipelineUsd: roundUsd(pipeline),
    },
    recommendations,
    safeguards: {
      financialExecutionAuthorized: false,
      reinvestmentRequiresOwnerApproval: true,
      estimatesExcludedFromVerifiedTotals: true,
      projectedRevenueExcludedFromActualRevenue: true,
    },
  };
}
