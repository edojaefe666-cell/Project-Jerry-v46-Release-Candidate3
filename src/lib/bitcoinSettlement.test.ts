import test from 'node:test';
import assert from 'node:assert/strict';
import { validateIncomingBitcoinPayment, validateBitcoinSettlementOutputs } from './bitcoinSettlement.ts';

const hash = 'a'.repeat(64);
const address = 'bc1qexampleconfiguredaddress';
const base = {
  txHash: hash,
  amountBtc: 0.001,
  receivingAddresses: [address],
  transaction: { txid: hash, vout: [{ scriptpubkey_address: address, value: 100000 }] },
};

test('accepts only the exact BTC amount paid to a configured workspace address', () => {
  assert.deepEqual(validateIncomingBitcoinPayment(base), { valid: true, receivedSatoshis: 100000, receivingAddress: address });
});

test('rejects a confirmed transaction paying an unrelated address', () => {
  const result = validateIncomingBitcoinPayment({ ...base, transaction: { ...base.transaction, vout: [{ scriptpubkey_address: 'bc1qattacker', value: 100000 }] } });
  assert.equal(result.valid, false);
  assert.match(result.reason ?? '', /pays 0 satoshis/);
});

test('rejects amount inflation and transaction-hash substitution', () => {
  assert.equal(validateIncomingBitcoinPayment({ ...base, amountBtc: 0.002 }).valid, false);
  assert.equal(validateIncomingBitcoinPayment({ ...base, txHash: 'b'.repeat(64) }).valid, false);
});

test('rejects missing receiving addresses and malformed output values', () => {
  assert.equal(validateIncomingBitcoinPayment({ ...base, receivingAddresses: [] }).valid, false);
  assert.equal(validateIncomingBitcoinPayment({ ...base, transaction: { ...base.transaction, vout: [{ scriptpubkey_address: address, value: 1.5 }] } }).valid, false);
});

test('returns the single historical receiving address when multiple addresses are configured', () => {
  const result = validateIncomingBitcoinPayment({
    ...base,
    receivingAddresses: [address, 'bc1qsecondconfiguredaddress'],
  });
  assert.equal(result.valid, true);
  assert.equal(result.receivingAddress, address);
});

test('rejects a payment split across multiple configured receiving addresses', () => {
  const secondAddress = 'bc1qsecondconfiguredaddress';
  const result = validateIncomingBitcoinPayment({
    ...base,
    receivingAddresses: [address, secondAddress],
    transaction: {
      ...base.transaction,
      vout: [
        { scriptpubkey_address: address, value: 50000 },
        { scriptpubkey_address: secondAddress, value: 50000 },
      ],
    },
  });
  assert.equal(result.valid, false);
  assert.match(result.reason ?? '', /single historical receiving address/);
});

test('reconciliation output validation compares exact stored satoshis without BTC float conversion', () => {
  const result = validateBitcoinSettlementOutputs({
    txHash: base.txHash,
    expectedSatoshis: 100000,
    receivingAddresses: [address],
    transaction: base.transaction,
  });
  assert.equal(result.valid, true);
  assert.equal(result.receivedSatoshis, 100000);
  assert.equal(result.receivingAddress, address);
});

test('reconciliation output validation flags an exact historical output mismatch', () => {
  const result = validateBitcoinSettlementOutputs({
    txHash: base.txHash,
    expectedSatoshis: 100000,
    receivingAddresses: [address],
    transaction: {
      ...base.transaction,
      vout: [{ scriptpubkey_address: address, value: 99999 }],
    },
  });
  assert.equal(result.valid, false);
  assert.equal(result.receivedSatoshis, 99999);
  assert.equal(result.receivingAddress, address);
});

test('reconciliation output validation fails closed without historical address or exact sats', () => {
  const missingAddress = validateBitcoinSettlementOutputs({
    txHash: base.txHash,
    expectedSatoshis: 100000,
    receivingAddresses: [],
    transaction: base.transaction,
  });
  const invalidSats = validateBitcoinSettlementOutputs({
    txHash: base.txHash,
    expectedSatoshis: 1.5,
    receivingAddresses: [address],
    transaction: base.transaction,
  });
  assert.equal(missingAddress.valid, false);
  assert.equal(invalidSats.valid, false);
});
