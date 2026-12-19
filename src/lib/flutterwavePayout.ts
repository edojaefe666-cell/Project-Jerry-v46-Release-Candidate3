import { createHash } from 'node:crypto';

type Currency = 'USD' | 'NGN';
type JsonRecord = Record<string, unknown>;

export type FlutterwaveBeneficiary = {
  id: string;
  account_number: string;
  bank_code: string;
  full_name: string;
  bank_name?: string;
};

export type FlutterwaveTransfer = {
  id: string;
  reference: string;
  status: 'NEW' | 'PENDING' | 'SUCCESSFUL' | 'FAILED' | 'UNKNOWN';
  currency: Currency;
  amountMinorUnits: string;
  accountNumber: string;
  bankCode: string;
  fullName: string;
  completeMessage: string;
};

function record(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {};
}
function requiredText(value: unknown, field: string, max = 200): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error(`Flutterwave ${field} is invalid.`);
  }
  return value.trim();
}
function amountToMinorUnits(value: unknown): string {
  const raw = typeof value === 'number' && Number.isFinite(value) ? String(value) : value;
  if (typeof raw !== 'string' || !/^(0|[1-9][0-9]*)(?:\.[0-9]{1,2})?$/.test(raw)) {
    throw new Error('Flutterwave transfer amount is malformed.');
  }
  const [whole, fraction = ''] = raw.split('.');
  return (BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2))).toString();
}
function amountToDecimal(minor: string): number {
  if (!/^[1-9][0-9]*$/.test(minor)) throw new Error('Transfer amount must be positive minor units.');
  const value = BigInt(minor);
  const major = Number(value) / 100;
  if (!Number.isFinite(major) || !Number.isSafeInteger(Number(value)) ||
      amountToMinorUnits(major) !== minor) {
    throw new Error('Transfer amount cannot be represented exactly by the provider API.');
  }
  return major;
}
function status(value: unknown): FlutterwaveTransfer['status'] {
  const normalized = String(value ?? '').toUpperCase();
  if (normalized === 'NEW' || normalized === 'PENDING' || normalized === 'SUCCESSFUL' || normalized === 'FAILED') return normalized;
  return 'UNKNOWN';
}

export function hashPayoutDestination(input: {
  accountNumber: string; bankCode: string; beneficiaryName: string;
}): string {
  return createHash('sha256').update(JSON.stringify({
    accountNumber: input.accountNumber.trim(),
    bankCode: input.bankCode.trim(),
    beneficiaryName: input.beneficiaryName.trim().replace(/\s+/g, ' ').toUpperCase(),
  })).digest('hex');
}

export class FlutterwavePayoutClient {
  private readonly secretKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;

  constructor(input: { secretKey: string; fetchImpl?: typeof fetch; timeoutMs?: number }) {
    this.secretKey = requiredText(input.secretKey, 'secret key', 512);
    this.fetchImpl = input.fetchImpl ?? fetch;
    this.timeoutMs = input.timeoutMs ?? 10000;
    if (!Number.isSafeInteger(this.timeoutMs) || this.timeoutMs < 1000 || this.timeoutMs > 30000) {
      throw new Error('Flutterwave payout timeout must be between 1 and 30 seconds.');
    }
  }

  private async request(path: string, init: RequestInit): Promise<JsonRecord> {
    const response = await this.fetchImpl('https://api.flutterwave.com/v3' + path, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.secretKey}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    let payload: JsonRecord;
    try { payload = record(await response.json()); }
    catch { throw new Error('Flutterwave payout API returned an unreadable response.'); }
    if (!response.ok || payload.status !== 'success') {
      throw new Error(`Flutterwave payout API rejected the request (HTTP ${response.status}).`);
    }
    return payload;
  }

  async createBeneficiary(input: {
    accountBank: string; accountNumber: string; beneficiaryName: string;
    currency: Currency; bankName?: string;
  }): Promise<FlutterwaveBeneficiary> {
    const accountBank = requiredText(input.accountBank, 'bank code', 32);
    const accountNumber = requiredText(input.accountNumber, 'account number', 64);
    const beneficiaryName = requiredText(input.beneficiaryName, 'beneficiary name', 200);
    if (!/^\d{2,12}$/.test(accountBank) || !/^[A-Za-z0-9-]{4,64}$/.test(accountNumber)) {
      throw new Error('Bank code or account number format is invalid.');
    }
    const payload = await this.request('/beneficiaries', {
      method: 'POST',
      body: JSON.stringify({
        account_bank: accountBank, account_number: accountNumber,
        beneficiary_name: beneficiaryName, currency: input.currency,
        ...(input.bankName ? { bank_name: requiredText(input.bankName, 'bank name', 120) } : {}),
      }),
    });
    return this.parseBeneficiary(payload.data, { accountBank, accountNumber, beneficiaryName });
  }

  async getBeneficiary(id: string): Promise<FlutterwaveBeneficiary> {
    if (!/^[1-9][0-9]*$/.test(id)) throw new Error('Flutterwave beneficiary ID is invalid.');
    const payload = await this.request(`/beneficiaries/${encodeURIComponent(id)}`, { method: 'GET' });
    const data = record(payload.data);
    const returnedId = requiredText(String(data.id ?? ''), 'beneficiary ID', 32);
    const accountNumber = requiredText(data.account_number, 'beneficiary account number', 64);
    const bankCode = requiredText(data.bank_code, 'beneficiary bank code', 32);
    const fullName = requiredText(data.full_name, 'beneficiary name', 200);
    if (returnedId !== id || !/^[A-Za-z0-9-]{4,64}$/.test(accountNumber) ||
        !/^\\d{2,12}$/.test(bankCode)) {
      throw new Error('Flutterwave beneficiary response is incomplete or does not match the requested ID.');
    }
    return {
      id: returnedId, account_number: accountNumber, bank_code: bankCode, full_name: fullName,
      ...(typeof data.bank_name === 'string' ? { bank_name: data.bank_name } : {}),
    };
  }

