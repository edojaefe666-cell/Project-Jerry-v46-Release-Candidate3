import type { BusinessFinancialLedgerTotals } from './businessFinancialLedger.ts';
import type { SelfDevelopmentFundSnapshot } from './wealthEngine.ts';

/**
 * Project only reconciled database-derived totals into the proposal calculator.
 * The resulting snapshot is an accounting ceiling, never execution authority.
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
