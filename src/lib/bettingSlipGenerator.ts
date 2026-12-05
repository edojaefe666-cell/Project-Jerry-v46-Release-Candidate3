export type SelectionStatus = 'draft' | 'verified' | 'stale' | 'settled' | 'void';
export type ConfidenceBasis = 'historical-calibration' | 'model-estimate' | 'unverified';

export interface SlipSelection {
  id: string;
  event: string;
  competition?: string;
  kickoffAt?: string;
  market: string;
  pick: string;
  decimalOdds?: number;
  bookmaker?: string;
  oddsCheckedAt?: string;
  status: SelectionStatus;
  confidencePct?: number;
  confidenceBasis: ConfidenceBasis;
  calibrationSampleSize?: number;
  evidenceUrls?: string[];
  result?: 'win' | 'loss' | 'push' | 'void';
}

export interface AccumulatorSummary {
  selectionCount: number;
  combinedDecimalOdds: number;
  rawImpliedProbabilityPct: number;
  warnings: string[];
}

/**
 * Only evidence-backed historical calibration is eligible for a historical
 * confidence threshold. A model-generated percentage is never silently
 * presented as a verified historical win rate.
 */
export function meetsHistoricalConfidenceThreshold(
  selection: SlipSelection,
  thresholdPct = 70,
  minimumSampleSize = 30,
): boolean {
  if (!Number.isFinite(thresholdPct) || thresholdPct < 0 || thresholdPct > 100) return false;
  return selection.confidenceBasis === 'historical-calibration'
    && typeof selection.confidencePct === 'number'
    && Number.isFinite(selection.confidencePct)
    && selection.confidencePct >= thresholdPct
    && typeof selection.calibrationSampleSize === 'number'
    && Number.isInteger(selection.calibrationSampleSize)
    && selection.calibrationSampleSize >= minimumSampleSize
    && Array.isArray(selection.evidenceUrls)
    && selection.evidenceUrls.length > 0;
}

export function calculateAccumulator(
  selections: SlipSelection[],
  options: { correlatedEvents?: boolean } = {},
): AccumulatorSummary {
  if (selections.length === 0) throw new Error('Add at least one selection.');
  if (selections.length > 20) throw new Error('A slip can contain at most 20 selections.');

  let combinedDecimalOdds = 1;
  for (const selection of selections) {
    const odds = selection.decimalOdds;
    if (typeof odds !== 'number' || !Number.isFinite(odds) || odds <= 1 || odds > 1000) {
      throw new Error(`Valid decimal odds are required for: ${selection.event} — ${selection.pick}`);
    }
    if (selection.status === 'stale' || selection.status === 'settled' || selection.status === 'void') {
      throw new Error(`Selection is not bookable in its current state: ${selection.event}`);
    }
    combinedDecimalOdds *= odds;
  }

  const warnings = [
    'Combined odds and implied probability are calculations, not a prediction or guarantee.',
    'The raw accumulator probability assumes independent selections; correlated events can make it misleading.',
    'Recheck every market and price with the bookmaker before manually placing a bet.',
  ];
  if (options.correlatedEvents) {
    warnings.push('Potentially correlated selections were flagged; do not interpret the raw probability as calibrated.');
  }
  if (selections.some((item) => item.confidenceBasis !== 'historical-calibration')) {
    warnings.push('At least one selection uses a model estimate or has no verified historical calibration.');
  }
  return {
    selectionCount: selections.length,
    combinedDecimalOdds: Number(combinedDecimalOdds.toFixed(4)),
    rawImpliedProbabilityPct: Number((100 / combinedDecimalOdds).toFixed(2)),
    warnings,
  };
}

/** Build a readable, copyable list; this is not a bookmaker booking code. */
export function buildCopyableSlip(selections: SlipSelection[]): string {
  if (selections.length === 0) throw new Error('Add at least one selection.');
  return [
    'JERRY — MANUAL BETSLIP CHECKLIST',
    ...selections.map((item, index) =>
      `${index + 1}. ${item.event}${item.competition ? ` (${item.competition})` : ''}\n   Market: ${item.market}\n   Pick: ${item.pick}\n   Decimal odds: ${item.decimalOdds ?? 'not supplied'}\n   Status: ${item.status}`,
    ),
    '',
    'Not a SportyBet booking code. Confirm fixtures, markets and odds in SportyBet, then create the accumulator there yourself.',
  ].join('\n');
}

/** Gross return is a neutral calculator only; no stake is suggested or submitted. */
export function calculateGrossReturn(stake: number, combinedDecimalOdds: number): number {
  if (!Number.isFinite(stake) || stake < 0) throw new Error('Stake must be a finite, non-negative number.');
  if (!Number.isFinite(combinedDecimalOdds) || combinedDecimalOdds <= 1) {
    throw new Error('Combined decimal odds must be greater than 1.');
  }
  return Number((stake * combinedDecimalOdds).toFixed(2));
}
