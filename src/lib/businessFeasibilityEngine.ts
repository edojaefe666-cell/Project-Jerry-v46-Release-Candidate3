export interface BusinessFeasibilityInputs {
  currency: string;
  startupCost: number;
  monthlyFixedCosts: number;
  pricePerUnit: number;
  variableCostPerUnit: number;
  expectedMonthlyUnits: number;
  availableCapital: number;
  /** Optional owner-supplied processor fee and effective tax assumptions (0..1). */
  paymentFeeRate?: number;
  effectiveTaxRate?: number;
  /** Scenario multipliers are explicit assumptions, not market facts. */
  scenarioMultipliers?: { downside: number; base: number; upside: number };
}
export interface BusinessScenario {
  name: 'downside' | 'base' | 'upside';
  monthlyUnits: number;
  monthlyRevenue: number;
  monthlyVariableCosts: number;
  monthlyGrossProfit: number;
  monthlyOperatingProfit: number;
  monthlyPaymentFees: number;
  estimatedTax: number;
  estimatedNetOperatingProfit: number;
  startupPaybackMonths: number | null;
}
export interface BusinessFeasibility {
  currency: string;
  assumptions: BusinessFeasibilityInputs;
  scenarios: BusinessScenario[];
  unitEconomics: {
    contributionPerUnit: number;
    contributionMargin: number;
    breakEvenUnits: number | null;
    breakEvenRevenue: number | null;
  };
  capitalAssessment: {
    startupCostWithinAvailableCapital: boolean;
    capitalShortfall: number;
    initialCapitalCoverage: number;
  };
  assessment: 'potentially_viable_under_base_assumptions' | 'not_viable_under_base_assumptions' | 'insufficient_unit_economics';
  evidenceStatus: 'owner_supplied_assumptions_modelled_not_verified';
  limitations: string[];
}
const DEFAULT_MULTIPLIERS = { downside: 0.6, base: 1, upside: 1.4 };
const MAX_MONEY_INPUT = 1_000_000_000_000;
const MAX_MONTHLY_UNITS = 1_000_000;
const MAX_SAFE_CURRENCY_VALUE = Number.MAX_SAFE_INTEGER / 100;
function safeCurrency(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= MAX_SAFE_CURRENCY_VALUE;
}
function finiteNonNegative(value: number, maximum = MAX_MONEY_INPUT): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= maximum;
}
function round(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
/**
 * Deterministic feasibility calculator. It models owner-supplied assumptions only;
 * it does not discover prices, validate demand, or forecast guaranteed returns.
 */
export function evaluateBusinessFeasibility(input: BusinessFeasibilityInputs): BusinessFeasibility {
  if (!input || typeof input.currency !== 'string' || !/^[A-Z]{3}$/.test(input.currency) ||
      !finiteNonNegative(input.startupCost) || !finiteNonNegative(input.monthlyFixedCosts) ||
      !finiteNonNegative(input.pricePerUnit) || !finiteNonNegative(input.variableCostPerUnit) ||
      !finiteNonNegative(input.expectedMonthlyUnits, MAX_MONTHLY_UNITS) || !finiteNonNegative(input.availableCapital) ||
      (input.paymentFeeRate !== undefined && (!Number.isFinite(input.paymentFeeRate) || input.paymentFeeRate < 0 || input.paymentFeeRate > 1)) ||
      (input.effectiveTaxRate !== undefined && (!Number.isFinite(input.effectiveTaxRate) || input.effectiveTaxRate < 0 || input.effectiveTaxRate > 1))) {
    throw new Error('Business feasibility assumptions are invalid.');
  }
  const multipliers = input.scenarioMultipliers ?? DEFAULT_MULTIPLIERS;
  if (!multipliers || !finiteNonNegative(multipliers.downside) ||
      !finiteNonNegative(multipliers.base) || !finiteNonNegative(multipliers.upside) ||
      multipliers.downside > 10 || multipliers.base > 10 || multipliers.upside > 10) {
    throw new Error('Business scenario multipliers must be between zero and ten.');
  }
  const paymentFeeRate = input.paymentFeeRate ?? 0;
  const effectiveTaxRate = input.effectiveTaxRate ?? 0;
  const contribution = input.pricePerUnit - input.variableCostPerUnit - input.pricePerUnit * paymentFeeRate;
  const margin = input.pricePerUnit > 0 ? contribution / input.pricePerUnit : 0;
  const breakEvenUnits = contribution > 0 ? Math.ceil(input.monthlyFixedCosts / contribution) : null;
  const scenarios: BusinessScenario[] = (['downside', 'base', 'upside'] as const).map((name) => {
    const monthlyUnits = input.expectedMonthlyUnits * multipliers[name];
    const monthlyRevenue = monthlyUnits * input.pricePerUnit;
    const monthlyVariableCosts = monthlyUnits * input.variableCostPerUnit;
    const monthlyPaymentFees = monthlyRevenue * paymentFeeRate;
    const monthlyGrossProfit = monthlyRevenue - monthlyVariableCosts - monthlyPaymentFees;
    const monthlyOperatingProfit = monthlyGrossProfit - input.monthlyFixedCosts;
    const estimatedTax = Math.max(0, monthlyOperatingProfit) * effectiveTaxRate;
    const estimatedNetOperatingProfit = monthlyOperatingProfit - estimatedTax;
    const startupPaybackMonths = estimatedNetOperatingProfit > 0
      ? input.startupCost / estimatedNetOperatingProfit : null;
    if (!Number.isFinite(monthlyUnits) ||
        ![monthlyRevenue, monthlyVariableCosts, monthlyPaymentFees, monthlyGrossProfit,
          monthlyOperatingProfit, estimatedTax, estimatedNetOperatingProfit].every(safeCurrency) ||
        (startupPaybackMonths !== null && (!Number.isFinite(startupPaybackMonths) || startupPaybackMonths > MAX_SAFE_CURRENCY_VALUE))) {
      throw new Error('Business scenario arithmetic exceeded supported numeric limits or safe currency precision.');
    }
    return {
      name,
      monthlyUnits: round(monthlyUnits),
      monthlyRevenue: round(monthlyRevenue),
      monthlyVariableCosts: round(monthlyVariableCosts),
      monthlyGrossProfit: round(monthlyGrossProfit),
      monthlyOperatingProfit: round(monthlyOperatingProfit),
      monthlyPaymentFees: round(monthlyPaymentFees),
      estimatedTax: round(estimatedTax),
      estimatedNetOperatingProfit: round(estimatedNetOperatingProfit),
      startupPaybackMonths: startupPaybackMonths === null ? null : round(startupPaybackMonths),
    };
  });
  const base = scenarios.find((scenario) => scenario.name === 'base')!;
  const capitalShortfall = Math.max(0, input.startupCost - input.availableCapital);
  const initialCapitalCoverage = input.startupCost === 0 ? 1 : input.availableCapital / input.startupCost;
  const breakEvenRevenue = breakEvenUnits === null ? null : breakEvenUnits * input.pricePerUnit;
  if (![contribution, margin, capitalShortfall, initialCapitalCoverage].every(Number.isFinite) || initialCapitalCoverage > MAX_SAFE_CURRENCY_VALUE ||
      (breakEvenUnits !== null && !Number.isSafeInteger(breakEvenUnits)) ||
      (breakEvenRevenue !== null && !safeCurrency(breakEvenRevenue))) {
    throw new Error('Business feasibility arithmetic exceeded supported numeric limits or safe currency precision.');
  }
  return {
    currency: input.currency,
    assumptions: { ...input, scenarioMultipliers: { ...multipliers } },
    scenarios,
    unitEconomics: {
      contributionPerUnit: round(contribution),
      contributionMargin: round(margin * 100),
      breakEvenUnits,
      breakEvenRevenue: breakEvenRevenue === null ? null : round(breakEvenRevenue),
    },
    capitalAssessment: {
      startupCostWithinAvailableCapital: capitalShortfall === 0,
      capitalShortfall: round(capitalShortfall),
      initialCapitalCoverage: round(initialCapitalCoverage),
    },
    assessment: contribution <= 0 ? 'insufficient_unit_economics'
      : base.monthlyOperatingProfit > 0 ? 'potentially_viable_under_base_assumptions'
      : 'not_viable_under_base_assumptions',
    evidenceStatus: 'owner_supplied_assumptions_modelled_not_verified',
    limitations: [
      'All prices, costs, sales volumes and capital amounts are owner-supplied assumptions, not verified market data.',
      'Scenario multipliers are illustrative sensitivities, not probability-weighted forecasts.',
      'Tax is a simplified owner-supplied effective-rate estimate; actual tax treatment and jurisdictional rules are not determined.',
      'Payment fees are modelled only when an owner-supplied fee rate is provided; refunds, chargebacks, financing, working capital, seasonality and capacity constraints remain excluded.',
      'A positive modelled operating result does not establish customer demand, legal compliance or commercial viability.',
      'Payback is a simple startup-cost-to-monthly-operating-profit calculation and is not a cash-flow forecast.',
    ],
  };
}
