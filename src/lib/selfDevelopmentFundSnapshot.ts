import type { BusinessFinancialLedgerTotals } from './businessFinancialLedger.ts';
import type { SelfDevelopmentFundSnapshot } from './wealthEngine.ts';

/**
 * Converts one authoritative, owner-scoped ledger summary into the conservative
 * proposal-only budget snapshot. No client balances or owner cap are accepted.
 * The returned ceiling is not payment authority or proof of available bank cash.
 */
export function selfDevelopmentFundSnapshotFromLedger(
  totals: BusinessFinancialLedgerTotals,
): SelfDevelopmentFundSnapshot {
  return {
    reconciled: totals.reconciled === true,
    settledBusinessReceiptsUsd: totals.verifiedSettledReceiptsUsd,
    refundsAndChargebacksUsd: totals.refundsAndChargebacksUsd,
    providerAndBankFeesUsd: totals.providerAndBankFeesUsd,
    operatingExpensesUsd: totals.operatingExpensesUsd,
    taxObligationsUsd: totals.taxObligationsUsd,
    protectedWorkingCapitalAndReservesUsd: totals.protectedReservesUsd,
    existingCommitmentsUsd: totals.existingCommitmentsUsd,
  };
}
