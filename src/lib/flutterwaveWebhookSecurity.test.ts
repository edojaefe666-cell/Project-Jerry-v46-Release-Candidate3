import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchFlutterwaveVerifiedTransaction, validateFlutterwaveVerifiedTransaction, verifyFlutterwaveWebhookSecretHash, type FlutterwaveExpectedPayment, type FlutterwaveVerifiedTransaction } from './flutterwaveWebhookSecurity.ts';

const expected: FlutterwaveExpectedPayment = {
  transactionId: '987654321', orderReference: 'd8f6bb84-4a47-47f1-a765-4f18b78b2db1',
  amountMinorUnits: '125050', currency: 'USD', merchantAccountId: '17321',
};
const transaction = (): FlutterwaveVerifiedTransaction => ({
  id: 987654321, tx_ref: expected.orderReference, status: 'successful',
  currency: 'USD', amount: '1250.50', account_id: 17321,
});

test('accepts only a matching configured Flutterwave verif-hash', () => {
  assert.equal(verifyFlutterwaveWebhookSecretHash('private-test-hash', 'private-test-hash'), true);
  assert.equal(verifyFlutterwaveWebhookSecretHash(undefined, 'private-test-hash'), false);
  assert.equal(verifyFlutterwaveWebhookSecretHash('private-test-hash', undefined), false);
  assert.equal(verifyFlutterwaveWebhookSecretHash('wrong', 'private-test-hash'), false);
  assert.equal(verifyFlutterwaveWebhookSecretHash('x'.repeat(513), 'x'.repeat(513)), false);
});

test('accepts independently verified exact transaction, account, amount and currency', () => {
  assert.deepEqual(validateFlutterwaveVerifiedTransaction({ expected, transaction: transaction() }), {
    transactionId: '987654321', orderReference: expected.orderReference,
    amountMinorUnits: '125050', currency: 'USD',
  });
});

test('rejects non-success, wrong reference, wrong currency and wrong merchant account', () => {
  assert.throws(() => validateFlutterwaveVerifiedTransaction({ expected, transaction: { ...transaction(), status: 'pending' } }), /not successful/);
  assert.throws(() => validateFlutterwaveVerifiedTransaction({ expected, transaction: { ...transaction(), tx_ref: 'other' } }), /reference/);
  assert.throws(() => validateFlutterwaveVerifiedTransaction({ expected, transaction: { ...transaction(), currency: 'NGN' } }), /currency/);
  assert.throws(() => validateFlutterwaveVerifiedTransaction({ expected, transaction: { ...transaction(), account_id: 17322 } }), /merchant account/);
});

test('rejects underpayment, overpayment, malformed amounts and mismatched transaction IDs', () => {
  assert.throws(() => validateFlutterwaveVerifiedTransaction({ expected, transaction: { ...transaction(), amount: '1250.49' } }), /amount/);
  assert.throws(() => validateFlutterwaveVerifiedTransaction({ expected, transaction: { ...transaction(), amount: '1250.51' } }), /amount/);
  assert.throws(() => validateFlutterwaveVerifiedTransaction({ expected, transaction: { ...transaction(), amount: '1e4' } }), /amount/);
  assert.throws(() => validateFlutterwaveVerifiedTransaction({ expected, transaction: { ...transaction(), id: 987654322 } }), /transaction ID/);
});

test('rejects malformed canonical order expectations', () => {
  assert.throws(() => validateFlutterwaveVerifiedTransaction({
    expected: { ...expected, amountMinorUnits: '1250.50' }, transaction: transaction(),
  }), /Expected canonical/);
});

test('queries Flutterwave verification API using the server secret and transaction ID', async () => {
  let requestUrl = '';
  let request: RequestInit | undefined;
  const result = await fetchFlutterwaveVerifiedTransaction({
    secretKey: 'server-test-secret',
    transactionId: '987654321',
    fetchImpl: async (url, init) => {
      requestUrl = String(url);
      request = init;
      return new Response(JSON.stringify({ status: 'success', data: transaction() }), {
        status: 200, headers: { 'content-type': 'application/json' },
      });
    },
  });
  assert.equal(requestUrl, 'https://api.flutterwave.com/v3/transactions/987654321/verify');
  assert.equal((request?.headers as Record<string, string>).Authorization, 'Bearer server-test-secret');
  assert.equal(result.id, 987654321);
});

test('does not treat provider API errors as verified payments', async () => {
  await assert.rejects(fetchFlutterwaveVerifiedTransaction({
    secretKey: 'secret', transactionId: '987654321',
    fetchImpl: async () => new Response('{}', { status: 503 }),
  }), /HTTP 503/);
  await assert.rejects(fetchFlutterwaveVerifiedTransaction({
    secretKey: 'secret', transactionId: '987654321',
    fetchImpl: async () => new Response(JSON.stringify({ status: 'error' }), { status: 200 }),
  }), /did not return a confirmed transaction/);
});
