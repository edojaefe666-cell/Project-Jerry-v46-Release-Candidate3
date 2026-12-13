export type VerifiedFxSource =
  | 'official_bank_rate'
  | 'licensed_fx_provider'
  | 'owner_verified_bank_statement';

export interface VerifiedNgnUsdQuote {
  quoteId: string;
  source: VerifiedFxSource;
  /** NGN per USD, represented as a decimal string to avoid floating-point FX math. */
  ngnPerUsd: string;
  observedAt: string;
  validUntil: string;
  verifiedAt: string;
  evidenceReference: string;
  evidenceSha256: string;
}

export interface NgnReceiptValuation {
  currency: 'NGN';
  sourceCurrencyMinor: number;
  targetCurrency: 'USD';
  targetCurrencyMinor: number;
  ngnPerUsd: string;
  quoteId: string;
  source: VerifiedFxSource;
  evidenceReference: string;
  evidenceSha256: string;
  valuedAt: string;
  rounding: 'down_to_nearest_usd_cent';
}

function parsePositiveDecimal(value: string): { numerator: bigint; scale: bigint } {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,11})(?:\.\d{1,12})?$/.test(value)) {
    throw new Error('FX rate must be a positive decimal string with at most 12 fractional digits.');
  }
  const [whole, fraction = ''] = value.split('.');
  const scale = 10n ** BigInt(fraction.length);
  const numerator = BigInt(whole) * scale + BigInt(fraction || '0');
  if (numerator <= 0n) throw new Error('FX rate must be greater than zero.');
  return { numerator, scale };
}

function parseTime(value: string, label: string): number {
  if (typeof value !== 'string' || !value || !Number.isFinite(Date.parse(value))) {
    throw new Error(`Invalid ${label} timestamp.`);
  }
  return Date.parse(value);
}

/**
 * Conservatively values a settled NGN receipt in USD cents.
 *
 * This function does not fetch or trust a market rate. The caller must supply
 * a quote whose source and evidence have already been independently verified.
 * NGN kobo / (NGN per USD) yields USD cents; integer arithmetic rounds down.
 */
export function valueVerifiedNgnReceiptInUsd(input: {
  amountKobo: number;
  occurredAt: string;
  quote: VerifiedNgnUsdQuote;
  now?: string;
  maxQuoteAgeMs?: number;
}): NgnReceiptValuation {
  const { amountKobo, quote } = input;
  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
    throw new Error('NGN receipt amount must be a positive safe integer in kobo.');
  }
  if (!quote || !['official_bank_rate', 'licensed_fx_provider', 'owner_verified_bank_statement'].includes(quote.source)) {
    throw new Error('FX quote source is not an approved evidence category.');
  }
  if (typeof quote.quoteId !== 'string' || !/^[A-Za-z0-9._:-]{1,120}$/.test(quote.quoteId)) {
    throw new Error('Invalid FX quote identifier.');
  }
  if (typeof quote.evidenceReference !== 'string' || !quote.evidenceReference.trim() ||
      quote.evidenceReference.length > 500 ||
      typeof quote.evidenceSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(quote.evidenceSha256)) {
    throw new Error('FX quote requires a verifiable evidence reference and SHA-256 digest.');
  }

  const occurredAt = parseTime(input.occurredAt, 'receipt occurrence');
  const observedAt = parseTime(quote.observedAt, 'FX observation');
  const validUntil = parseTime(quote.validUntil, 'FX quote expiry');
  const verifiedAt = parseTime(quote.verifiedAt, 'FX evidence verification');
  const now = parseTime(input.now ?? new Date().toISOString(), 'valuation');
  const maxQuoteAgeMs = input.maxQuoteAgeMs ?? 24 * 60 * 60 * 1000;
  if (!Number.isSafeInteger(maxQuoteAgeMs) || maxQuoteAgeMs < 0 || maxQuoteAgeMs > 7 * 24 * 60 * 60 * 1000) {
    throw new Error('FX quote age policy is invalid.');
  }
  if (observedAt > occurredAt || validUntil < occurredAt || verifiedAt < observedAt ||
      verifiedAt > now || occurredAt > now || occurredAt - observedAt > maxQuoteAgeMs) {
    throw new Error('FX quote is stale, not yet valid, unverified at valuation time, or outside the receipt time window.');
  }

  const { numerator, scale } = parsePositiveDecimal(quote.ngnPerUsd);
  const usdCents = (BigInt(amountKobo) * scale) / numerator;
  if (usdCents <= 0n || usdCents > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Conservative USD valuation is zero or exceeds the safe integer range.');
  }

  return {
    currency: 'NGN',
    sourceCurrencyMinor: amountKobo,
    targetCurrency: 'USD',
    targetCurrencyMinor: Number(usdCents),
    ngnPerUsd: quote.ngnPerUsd,
    quoteId: quote.quoteId,
    source: quote.source,
    evidenceReference: quote.evidenceReference.trim(),
    evidenceSha256: quote.evidenceSha256,
    valuedAt: new Date(now).toISOString(),
    rounding: 'down_to_nearest_usd_cent',
  };
}
