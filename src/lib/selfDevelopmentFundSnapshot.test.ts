import test from 'node:test';
import assert from 'node:assert/strict';
import { selfDevelopmentFundSnapshotFromLedger } from './selfDevelopmentFundSnapshot.ts';
import type { BusinessFinancialLedgerTotals } from './businessFinancialLedger.ts';

const totals: BusinessFinancialLedgerTotals = {
  verifiedSettledReceiptsUsd: 1200,
  refundsAndChargebacksUsd: 50,
  providerAndBankFeesUsd: 20,
  operatingExpensesUsd: 100,
  taxObligationsUsd: 80,
  protectedReservesUsd: 150,
  existingCommitmentsUsd: 200,
  pendingEventCount: 2,
  excludedEventCount: 1,
  reconciled: true,
};

test('proposal snapshot maps all deductions from reconciled ledger totals', () => {
  const snapshot = selfDevelopmentFundSnapshotFromLedger(totals);
  assert.deepEqual(snapshot, {
    reconciled: true,
    settledBusinessReceiptsUsd: 1200,
    refundsAndChargebacksUsd: 50,
    providerAndBankFeesUsd: 20,
    operatingExpensesUsd: 100,
    taxObligationsUsd: 80,
    protectedWorkingCapitalAndReservesUsd: 150,
    existingCommitmentsUsd: 200,
  });
});

test('unreconciled ledger cannot create a proposal ceiling', () => {
  const snapshot = selfDevelopmentFundSnapshotFromLedger({ ...totals, reconciled: false });
  assert.equal(snapshot.reconciled, false);
});

test('pending and excluded event counts do not become cash', () => {
  const snapshot = selfDevelopmentFundSnapshotFromLedger(totals);
  assert.equal(snapshot.settledBusinessReceiptsUsd, 1200);
  assert.equal('pendingEventCount' in snapshot, false);
});
