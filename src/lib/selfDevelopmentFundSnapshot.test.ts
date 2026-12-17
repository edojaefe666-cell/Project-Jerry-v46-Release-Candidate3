import test from 'node:test';
import assert from 'node:assert/strict';
import { selfDevelopmentFundSnapshotFromLedger } from './selfDevelopmentFundSnapshot.ts';

test('maps only authoritative reconciled ledger totals into proposal budget inputs', () => {
  const snapshot = selfDevelopmentFundSnapshotFromLedger({
    verifiedSettledReceiptsUsd: 1200,
    refundsAndChargebacksUsd: 50,
    providerAndBankFeesUsd: 10,
    operatingExpensesUsd: 200,
    taxObligationsUsd: 100,
    protectedReservesUsd: 300,
    existingCommitmentsUsd: 40,
    pendingEventCount: 1,
    excludedEventCount: 0,
    reconciled: true,
  });
  assert.deepEqual(snapshot, {
    reconciled: true,
    settledBusinessReceiptsUsd: 1200,
    refundsAndChargebacksUsd: 50,
    providerAndBankFeesUsd: 10,
    operatingExpensesUsd: 200,
    taxObligationsUsd: 100,
    protectedWorkingCapitalAndReservesUsd: 300,
    existingCommitmentsUsd: 40,
  });
});

test('unreconciled ledger can never supply a proposal ceiling', () => {
  const snapshot = selfDevelopmentFundSnapshotFromLedger({
    verifiedSettledReceiptsUsd: 1200,
    refundsAndChargebacksUsd: 0,
    providerAndBankFeesUsd: 0,
    operatingExpensesUsd: 0,
    taxObligationsUsd: 0,
    protectedReservesUsd: 0,
    existingCommitmentsUsd: 0,
    pendingEventCount: 0,
    excludedEventCount: 0,
    reconciled: false,
  });
  assert.equal(snapshot.reconciled, false);
});
