import { createHash } from 'node:crypto';

export type FlutterwaveSettlementAllocation = {
  provider: 'flutterwave';
  providerAccountRef: string;
  providerAccountId: string;
  providerSettlementRef: string;
  providerTransactionRef: string;
  providerTransactionId: string;
  providerSettlementStatus: 'completed';
  grossMinorUnits: string;
  appFeeMinorUnits: string;
  merchantFeeMinorUnits: string;
  stampDutyMinorUnits: string;
  chargebackMinorUnits: string;
  refundMinorUnits: string;
  feeMinorUnits: string;
  netMinorUnits: string;
  currency: 'USD' | 'NGN';
  evidenceSha256: string;
};

type SettlementTransaction = {
  id?: string | number;
  tx_ref?: string;
  status?: string;
  currency?: string;
  charged_amount?: string | number;
  settlement_amount?: string | number;
  app_fee?: string | number;
  merchant_fee?: string | number;
  stampduty_charge?: string | number;
  chargeback?: string | number;
  refund?: string | number;
};

type FlutterwaveSettlement = {
  id?: string | number;
  account_id?: string | number;
  status?: string;
  currency?: string;
  transactions?: SettlementTransaction[];
};

function amountToMinorUnits(value: unknown, field: string): bigint {
  const raw = typeof value === 'number' && Number.isFinite(value) ? String(value) : value;
  if (typeof raw !== 'string' || !/^(0|[1-9][0-9]*)(?:\\.[0-9]{1,2})?$/.test(raw)) {
    throw new Error(`Flutterwave settlement ${field} is not a valid two-decimal amount.`);
  }
  const [whole, fraction = ''] = raw.split('.');
  return BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** Validate one transaction allocation within an independently fetched settlement. */
export function validateFlutterwaveSettlementAllocation(input: {
  settlement: FlutterwaveSettlement;
  expectedAccountId: string;
  expectedAccountRef: string;
  expectedTransactionRef: string;
  expectedTransactionId: string;
  expectedAmountMinorUnits: string;
  expectedCurrency: 'USD' | 'NGN';
}): FlutterwaveSettlementAllocation {
  const { settlement } = input;
  if (!input.expectedAccountId.trim() || !input.expectedAccountRef.trim()) {
    throw new Error('Configured Flutterwave merchant account identity is required.');
  }
  if (String(settlement.account_id ?? '') !== input.expectedAccountId) {
    throw new Error('Settlement belongs to a different Flutterwave merchant account.');
  }
  if (String(settlement.status ?? '').toLowerCase() !== 'completed') {
    throw new Error('Flutterwave settlement is not completed.');
  }
  if (settlement.currency !== input.expectedCurrency || !['USD', 'NGN'].includes(settlement.currency ?? '')) {
    throw new Error('Settlement currency does not match the payment order currency.');
  }
  if (!/^[1-9][0-9]*$/.test(input.expectedAmountMinorUnits)) {
    throw new Error('Expected payment amount must be positive integer minor units.');
  }
  const settlementId = String(settlement.id ?? '');
  if (!/^[1-9][0-9]*$/.test(settlementId)) throw new Error('Flutterwave settlement reference is invalid.');
  const matches = (settlement.transactions ?? []).filter((tx) => tx.tx_ref === input.expectedTransactionRef);
  if (matches.length !== 1) throw new Error('Settlement must contain exactly one matching payment transaction.');
  const transaction = matches[0];
  if (String(transaction.id ?? '') !== input.expectedTransactionId) {
    throw new Error('Settlement transaction ID does not match the verified payment.');
  }
  if (transaction.status !== 'successful') throw new Error('Settlement transaction is not successful.');
  if (transaction.currency !== input.expectedCurrency) throw new Error('Settlement transaction currency mismatch.');

  const gross = amountToMinorUnits(transaction.charged_amount, 'charged_amount');
  const expectedGross = BigInt(input.expectedAmountMinorUnits);
  if (gross !== expectedGross) throw new Error('Settlement transaction gross amount does not match the canonical payment order.');
  const net = amountToMinorUnits(transaction.settlement_amount, 'settlement_amount');
  const appFee = amountToMinorUnits(transaction.app_fee ?? 0, 'app_fee');
  const merchantFee = amountToMinorUnits(transaction.merchant_fee ?? 0, 'merchant_fee');
  const stampDuty = amountToMinorUnits(transaction.stampduty_charge ?? 0, 'stampduty_charge');
  const chargeback = amountToMinorUnits(transaction.chargeback ?? 0, 'chargeback');
  const refund = amountToMinorUnits(transaction.refund ?? 0, 'refund');
  const fees = appFee + merchantFee + stampDuty;
  if (gross !== fees + chargeback + refund + net) {
    throw new Error('Settlement transaction gross, fees, refunds, chargebacks and net do not reconcile.');
  }
  if (net <= 0n || fees > gross || chargeback + refund >= gross) {
    throw new Error('Settlement transaction does not produce a positive net settlement.');
  }

  return {
    provider: 'flutterwave',
    providerAccountRef: input.expectedAccountRef,
    providerAccountId: input.expectedAccountId,
    providerSettlementRef: settlementId,
    providerTransactionRef: input.expectedTransactionRef,
    providerTransactionId: input.expectedTransactionId,
    providerSettlementStatus: 'completed',
    grossMinorUnits: gross.toString(),
    appFeeMinorUnits: appFee.toString(),
    merchantFeeMinorUnits: merchantFee.toString(),
    stampDutyMinorUnits: stampDuty.toString(),
    chargebackMinorUnits: chargeback.toString(),
    refundMinorUnits: refund.toString(),
    feeMinorUnits: fees.toString(),
    netMinorUnits: net.toString(),
    currency: input.expectedCurrency,
    evidenceSha256: createHash('sha256').update(canonicalJson(settlement)).digest('hex'),
  };
}

/** Fetch settlement evidence directly from Flutterwave; callers must never supply a client-authored settlement payload. */
export async function fetchFlutterwaveSettlement(input: {
  secretKey: string;
  settlementId: string;
  fetchImpl?: typeof fetch;
}): Promise<FlutterwaveSettlement> {
  if (!input.secretKey.trim() || !/^[1-9][0-9]*$/.test(input.settlementId)) {
    throw new Error('A Flutterwave secret and valid settlement ID are required.');
  }
  const response = await (input.fetchImpl ?? fetch)(
    `https://api.flutterwave.com/v3/settlements/${input.settlementId}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${input.secretKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok) throw new Error(`Flutterwave settlement verification failed with HTTP ${response.status}.`);
  const payload = await response.json() as { status?: unknown; data?: unknown };
  if (payload.status !== 'success' || !payload.data || typeof payload.data !== 'object') {
    throw new Error('Flutterwave returned an invalid settlement verification response.');
  }
  return payload.data as FlutterwaveSettlement;
}
