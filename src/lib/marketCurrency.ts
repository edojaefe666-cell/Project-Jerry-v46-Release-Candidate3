export interface DatedFxRate {
  /** USD received for one unit of source currency. */
  usdPerUnit: number;
  /** YYYY-MM-DD date the rate applies to. */
  rateDate: string;
  /** Exact source page/API URL supporting this rate. */
  sourceUrl: string;
}
export interface MarketPriceObservation {
  amount: number;
  currency: string;
  label: string;
  sourceUrl: string;
}
export interface UsdPriceComparison {
  label: string;
  originalAmount: number;
  originalCurrency: string;
  estimatedAmountUsd: number;
  fxRateUsdPerUnit: number;
  fxRateDate: string;
  fxSourceUrl: string;
  priceSourceUrl: string;
  evidenceStatus: 'converted_using_supplied_dated_fx_rate_not_independently_verified';
}
const ISO_CURRENCY = /^[A-Z]{3}$/;
const MAX_AMOUNT = 1_000_000_000_000;
export function isIsoCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function validHttpsUrl(value: string): boolean {
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password; }
  catch { return false; }
}
/**
 * Converts a cited market-price observation using an explicitly supplied dated FX rate.
 * usdPerUnit means USD for one unit of the observed currency; this avoids ambiguous quote direction.
 */
export function convertMarketPriceToUsd(
  observation: MarketPriceObservation,
  rate: DatedFxRate,
  asOfDate: string,
): UsdPriceComparison {
  if (!observation || !Number.isFinite(observation.amount) || observation.amount < 0 || observation.amount > MAX_AMOUNT ||
      typeof observation.currency !== 'string' || !ISO_CURRENCY.test(observation.currency) ||
      typeof observation.label !== 'string' || !observation.label.trim() || observation.label.length > 180 ||
      !validHttpsUrl(observation.sourceUrl)) throw new Error('Market price observation is invalid.');
  if (!rate || !Number.isFinite(rate.usdPerUnit) || rate.usdPerUnit <= 0 || rate.usdPerUnit > 1_000_000 ||
      typeof rate.rateDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(rate.rateDate) ||
      !validHttpsUrl(rate.sourceUrl)) throw new Error('Dated FX rate is invalid.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate) || !Number.isFinite(Date.parse(asOfDate + 'T00:00:00Z'))) {
    throw new Error('FX comparison date is invalid.');
  }
  const rateTime = Date.parse(rate.rateDate + 'T00:00:00Z');
  const asOfTime = Date.parse(asOfDate + 'T00:00:00Z');
  if (!Number.isFinite(rateTime) || rate.rateDate > asOfDate || asOfTime - rateTime > 7 * 86_400_000) {
    throw new Error('FX rate must be no more than seven days old and cannot be future-dated.');
  }
  const converted = observation.amount * rate.usdPerUnit;
  if (!Number.isFinite(converted) || converted > MAX_AMOUNT) throw new Error('Converted USD price is outside supported bounds.');
  return {
    label: observation.label.trim(),
    originalAmount: observation.amount,
    originalCurrency: observation.currency,
    estimatedAmountUsd: Math.round((converted + Number.EPSILON) * 100) / 100,
    fxRateUsdPerUnit: rate.usdPerUnit,
    fxRateDate: rate.rateDate,
    fxSourceUrl: rate.sourceUrl,
    priceSourceUrl: observation.sourceUrl,
    evidenceStatus: 'converted_using_supplied_dated_fx_rate_not_independently_verified',
  };
}
