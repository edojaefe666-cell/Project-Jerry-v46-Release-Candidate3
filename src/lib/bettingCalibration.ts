export type SettledResult = 'win' | 'loss' | 'push' | 'void';

export interface SettledPrediction {
  id: string;
  event: string;
  market: string;
  pick: string;
  result: SettledResult;
  settledAt: string;
  evidenceUrls?: string[];
}

export interface CalibrationReport {
  totalSettled: number;
  sampleSize: number;
  wins: number;
  losses: number;
  pushes: number;
  voids: number;
  hitRatePct: number | null;
  wilsonLowerBoundPct: number | null;
  thresholdPct: number;
  confidenceLevel: 0.9 | 0.95 | 0.99;
  minimumSampleSize: number;
  qualifiesForHistoricalThreshold: boolean;
  window: { from?: string; to?: string };
  evidenceUrls: string[];
  warnings: string[];
}

const Z_VALUES = { 0.9: 1.6448536269514722, 0.95: 1.959963984540054, 0.99: 2.5758293035489004 } as const;

function validDate(value: string, field: string): number {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) throw new Error(`${field} must be a valid date/time.`);
  return time;
}

/** Wilson score lower bound; conservative evidence gate for historical hit rate. */
export function wilsonLowerBound(
  successes: number,
  sampleSize: number,
  confidenceLevel: 0.9 | 0.95 | 0.99 = 0.95,
): number | null {
  if (!Number.isInteger(successes) || !Number.isInteger(sampleSize)
    || sampleSize < 0 || successes < 0 || successes > sampleSize) {
    throw new Error('Calibration counts must be valid non-negative integers.');
  }
  if (sampleSize === 0) return null;
  const z = Z_VALUES[confidenceLevel];
  const p = successes / sampleSize;
  const z2 = z * z;
  const denominator = 1 + z2 / sampleSize;
  const center = p + z2 / (2 * sampleSize);
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * sampleSize)) / sampleSize);
  return Number((Math.max(0, (center - margin) / denominator) * 100).toFixed(2));
}

/**
 * Summarises only settled outcomes in the requested time window. Pushes and
 * voids are reported but excluded from the win-rate denominator. A 70% claim
 * requires both the configured sample size and a 95% Wilson lower bound above
 * the threshold, plus at least one auditable evidence URL.
 */
export function buildCalibrationReport(
  predictions: readonly SettledPrediction[],
  options: {
    thresholdPct?: number;
    minimumSampleSize?: number;
    confidenceLevel?: 0.9 | 0.95 | 0.99;
    from?: string;
    to?: string;
  } = {},
): CalibrationReport {
  const thresholdPct = options.thresholdPct ?? 70;
  const minimumSampleSize = options.minimumSampleSize ?? 30;
  const confidenceLevel = options.confidenceLevel ?? 0.95;
  if (!Number.isFinite(thresholdPct) || thresholdPct < 0 || thresholdPct > 100) {
    throw new Error('Threshold must be between 0 and 100.');
  }
  if (!Number.isSafeInteger(minimumSampleSize) || minimumSampleSize < 1) {
    throw new Error('Minimum sample size must be a positive integer.');
  }
  const fromTime = options.from ? validDate(options.from, 'from') : Number.NEGATIVE_INFINITY;
  const toTime = options.to ? validDate(options.to, 'to') : Number.POSITIVE_INFINITY;
  if (fromTime > toTime) throw new Error('Calibration window start must not be after its end.');

  const ids = new Set<string>();
  let wins = 0, losses = 0, pushes = 0, voids = 0;
  const evidence = new Set<string>();
  for (const prediction of predictions) {
    if (!prediction.id.trim() || ids.has(prediction.id)) {
      throw new Error('Every settled prediction must have a unique, non-empty id.');
    }
    ids.add(prediction.id);
    const settledTime = validDate(prediction.settledAt, 'settledAt');
    if (settledTime < fromTime || settledTime > toTime) continue;
    if (prediction.result === 'win') wins++;
    else if (prediction.result === 'loss') losses++;
    else if (prediction.result === 'push') pushes++;
    else if (prediction.result === 'void') voids++;
    else throw new Error('Unsupported settled result.');
    for (const candidate of prediction.evidenceUrls ?? []) {
      try {
        const url = new URL(candidate);
        if (url.protocol === 'https:' || url.protocol === 'http:') evidence.add(url.toString());
      } catch {
        // Ignore malformed evidence; it cannot support a historical claim.
      }
    }
  }

  const sampleSize = wins + losses;
  const hitRatePct = sampleSize ? Number((wins / sampleSize * 100).toFixed(2)) : null;
  const wilsonLowerBoundPct = wilsonLowerBound(wins, sampleSize, confidenceLevel);
  const qualifiesForHistoricalThreshold = sampleSize >= minimumSampleSize
    && wilsonLowerBoundPct !== null
    && wilsonLowerBoundPct >= thresholdPct
    && evidence.size > 0;
  const warnings = [
    'Historical hit rate describes this recorded sample; it does not guarantee future outcomes.',
    'Pushes and voids are reported separately and excluded from the win/loss denominator.',
    'A qualifying result is not proof that future fixtures have the same probability.',
  ];
  if (sampleSize < minimumSampleSize) warnings.push('Insufficient win/loss sample size for the historical threshold.');
  if (!evidence.size) warnings.push('No valid evidence URL was supplied; the report cannot qualify for a historical threshold.');
  if (wilsonLowerBoundPct !== null && wilsonLowerBoundPct < thresholdPct) {
    warnings.push('The conservative Wilson lower bound is below the requested threshold.');
  }

  return {
    totalSettled: wins + losses + pushes + voids,
    sampleSize,
    wins,
    losses,
    pushes,
    voids,
    hitRatePct,
    wilsonLowerBoundPct,
    thresholdPct,
    confidenceLevel,
    minimumSampleSize,
    qualifiesForHistoricalThreshold,
    window: { ...(options.from ? { from: options.from } : {}), ...(options.to ? { to: options.to } : {}) },
    evidenceUrls: [...evidence].sort(),
    warnings,
  };
}
