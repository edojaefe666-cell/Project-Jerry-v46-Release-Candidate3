import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPaymentEvent,
  calculateWithdrawableBalance,
  approvePayout,
  recordPayoutSubmission,
  requestPayout,
  verifyPayoutPaid,
  type PaymentRecord,
} from './financialFlowPolicy.ts';

const money = { currency: 'USD', minorUnits: '12500' };
const payment = (): PaymentRecord => ({
  id: 'pay-1', ownerUid: 'owner-1', orderId: 'order-1', provider: 'provider-one',
  amount: money, status: 'draft', providerEventIds: [],
});

test('payment cannot be confirmed before checkout exists', () => {
  assert.throws(() => applyPaymentEvent(payment(), {
    type: 'payment_confirmed', providerEventId: 'evt-1', providerPaymentId: 'pi-1',
    amount: money, signatureVerified: true, accountVerified: true,
  }), /current payment state/);
});

test('provider confirmation requires verified signature, merchant identity and exact amount/currency', () => {
  const pending = applyPaymentEvent(payment(), { type: 'checkout_created', providerPaymentId: 'pi-1' });
  assert.throws(() => applyPaymentEvent(pending, {
    type: 'payment_confirmed', providerEventId: 'evt-1', providerPaymentId: 'pi-1',
    amount: money, signatureVerified: false, accountVerified: true,
  }), /signature and merchant account/);
  assert.throws(() => applyPaymentEvent(pending, {
    type: 'payment_confirmed', providerEventId: 'evt-1', providerPaymentId: 'pi-1',
    amount: { currency: 'USD', minorUnits: '12501' }, signatureVerified: true, accountVerified: true,
  }), /does not match/);
  assert.throws(() => applyPaymentEvent(pending, {
    type: 'payment_confirmed', providerEventId: 'evt-1', providerPaymentId: 'other',
    amount: money, signatureVerified: true, accountVerified: true,
  }), /does not match/);
});

test('duplicate provider webhook event cannot be applied twice', () => {
  const pending = applyPaymentEvent(payment(), { type: 'checkout_created', providerPaymentId: 'pi-1' });
  const confirmed = applyPaymentEvent(pending, {
    type: 'payment_confirmed', providerEventId: 'evt-1', providerPaymentId: 'pi-1',
    amount: money, signatureVerified: true, accountVerified: true,
  });
  assert.throws(() => applyPaymentEvent(confirmed, {
    type: 'payment_confirmed', providerEventId: 'evt-1', providerPaymentId: 'pi-1',
    amount: money, signatureVerified: true, accountVerified: true,
  }), /already been processed/);
});

test('payment must progress through settlement, ledger posting and reconciliation', () => {
  const pending = applyPaymentEvent(payment(), { type: 'checkout_created', providerPaymentId: 'pi-1' });
  const confirmed = applyPaymentEvent(pending, {
    type: 'payment_confirmed', providerEventId: 'evt-1', providerPaymentId: 'pi-1',
    amount: money, signatureVerified: true, accountVerified: true,
  });
  assert.throws(() => applyPaymentEvent(confirmed, { type: 'ledger_posted', journalEntryId: 'je-1' }), /Only independently settled/);
  const settled = applyPaymentEvent(confirmed, {
    type: 'settlement_verified', settlementReference: 'settle-1', amount: money, providerEvidenceVerified: true,
  });
  const posted = applyPaymentEvent(settled, { type: 'ledger_posted', journalEntryId: 'je-1' });
  const reconciled = applyPaymentEvent(posted, { type: 'reconciled', reconciliationReference: 'recon-1' });
  assert.equal(reconciled.status, 'reconciled');
  assert.equal(reconciled.reconciliationReference, 'recon-1');
});

test('payment cannot settle with missing provider evidence or changed currency', () => {
  const pending = applyPaymentEvent(payment(), { type: 'checkout_created', providerPaymentId: 'pi-1' });
  const confirmed = applyPaymentEvent(pending, {
    type: 'payment_confirmed', providerEventId: 'evt-1', providerPaymentId: 'pi-1',
    amount: money, signatureVerified: true, accountVerified: true,
  });
  assert.throws(() => applyPaymentEvent(confirmed, {
    type: 'settlement_verified', settlementReference: 'settle-1', amount: money, providerEvidenceVerified: false,
  }), /evidence/);
  assert.throws(() => applyPaymentEvent(confirmed, {
    type: 'settlement_verified', settlementReference: 'settle-1',
    amount: { currency: 'NGN', minorUnits: '12500' }, providerEvidenceVerified: true,
  }), /evidence/);
});

