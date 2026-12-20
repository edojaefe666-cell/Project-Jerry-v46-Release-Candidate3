export type Money = {
  currency: string;
  /** Canonical non-negative integer in the currency's minor unit (e.g. cents). */
  minorUnits: string;
};

export type PaymentStatus =
  | 'draft'
  | 'checkout_pending'
  | 'provider_confirmed'
  | 'settled'
  | 'ledger_posted'
  | 'reconciled'
  | 'failed'
  | 'cancelled'
  | 'refunded'
  | 'disputed';

export interface PaymentRecord {
  id: string;
  ownerUid: string;
  orderId: string;
  provider: string;
  amount: Money;
  status: PaymentStatus;
  providerPaymentId?: string;
  providerEventIds: string[];
  settlementReference?: string;
  journalEntryId?: string;
  reconciliationReference?: string;
  refundReference?: string;
  reversalJournalEntryId?: string;
  disputeReference?: string;
}

export type PaymentEvent =
  | { type: 'checkout_created'; providerPaymentId: string }
  | { type: 'payment_confirmed'; providerEventId: string; providerPaymentId: string; amount: Money; signatureVerified: boolean; accountVerified: boolean }
  | { type: 'settlement_verified'; settlementReference: string; amount: Money; providerEvidenceVerified: boolean }
  | { type: 'ledger_posted'; journalEntryId: string }
  | { type: 'reconciled'; reconciliationReference: string }
  | { type: 'failed' }
  | { type: 'cancelled' }
  | { type: 'refund_verified'; refundReference: string; reversalJournalEntryId: string; providerEvidenceVerified: boolean }
  | { type: 'dispute_opened'; disputeReference: string };

export type PayoutStatus = 'requested' | 'approved' | 'submitted' | 'paid' | 'failed' | 'cancelled';

export interface PayoutRecord {
  id: string;
  ownerUid: string;
  amount: Money;
  destinationReference: string;
  idempotencyKey: string;
  status: PayoutStatus;
  approvalId?: string;
  providerPayoutId?: string;
  providerEventId?: string;
  paidEvidenceReference?: string;
}

function assertMoney(money: Money, allowZero = false): void {
  if (!money || !/^[A-Z]{3}$/.test(money.currency) ||
      typeof money.minorUnits !== 'string' ||
      !/^(0|[1-9][0-9]*)$/.test(money.minorUnits) ||
      (allowZero ? BigInt(money.minorUnits) < 0n : BigInt(money.minorUnits) <= 0n)) {
    throw new Error('Money must use an ISO currency code and a positive integer minor-unit amount.');
  }
}

function sameMoney(a: Money, b: Money): boolean {
  return a.currency === b.currency && a.minorUnits === b.minorUnits;
}

function required(value: string | undefined, label: string): string {
  const clean = value?.trim();
  if (!clean || clean.length > 256) throw new Error(label + ' is required.');
  return clean;
}

/**
 * Pure state-transition policy. Call only from trusted server code after the
 * provider adapter has verified raw webhook/API evidence. Never call from a
 * client route using client-supplied "verified" booleans.
 */
export function applyPaymentEvent(record: PaymentRecord, event: PaymentEvent): PaymentRecord {
  if (!record.id || !record.ownerUid || !record.orderId || !record.provider) {
    throw new Error('Payment record identity is incomplete.');
  }
  assertMoney(record.amount);

  if (event.type === 'checkout_created') {
    if (record.status !== 'draft') throw new Error('Checkout can only be created from a draft payment.');
    return { ...record, status: 'checkout_pending', providerPaymentId: required(event.providerPaymentId, 'Provider payment reference') };
  }

  if (event.type === 'payment_confirmed') {
    const eventId = required(event.providerEventId, 'Provider event ID');
    // Check durable event identity before state so a replay is consistently
    // identified as a duplicate even after the first delivery advanced state.
    if (record.providerEventIds.includes(eventId)) throw new Error('Provider event has already been processed.');
    if (record.status !== 'checkout_pending') throw new Error('Provider confirmation is not valid in the current payment state.');
    if (!event.signatureVerified || !event.accountVerified) throw new Error('Provider signature and merchant account must be verified.');
    if (event.providerPaymentId !== record.providerPaymentId || !sameMoney(event.amount, record.amount)) {
      throw new Error('Provider payment identity, amount or currency does not match the order.');
    }
    return { ...record, status: 'provider_confirmed', providerEventIds: [...record.providerEventIds, eventId] };
  }

  if (event.type === 'settlement_verified') {
    if (record.status !== 'provider_confirmed') throw new Error('Only a provider-confirmed payment can settle.');
    if (!event.providerEvidenceVerified || !sameMoney(event.amount, record.amount)) {
      throw new Error('Independent provider settlement evidence and exact amount/currency are required.');
    }
    return { ...record, status: 'settled', settlementReference: required(event.settlementReference, 'Settlement reference') };
  }

  if (event.type === 'ledger_posted') {
    if (record.status !== 'settled') throw new Error('Only independently settled funds can be posted to the financial ledger.');
    return { ...record, status: 'ledger_posted', journalEntryId: required(event.journalEntryId, 'Journal entry ID') };
  }

  if (event.type === 'reconciled') {
    if (record.status !== 'ledger_posted' || !record.journalEntryId || !record.settlementReference) {
      throw new Error('A settled payment with a posted journal entry is required before reconciliation.');
    }
    return { ...record, status: 'reconciled', reconciliationReference: required(event.reconciliationReference, 'Reconciliation reference') };
  }

  if (event.type === 'failed' || event.type === 'cancelled') {
    if (record.status !== 'draft' && record.status !== 'checkout_pending') {
      throw new Error('A confirmed or settled payment cannot be silently failed or cancelled.');
    }
    return { ...record, status: event.type };
  }

  if (event.type === 'refund_verified') {
    if (record.status !== 'reconciled' && record.status !== 'disputed') {
      throw new Error('Only a reconciled or disputed payment can be refunded.');
    }
    if (!event.providerEvidenceVerified) throw new Error('Provider refund evidence must be verified.');
    return {
      ...record,
      status: 'refunded',
      refundReference: required(event.refundReference, 'Refund reference'),
      reversalJournalEntryId: required(event.reversalJournalEntryId, 'Reversal journal entry ID'),
    };
  }

  if (event.type === 'dispute_opened') {
    if (record.status !== 'provider_confirmed' && record.status !== 'settled' &&
        record.status !== 'ledger_posted' && record.status !== 'reconciled') {
      throw new Error('A dispute can only be attached to a provider-confirmed payment.');
    }
    return { ...record, status: 'disputed', disputeReference: required(event.disputeReference, 'Dispute reference') };
  }

  return assertNever(event);
}

