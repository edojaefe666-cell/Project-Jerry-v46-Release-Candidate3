import type { BusinessOpportunity, JerryState, ProductiveAsset } from './types';
export type { ProductiveAsset, ProductiveAssetKind } from './types';
import {
  calculateUnifiedPortfolio,
} from './jerryEngine';
import { calculateUnifiedBusinessRevenueUsd } from './paymentLedger';

export const JERRY_DAILY_REVENUE_TARGET_USD = 1_000;
export const JERRY_MONTHLY_REVENUE_TARGET_USD = 30_000;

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
  productiveAssetMonthlyOperatingProfitUsd: number;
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
  const today = calculateUnifiedBusinessRevenueUsd(state.paymentRecords ?? [], state.transactions ?? [], day, 'day');
  const thisMonth = calculateUnifiedBusinessRevenueUsd(state.paymentRecords ?? [], state.transactions ?? [], day, 'month');
  const allTime = calculateUnifiedBusinessRevenueUsd(state.paymentRecords ?? [], state.transactions ?? [], day, 'all');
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
  // Connect evidence-backed business opportunities to the wealth plan. This is
  // research prioritisation only: no customer contact, purchase, launch or spend.
  const researchCandidates = (state.opportunities ?? [])
    .filter((opportunity) =>
      (opportunity.status === 'investigating' || opportunity.status === 'recommended') &&
      opportunity.evidenceType === 'Verified Market Data' &&
      opportunity.verifiedFacts.length > 0 &&
      opportunity.riskLevel !== 'Elevated'
    )
    .sort((left, right) => {
      const demandRank = (value: BusinessOpportunity['marketDemand']) =>
        value === 'High' ? 0 : value === 'Moderate' ? 1 : 2;
      const riskRank = (value: BusinessOpportunity['riskLevel']) =>
        value === 'Low' ? 0 : value === 'Moderate' ? 1 : 2;
      return demandRank(left.marketDemand) - demandRank(right.marketDemand) ||
        riskRank(left.riskLevel) - riskRank(right.riskLevel) ||
        left.startupCostUsd - right.startupCostUsd ||
        left.title.localeCompare(right.title);
    });
  const priorityOpportunity = researchCandidates[0];
  if (priorityOpportunity) {
    recommendations.push({
      id: `validate-opportunity-${priorityOpportunity.id}`,
      priority: priorityOpportunity.marketDemand === 'High' ? 'high' : 'medium',
      area: 'revenue',
      title: `Validate the opportunity: ${priorityOpportunity.title}`,
      rationale: 'This opportunity has recorded verified market facts, non-elevated risk and a demand signal; its return remains an estimate until customers actually pay.',
      nextAction: 'Prepare a no-cost validation brief: verify the source facts, define one target customer, compare alternatives, calculate unit economics and write a testable offer. Do not contact customers, publish, purchase or commit funds without the relevant owner approval.',
      estimatedCostUsd: 0,
      requiresOwnerApproval: false,
      evidence: priorityOpportunity.verifiedFacts.slice(0, 5),
    });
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
      productiveAssetMonthlyOperatingProfitUsd: roundUsd(assetRevenue - assetCosts),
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

/**
 * A reconciled, owner-scoped financial snapshot used only to estimate a
 * proposal ceiling. It is not authorization to spend or evidence of custody.
 */
export interface SelfDevelopmentFundSnapshot {
  reconciled: boolean;
  settledBusinessReceiptsUsd: number;
  refundsAndChargebacksUsd: number;
  providerAndBankFeesUsd: number;
  operatingExpensesUsd: number;
  taxObligationsUsd: number;
  protectedWorkingCapitalAndReservesUsd: number;
  existingCommitmentsUsd: number;
  /** Optional owner-configured cap; it never grants execution authority. */
  ownerConfiguredProposalCapUsd?: number;
}

export interface SelfDevelopmentFundAssessment {
  status: 'unavailable_unreconciled' | 'available_for_proposal';
  currency: 'USD';
  availableToProposeUsd: number;
  components: {
    settledBusinessReceiptsUsd: number;
    deductionsUsd: number;
  };
  financialExecutionAuthorized: false;
  requiresExplicitOwnerApproval: true;
  explanation: string;
}

/**
 * Computes a conservative proposal ceiling from a fully reconciled snapshot.
 * Unknown, negative or unreconciled inputs fail closed to zero. The result is
 * never a spend authorization and is not derived from gross revenue alone.
 */
export function assessSelfDevelopmentFund(
  snapshot: SelfDevelopmentFundSnapshot,
): SelfDevelopmentFundAssessment {
  const zero = {
    status: 'unavailable_unreconciled' as const,
    currency: 'USD' as const,
    availableToProposeUsd: 0,
    components: { settledBusinessReceiptsUsd: 0, deductionsUsd: 0 },
    financialExecutionAuthorized: false as const,
    requiresExplicitOwnerApproval: true as const,
    explanation: 'A complete reconciled financial snapshot is required; no upgrade budget is currently available for proposal.',
  };
  const values = [
    snapshot.settledBusinessReceiptsUsd,
    snapshot.refundsAndChargebacksUsd,
    snapshot.providerAndBankFeesUsd,
    snapshot.operatingExpensesUsd,
    snapshot.taxObligationsUsd,
    snapshot.protectedWorkingCapitalAndReservesUsd,
    snapshot.existingCommitmentsUsd,
  ];
  if (!snapshot.reconciled || values.some((value) => !Number.isFinite(value) || value < 0)) return zero;
  if (snapshot.ownerConfiguredProposalCapUsd !== undefined
    && (!Number.isFinite(snapshot.ownerConfiguredProposalCapUsd) || snapshot.ownerConfiguredProposalCapUsd < 0)) return zero;

  const deductions = values.slice(1).reduce((sum, value) => sum + value, 0);
  const reconciledSurplus = Math.max(0, snapshot.settledBusinessReceiptsUsd - deductions);
  const available = Math.min(reconciledSurplus, snapshot.ownerConfiguredProposalCapUsd ?? reconciledSurplus);
  return {
    status: 'available_for_proposal',
    currency: 'USD',
    availableToProposeUsd: roundUsd(available),
    components: {
      settledBusinessReceiptsUsd: roundUsd(snapshot.settledBusinessReceiptsUsd),
      deductionsUsd: roundUsd(deductions),
    },
    financialExecutionAuthorized: false,
    requiresExplicitOwnerApproval: true,
    explanation: 'This is a proposal ceiling only. Every financial commitment still requires a fresh, explicit, scoped owner approval.',
  };
}
