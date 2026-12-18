export interface CoinbaseSpotResponse {
  data?: { base?: string; currency?: string; amount?: string };
}

export interface BtcUsdValuation {
  usdValue: number;
  usdValuationAt: string;
  usdValuationSource: 'Coinbase BTC-USD spot API';
  btcUsdSpot: number;
}

/** Parse a live BTC/USD spot quote. No fallback price is ever fabricated. */
export function createBtcUsdValuation(
  amountBtc: number,
  response: CoinbaseSpotResponse,
  capturedAt: string,
): BtcUsdValuation | null {
  const spot = Number(response.data?.amount);
  const timestamp = Date.parse(capturedAt);
  if (!Number.isFinite(amountBtc) || amountBtc <= 0 ||
      response.data?.base !== 'BTC' || response.data?.currency !== 'USD' ||
      typeof response.data.amount !== 'string' || !/^\d+(?:\.\d+)?$/.test(response.data.amount) ||
      !Number.isFinite(spot) || spot <= 0 ||
      !Number.isFinite(timestamp) || timestamp <= 0) return null;
  const usdValue = Math.round(amountBtc * spot * 100) / 100;
  if (!Number.isFinite(usdValue) || usdValue <= 0) return null;
  return {
    usdValue,
    usdValuationAt: new Date(timestamp).toISOString(),
    usdValuationSource: 'Coinbase BTC-USD spot API',
    btcUsdSpot: spot,
  };
}