test('refund requires provider evidence and a journal reversal reference', () => {
  const pending = applyPaymentEvent(payment(), { type: 'checkout_created', providerPaymentId: 'pi-1' });
  const confirmed = applyPaymentEvent(pending, {
    type: 'payment_confirmed', providerEventId: 'evt-1', providerPaymentId: 'pi-1',
    amount: money, signatureVerified: true, accountVerified: true,
  });
  const settled = applyPaymentEvent(confirmed, {
    type: 'settlement_verified', settlementReference: 'settle-1', amount: money, providerEvidenceVerified: true,
  });
  const posted = applyPaymentEvent(settled, { type: 'ledger_posted', journalEntryId: 'je-1' });
  const reconciled = applyPaymentEvent(posted, { type: 'reconciled', reconciliationReference: 'recon-1' });
  assert.throws(() => applyPaymentEvent(reconciled, {
    type: 'refund_verified', refundReference: 'refund-1', reversalJournalEntryId: 'rev-1', providerEvidenceVerified: false,
  }), /refund evidence/);
  assert.equal(applyPaymentEvent(reconciled, {
    type: 'refund_verified', refundReference: 'refund-1', reversalJournalEntryId: 'rev-1', providerEvidenceVerified: true,
  }).status, 'refunded');
});

test('payout cannot exceed reconciled available funds or change currency', () => {
  const base = { id: 'payout-1', ownerUid: 'owner-1', amount: money, destinationReference: 'dest-token-1', idempotencyKey: 'payout-idem-1' };
  assert.throws(() => requestPayout({ payout: base, available: { currency: 'USD', minorUnits: '12499' } }), /exceeds/);
  assert.throws(() => requestPayout({ payout: base, available: { currency: 'NGN', minorUnits: '999999' } }), /currency/);
});

test('payout permits a partial withdrawal within the available balance', () => {
  const payout = requestPayout({
    payout: {
      id: 'payout-partial', ownerUid: 'owner-1',
      amount: { currency: 'USD', minorUnits: '5000' },
      destinationReference: 'dest-token-1', idempotencyKey: 'payout-partial-idem',
    },
    available: { currency: 'USD', minorUnits: '12500' },
  });
  assert.equal(payout.amount.minorUnits, '5000');
  assert.equal(payout.status, 'requested');
});

test('payout requires explicit owner approval before submission and provider evidence before paid', () => {
  const payout = requestPayout({
    payout: { id: 'payout-1', ownerUid: 'owner-1', amount: money, destinationReference: 'dest-token-1', idempotencyKey: 'payout-idem-1' },
    available: money,
  });
  assert.throws(() => recordPayoutSubmission(payout, 'provider-payout-1'), /owner-approved/);
  const approved = approvePayout(payout, 'approval-1');
  const submitted = recordPayoutSubmission(approved, 'provider-payout-1');
  assert.throws(() => verifyPayoutPaid(submitted, {
    providerEventId: 'evt-payout-1', evidenceReference: 'provider-evidence-1', providerEvidenceVerified: false,
  }), /completion must be verified/);
  assert.equal(verifyPayoutPaid(submitted, {
    providerEventId: 'evt-payout-1', evidenceReference: 'provider-evidence-1', providerEvidenceVerified: true,
  }).status, 'paid');
});

test('payout completion cannot be recorded before provider submission', () => {
  const payout = requestPayout({
    payout: { id: 'payout-1', ownerUid: 'owner-1', amount: money, destinationReference: 'dest-token-1', idempotencyKey: 'payout-idem-1' },
    available: money,
  });
  assert.throws(() => verifyPayoutPaid(payout, {
    providerEventId: 'evt-payout-1', evidenceReference: 'provider-evidence-1', providerEvidenceVerified: true,
  }), /Only a submitted/);
});

test('withdrawable cash deducts active reservations from posted ledger cash', () => {
  assert.deepEqual(calculateWithdrawableBalance({
    ledgerCash: { currency: 'USD', minorUnits: '12500' },
    activeReservations: [
      { currency: 'USD', minorUnits: '2500' },
      { currency: 'USD', minorUnits: '1000' },
    ],
  }), { currency: 'USD', minorUnits: '9000' });
});

test('withdrawable cash cannot mix USD and NGN reservations', () => {
  assert.throws(() => calculateWithdrawableBalance({
    ledgerCash: { currency: 'USD', minorUnits: '12500' },
    activeReservations: [{ currency: 'NGN', minorUnits: '5000' }],
  }), /cross-currency netting/);
});

test('withdrawable cash fails closed when active reservations exceed ledger cash', () => {
  assert.throws(() => calculateWithdrawableBalance({
    ledgerCash: { currency: 'NGN', minorUnits: '5000' },
    activeReservations: [{ currency: 'NGN', minorUnits: '5001' }],
  }), /manual review/);
});

test('withdrawable cash supports a zero balance without permitting a zero payout', () => {
  assert.deepEqual(calculateWithdrawableBalance({
    ledgerCash: { currency: 'NGN', minorUnits: '0' },
    activeReservations: [],
  }), { currency: 'NGN', minorUnits: '0' });
  assert.throws(() => requestPayout({
    payout: { id: 'payout-zero', ownerUid: 'owner-1', amount: { currency: 'NGN', minorUnits: '0' }, destinationReference: 'dest-token-1', idempotencyKey: 'payout-zero-idem' },
    available: { currency: 'NGN', minorUnits: '0' },
  }), /positive integer/);
});
