import test from 'node:test';
import assert from 'node:assert/strict';
import { FlutterwavePayoutClient, hashPayoutDestination } from './flutterwavePayout.ts';

function response(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ status: status < 400 ? 'success' : 'error', data }), {
    status, headers: { 'content-type': 'application/json' },
  });
}

test('beneficiary creation is followed by exact provider-returned destination validation', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const client = new FlutterwavePayoutClient({
    secretKey: 'test-secret',
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init: init ?? {} });
      return response({ id: 123, account_number: '0123456789', bank_code: '044', full_name: 'Ada Example', bank_name: 'Test Bank' });
    },
  });
  const beneficiary = await client.createBeneficiary({
    accountBank: '044', accountNumber: '0123456789', beneficiaryName: 'Ada Example', currency: 'NGN',
  });
  assert.equal(beneficiary.id, '123');
  assert.match(calls[0].url, /v3\/beneficiaries$/);
  assert.equal((JSON.parse(String(calls[0].init.body)) as Record<string, unknown>).currency, 'NGN');
});

test('fresh beneficiary lookup returns the current provider destination for fingerprint comparison', async () => {
  const client = new FlutterwavePayoutClient({
    secretKey: 'test-secret',
    fetchImpl: async () => response({
      id: 123, account_number: '0123456789', bank_code: '044',
      full_name: 'Ada Example', bank_name: 'Test Bank',
    }),
  });
  const beneficiary = await client.getBeneficiary('123');
  assert.equal(beneficiary.id, '123');
  assert.equal(beneficiary.bank_code, '044');
  assert.equal(beneficiary.account_number, '0123456789');
});

test('fresh beneficiary lookup rejects malformed provider bank codes', async () => {
  const client = new FlutterwavePayoutClient({
    secretKey: 'test-secret',
    fetchImpl: async () => response({
      id: 123, account_number: '0123456789', bank_code: 'BAD',
      full_name: 'Ada Example',
    }),
  });
  await assert.rejects(client.getBeneficiary('123'), /incomplete or does not match/);
});

test('beneficiary verification rejects changed bank, account or name', async () => {
  const client = new FlutterwavePayoutClient({
    secretKey: 'test-secret',
    fetchImpl: async () => response({ id: 123, account_number: '9999999999', bank_code: '044', full_name: 'Ada Example' }),
  });
  await assert.rejects(client.fetchBeneficiary('123', {
    accountBank: '044', accountNumber: '0123456789', beneficiaryName: 'Ada Example',
  }), /do not exactly match/);
});

test('transfer submission uses exact amount, currency and a unique merchant reference', async () => {
  let body: Record<string, unknown> | undefined;
  const client = new FlutterwavePayoutClient({
    secretKey: 'test-secret',
    fetchImpl: async (_url, init) => {
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return response({
        id: 456, reference: 'jerry-payout-12345678', status: 'NEW',
        currency: 'NGN', amount: 12.34, account_number: '0123456789', bank_code: '044', full_name: 'Ada Example',
      });
    },
  });
  const transfer = await client.createTransfer({
    beneficiaryId: '123', amountMinorUnits: '1234', currency: 'NGN',
    reference: 'jerry-payout-12345678', narration: 'Jerry payout test',
  });
  assert.equal(body?.amount, 12.34);
  assert.equal(body?.debit_currency, 'NGN');
  assert.equal(body?.reference, 'jerry-payout-12345678');
  assert.equal(transfer.status, 'NEW');
});

test('transfer verification rejects currency, amount and reference mismatches', async () => {
  const client = new FlutterwavePayoutClient({
    secretKey: 'test-secret',
    fetchImpl: async () => response({
      id: 456, reference: 'jerry-payout-12345678', status: 'SUCCESSFUL',
      currency: 'USD', amount: 12.34, account_number: '0123456789', bank_code: '044', full_name: 'Ada Example',
    }),
  });
  await assert.rejects(client.fetchTransfer('456', {
    reference: 'jerry-payout-12345678', currency: 'NGN', amountMinorUnits: '1234',
  }), /does not match/);
});

test('reference lookup detects duplicates instead of selecting one arbitrarily', async () => {
  const item = {
    id: 456, reference: 'jerry-payout-12345678', status: 'PENDING',
    currency: 'NGN', amount: 12.34,
  };
  const client = new FlutterwavePayoutClient({
    secretKey: 'test-secret',
    fetchImpl: async () => response([item, { ...item, id: 457 }]),
  });
  await assert.rejects(client.fetchTransferByReference({
    reference: 'jerry-payout-12345678', currency: 'NGN', amountMinorUnits: '1234',
  }), /Multiple Flutterwave transfers/);
});

test('destination fingerprint is stable and never returns raw bank details', () => {
  const first = hashPayoutDestination({
    accountNumber: '0123456789', bankCode: '044', beneficiaryName: 'Ada Example',
  });
  const second = hashPayoutDestination({
    accountNumber: '0123456789', bankCode: '044', beneficiaryName: ' ADA   EXAMPLE ',
  });
  assert.equal(first, second);
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.equal(first.includes('0123456789'), false);
});
