const MAX_PG_BIGINT = 9223372036854775807n;

export function parseWalletJournalReviewId(value: unknown): string | null {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,18}$/.test(value)) return null;
  try {
    const parsed = BigInt(value);
    return parsed <= MAX_PG_BIGINT ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function isValidWalletJournalReviewLimit(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 1 && value <= 50;
}
