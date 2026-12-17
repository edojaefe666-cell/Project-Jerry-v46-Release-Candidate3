import { evaluateBusinessFeasibility, type BusinessFeasibility, type BusinessFeasibilityInputs } from './businessFeasibilityEngine.ts';
import type { MarketValidationReport } from './marketValidationSpecialist.ts';

export interface MarketPriceBenchmark {
  label: string;
  observedPriceUsd: number;
  ownerPriceUsd: number;
  differenceUsd: number;
  differencePercent: number | null;
  sourceUrl: string;
  fxSourceUrl: string;
  fxRateDate: string;
  evidenceStatus: 'source_lead_and_supplied_fx_not_independently_verified';
}
export interface MarketFeasibilityBridgeResult {
  feasibility: BusinessFeasibility;
  ownerPricePreserved: boolean;
  selectedMarketBenchmark?: MarketPriceBenchmark;
  marketEvidence: {
    sourceCount: number;
    evidenceStatus: MarketValidationReport['evidenceStatus'];
    pricingCoverage: MarketValidationReport['sections'][number]['coverage'];
    pricingSourceUrls: string[];
    caveat: string;
  };
  financialExecutionAuthorized: false;
}

/**
 * Joins market research to deterministic owner-input feasibility modelling.
 * A market price only replaces pricePerUnit when the owner explicitly selects its index.
 * It never authorizes spending, borrowing, purchases, investments or transactions.
 */
export function buildMarketFeasibilityBridge(
  report: MarketValidationReport,
  ownerInputs: BusinessFeasibilityInputs,
  selectedPriceObservationIndex?: number,
): MarketFeasibilityBridgeResult {
  if (!report || report.currency !== 'USD' || !Array.isArray(report.convertedPriceObservations) ||
      !Array.isArray(report.sections) || !Array.isArray(report.sources)) {
    throw new Error('A valid USD market-validation report is required.');
  }
  const pricingSection = report.sections.find((section) => section.category === 'pricing');
  let benchmark: MarketPriceBenchmark | undefined;
  let modelInputs = { ...ownerInputs };
  if (selectedPriceObservationIndex !== undefined) {
    if (!Number.isInteger(selectedPriceObservationIndex) || selectedPriceObservationIndex < 0 ||
        selectedPriceObservationIndex >= report.convertedPriceObservations.length) {
      throw new Error('Selected market price observation does not exist.');
    }
    const observation = report.convertedPriceObservations[selectedPriceObservationIndex];
    if (!observation || !Number.isFinite(observation.estimatedAmountUsd) || observation.estimatedAmountUsd < 0 ||
        !observation.priceSourceUrl.startsWith('https://') || !observation.fxSourceUrl.startsWith('https://')) {
      throw new Error('Selected market price observation is invalid.');
    }
    const ownerPriceUsd = ownerInputs.pricePerUnit;
    const differenceUsd = Math.round((observation.estimatedAmountUsd - ownerPriceUsd + Number.EPSILON) * 100) / 100;
    benchmark = {
      label: observation.label,
      observedPriceUsd: observation.estimatedAmountUsd,
      ownerPriceUsd,
      differenceUsd,
      differencePercent: ownerPriceUsd > 0 ? Math.round((differenceUsd / ownerPriceUsd) * 10000) / 100 : null,
      sourceUrl: observation.priceSourceUrl,
      fxSourceUrl: observation.fxSourceUrl,
      fxRateDate: observation.fxRateDate,
      evidenceStatus: 'source_lead_and_supplied_fx_not_independently_verified',
    };
    modelInputs = { ...ownerInputs, pricePerUnit: observation.estimatedAmountUsd };
  }
  const feasibility = evaluateBusinessFeasibility(modelInputs);
  return {
    feasibility,
    ownerPricePreserved: selectedPriceObservationIndex === undefined,
    ...(benchmark ? { selectedMarketBenchmark: benchmark } : {}),
    marketEvidence: {
      sourceCount: report.sourceCount,
      evidenceStatus: report.evidenceStatus,
      pricingCoverage: pricingSection?.coverage ?? 'no_source_leads',
      pricingSourceUrls: pricingSection?.sourceUrls ?? [],
      caveat: 'Market evidence and exchange rates are research inputs, not verified sales, achievable prices, forecasts or legal advice. Owner must review source geography, product comparability, date, taxes, fees and local costs.',
    },
    financialExecutionAuthorized: false,
  };
}