  async fetchBeneficiary(id: string, expected: {
    accountBank: string; accountNumber: string; beneficiaryName: string;
  }): Promise<FlutterwaveBeneficiary> {
    if (!/^[1-9][0-9]*$/.test(id)) throw new Error('Flutterwave beneficiary ID is invalid.');
    const payload = await this.request(`/beneficiaries/${encodeURIComponent(id)}`, { method: 'GET' });
    return this.parseBeneficiary(payload.data, expected, id);
  }

  private parseBeneficiary(value: unknown, expected: {
    accountBank: string; accountNumber: string; beneficiaryName: string;
  }, expectedId?: string): FlutterwaveBeneficiary {
    const data = record(value);
    const id = requiredText(String(data.id ?? ''), 'beneficiary ID', 32);
    const accountNumber = requiredText(data.account_number, 'beneficiary account number', 64);
    const bankCode = requiredText(data.bank_code, 'beneficiary bank code', 32);
    const fullName = requiredText(data.full_name, 'beneficiary name', 200);
    const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').toUpperCase();
    if (!/^[1-9][0-9]*$/.test(id) || (expectedId && id !== expectedId) ||
        accountNumber !== expected.accountNumber || bankCode !== expected.accountBank ||
        normalize(fullName) !== normalize(expected.beneficiaryName)) {
      throw new Error('Flutterwave beneficiary details do not exactly match the submitted destination.');
    }
    return {
      id, account_number: accountNumber, bank_code: bankCode, full_name: fullName,
      ...(typeof data.bank_name === 'string' ? { bank_name: data.bank_name } : {}),
    };
  }

  async createTransfer(input: {
    beneficiaryId: string; amountMinorUnits: string; currency: Currency;
    reference: string; narration: string;
  }): Promise<FlutterwaveTransfer> {
    if (!/^[1-9][0-9]*$/.test(input.beneficiaryId)) throw new Error('Verified beneficiary ID is required.');
    const reference = requiredText(input.reference, 'unique transfer reference', 64);
    if (!/^[A-Za-z0-9-]{8,64}$/.test(reference)) throw new Error('Transfer reference format is invalid.');
    const payload = await this.request('/transfers', {
      method: 'POST',
      body: JSON.stringify({
        beneficiary: Number(input.beneficiaryId),
        amount: amountToDecimal(input.amountMinorUnits),
        currency: input.currency,
        debit_currency: input.currency,
        reference,
        narration: requiredText(input.narration, 'transfer narration', 120),
      }),
    });
    return this.parseTransfer(payload.data, { reference, currency: input.currency, amountMinorUnits: input.amountMinorUnits });
  }

  async fetchTransferByReference(input: {
    reference: string; currency: Currency; amountMinorUnits: string;
  }): Promise<FlutterwaveTransfer | null> {
    const reference = requiredText(input.reference, 'transfer reference', 64);
    const payload = await this.request('/transfers?reference=' + encodeURIComponent(reference), { method: 'GET' });
    const rows = Array.isArray(payload.data) ? payload.data : [];
    const matches = rows.map(record).filter((row) => String(row.reference ?? '') === reference);
    if (matches.length === 0) return null;
    if (matches.length !== 1) throw new Error('Multiple Flutterwave transfers match the supposedly unique reference; manual review required.');
    return this.parseTransfer(matches[0], input);
  }

  async fetchTransfer(id: string, expected: {
    reference: string; currency: Currency; amountMinorUnits: string;
  }): Promise<FlutterwaveTransfer> {
    if (!/^[1-9][0-9]*$/.test(id)) throw new Error('Flutterwave transfer ID is invalid.');
    const payload = await this.request(`/transfers/${encodeURIComponent(id)}`, { method: 'GET' });
    return this.parseTransfer(payload.data, expected, id);
  }

  private parseTransfer(value: unknown, expected: {
    reference: string; currency: Currency; amountMinorUnits: string;
  }, expectedId?: string): FlutterwaveTransfer {
    const data = record(value);
    const id = requiredText(String(data.id ?? ''), 'transfer ID', 32);
    const reference = requiredText(data.reference, 'transfer reference', 64);
    const currency = requiredText(data.currency, 'transfer currency', 3) as Currency;
    const amountMinorUnits = amountToMinorUnits(data.amount);
    const normalizedStatus = status(data.status);
    if (!/^[1-9][0-9]*$/.test(id) || (expectedId && id !== expectedId) ||
        reference !== expected.reference || currency !== expected.currency ||
        amountMinorUnits !== expected.amountMinorUnits) {
      throw new Error('Flutterwave transfer identity, amount or currency does not match the canonical payout request.');
    }
    return {
      id, reference, status: normalizedStatus, currency, amountMinorUnits,
      accountNumber: String(data.account_number ?? ''),
      bankCode: String(data.bank_code ?? ''),
      fullName: String(data.full_name ?? ''),
      completeMessage: String(data.complete_message ?? ''),
    };
  }
}