/**
 * Compute spendable cash only from the caller's independently reconciled,
 * posted ledger cash balance. Active reservations are deducted before a new
 * payout is evaluated; currencies are never converted or netted together.
 */
export function calculateWithdrawableBalance(input: {
  ledgerCash: Money;
  activeReservations: Money[];
}): Money {
  const currency = input.ledgerCash?.currency;
  const ledgerUnits = input.ledgerCash?.minorUnits;
  if (!currency || !/^[A-Z]{3}$/.test(currency) ||
      typeof ledgerUnits !== 'string' || !/^(0|[1-9][0-9]*)$/.test(ledgerUnits)) {
    throw new Error('Reconciled ledger cash must use a currency code and non-negative integer minor units.');
  }
  let reserved = 0n;
  for (const reservation of input.activeReservations) {
    if (!reservation || reservation.currency !== currency) {
      throw new Error('Payout reservations must use the exact ledger currency; cross-currency netting is forbidden.');
    }
    if (typeof reservation.minorUnits !== 'string' || !/^(0|[1-9][0-9]*)$/.test(reservation.minorUnits)) {
      throw new Error('Payout reservations must use non-negative integer minor units.');
    }
    reserved += BigInt(reservation.minorUnits);
  }
  const available = BigInt(ledgerUnits) - reserved;
  if (available < 0n) {
    throw new Error('Active payout reservations exceed reconciled ledger cash; manual review is required.');
  }
  return { currency, minorUnits: available.toString() };
}

export function requestPayout(input: {
  payout: Omit<PayoutRecord, 'status'>;
  available: Money;
}): PayoutRecord {
  assertMoney(input.payout.amount);
  // A reconciled available balance of zero is valid state; it simply cannot fund a positive payout.\n  assertMoney(input.available, true);
  if (!input.payout.ownerUid || !input.payout.id || !input.payout.idempotencyKey) {
    throw new Error('Payout owner, ID and idempotency key are required.');
  }
  required(input.payout.destinationReference, 'Verified payout destination reference');
  if (input.payout.amount.currency !== input.available.currency) {
    throw new Error('Payout currency must match the reconciled available balance.');
  }
  if (BigInt(input.payout.amount.minorUnits) > BigInt(input.available.minorUnits)) {
    throw new Error('Payout exceeds the reconciled available balance.');
  }
  return { ...input.payout, status: 'requested' };
}

export function approvePayout(payout: PayoutRecord, approvalId: string): PayoutRecord {
  if (payout.status !== 'requested') throw new Error('Only a requested payout can be approved.');
  return { ...payout, status: 'approved', approvalId: required(approvalId, 'Owner approval ID') };
}

/** Records a provider submission response; it does not itself initiate a transfer. */
export function recordPayoutSubmission(payout: PayoutRecord, providerPayoutId: string): PayoutRecord {
  if (payout.status !== 'approved' || !payout.approvalId) {
    throw new Error('An explicitly owner-approved payout is required before provider submission.');
  }
  return { ...payout, status: 'submitted', providerPayoutId: required(providerPayoutId, 'Provider payout ID') };
}

/** Mark paid only after a trusted adapter verifies provider-side completion evidence. */
export function verifyPayoutPaid(payout: PayoutRecord, input: {
  providerEventId: string;
  evidenceReference: string;
  providerEvidenceVerified: boolean;
}): PayoutRecord {
  if (payout.status !== 'submitted' || !payout.providerPayoutId) {
    throw new Error('Only a submitted provider payout can be marked paid.');
  }
  if (!input.providerEvidenceVerified) throw new Error('Provider-side payout completion must be verified.');
  return {
    ...payout,
    status: 'paid',
    providerEventId: required(input.providerEventId, 'Provider payout event ID'),
    paidEvidenceReference: required(input.evidenceReference, 'Provider payout completion evidence'),
  };
}

function assertNever(value: never): never {
  throw new Error('Unsupported financial event: ' + String(value));
}
